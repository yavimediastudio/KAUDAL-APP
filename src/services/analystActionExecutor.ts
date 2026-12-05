import type { AnalystProposedAction } from '../types/analyst';
import {
  ACCOUNT_BRAND_MAP,
  ACCOUNT_KIND_MAP,
  CATEGORY_COLORS,
  SCHEMA_LIMITS,
  VALID_CONSOLIDATION_GROUPS,
  VALID_RECURRING_FREQUENCIES,
  detectBrandKeyFromText,
  inferDefaultConsolidationGroup,
  type AccountCurrency,
  type AccountKind,
  type Category,
  type CategoryColorToken,
  type ConsolidationGroup,
  type Debt,
  type FinancialAccount,
  type FlowType,
  type RecurringExpense,
  type RecurringFrequency,
  type RecurringSection,
} from '../types/finance';
import {
  formatCOP,
  formatCurrencyAmount,
  getTodayDateKey,
} from '../utils/format';
import {
  adjustAccountBalance,
  createAccount,
  createCategory,
  createDebt,
  createRecurringExpense,
  createTransaction,
  recordDebtPayment,
  recordRecurringExpensePayment,
} from './financeService';

export interface AnalystExecutionContext {
  userId: string;
  accounts: FinancialAccount[];
  categories: Category[];
  debts: Debt[];
  recurringExpenses: RecurringExpense[];
  usdToCopRate: number;
}

export interface AnalystExecutionResult {
  ok: boolean;
  message: string;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function strArg(args: Record<string, unknown>, key: string): string {
  const val = args[key];
  return typeof val === 'string' ? val.trim() : '';
}

function numArg(args: Record<string, unknown>, key: string): number {
  const val = Number(args[key]);
  return Number.isFinite(val) ? val : 0;
}

function optNumArg(args: Record<string, unknown>, key: string): number | undefined {
  if (args[key] === undefined || args[key] === null || args[key] === '') {
    return undefined;
  }
  const val = Number(args[key]);
  return Number.isFinite(val) ? val : undefined;
}

function boolArg(
  args: Record<string, unknown>,
  key: string,
  fallback = false,
): boolean {
  if (typeof args[key] === 'boolean') return args[key] as boolean;
  return fallback;
}

function resolveDate(raw: string): string {
  if (SCHEMA_LIMITS.DATE_REGEX.test(raw)) return raw;
  return getTodayDateKey();
}

function findAccount(
  accounts: FinancialAccount[],
  idRaw: string,
  nameRaw: string,
): FinancialAccount | undefined {
  if (idRaw) {
    const byId = accounts.find((a) => a.id === idRaw);
    if (byId) return byId;
  }
  const q = normalizeText(nameRaw);
  if (!q) return undefined;

  const exact = accounts.find((a) => normalizeText(a.name) === q);
  if (exact) return exact;

  const exactFull = accounts.find(
    (a) =>
      normalizeText(`${a.name} ${a.institution}`) === q ||
      normalizeText(`${a.institution} ${a.name}`) === q,
  );
  if (exactFull) return exactFull;

  const bySymbol = accounts.find(
    (a) => a.cryptoSymbol && normalizeText(a.cryptoSymbol) === q,
  );
  if (bySymbol) return bySymbol;

  const contains = accounts.find((a) => {
    const hay = normalizeText(`${a.name} ${a.institution} ${a.cryptoSymbol}`);
    return hay.includes(q) || q.includes(normalizeText(a.name));
  });
  return contains;
}

function findCategory(
  categories: Category[],
  flowType: FlowType,
  idRaw: string,
  nameRaw: string,
): Category | undefined {
  const scoped = categories.filter((c) => c.type === flowType);
  if (idRaw) {
    const byId = scoped.find((c) => c.id === idRaw);
    if (byId) return byId;
  }
  const q = normalizeText(nameRaw);
  if (q) {
    const exact = scoped.find((c) => normalizeText(c.name) === q);
    if (exact) return exact;
    const partial = scoped.find(
      (c) =>
        normalizeText(c.name).includes(q) || q.includes(normalizeText(c.name)),
    );
    if (partial) return partial;
  }
  // Fallback to "Otros gastos" / "Otros ingresos" or first category of the matching type
  const fallbackOther = scoped.find((c) =>
    normalizeText(c.name).includes('otros'),
  );
  return fallbackOther ?? scoped[0];
}

function findDebt(
  debts: Debt[],
  idRaw: string,
  titleRaw: string,
): Debt | undefined {
  const active = debts.filter((d) => d.status === 'active');
  if (idRaw) {
    const byId = active.find((d) => d.id === idRaw);
    if (byId) return byId;
  }
  const q = normalizeText(titleRaw);
  if (!q) return undefined;
  return (
    active.find((d) => normalizeText(d.title) === q) ??
    active.find((d) =>
      normalizeText(`${d.title} ${d.creditor}`).includes(q),
    )
  );
}

function findRecurring(
  items: RecurringExpense[],
  idRaw: string,
  nameRaw: string,
): RecurringExpense | undefined {
  if (idRaw) {
    const byId = items.find((r) => r.id === idRaw);
    if (byId) return byId;
  }
  const q = normalizeText(nameRaw);
  if (!q) return undefined;
  return (
    items.find((r) => normalizeText(r.name) === q) ??
    items.find((r) =>
      normalizeText(`${r.name} ${r.provider}`).includes(q),
    )
  );
}

export async function executeAnalystAction(
  action: AnalystProposedAction,
  ctx: AnalystExecutionContext,
): Promise<AnalystExecutionResult> {
  const { userId, accounts, categories, debts, recurringExpenses, usdToCopRate } =
    ctx;
  const args = action.args ?? {};

  try {
    switch (action.toolName) {
      case 'create_transaction': {
        const flowType: FlowType =
          strArg(args, 'type') === 'income' ? 'income' : 'expense';
        const amount = Math.round(numArg(args, 'amount'));
        if (amount < SCHEMA_LIMITS.AMOUNT_MIN) {
          return {
            ok: false,
            message: 'Faltó un monto válido mayor a $ 0 en COP.',
          };
        }
        const category = findCategory(
          categories,
          flowType,
          strArg(args, 'categoryId'),
          strArg(args, 'categoryName'),
        );
        if (!category) {
          return {
            ok: false,
            message: `No encontré una categoría de ${flowType === 'income' ? 'ingreso' : 'gasto'} disponible.`,
          };
        }
        const account = findAccount(
          accounts,
          strArg(args, 'accountId'),
          strArg(args, 'accountName'),
        );
        const date = resolveDate(strArg(args, 'date'));
        const description =
          strArg(args, 'description') ||
          `${flowType === 'income' ? 'Ingreso' : 'Gasto'}: ${category.name}`;
        const notes = strArg(args, 'notes');

        await createTransaction(
          userId,
          {
            type: flowType,
            amount,
            categoryId: category.id,
            categoryName: category.name,
            accountId: account?.id ?? '',
            accountName: account?.name ?? '',
            toAccountId: '',
            toAccountName: '',
            description,
            date,
            notes,
          },
          accounts,
          usdToCopRate,
        );

        return {
          ok: true,
          message: account
            ? `${flowType === 'income' ? 'Ingreso' : 'Gasto'} de ${formatCOP(amount)} en ${category.name} aplicado a ${account.name}.`
            : `${flowType === 'income' ? 'Ingreso' : 'Gasto'} de ${formatCOP(amount)} registrado en ${category.name}.`,
        };
      }

      case 'create_transfer': {
        const amount = Math.round(numArg(args, 'amount'));
        if (amount < SCHEMA_LIMITS.AMOUNT_MIN) {
          return {
            ok: false,
            message: 'Indica un monto válido mayor a $ 0 en COP para el traslado.',
          };
        }
        const fromAcc = findAccount(
          accounts,
          strArg(args, 'fromAccountId'),
          strArg(args, 'fromAccountName'),
        );
        const toAcc = findAccount(
          accounts,
          strArg(args, 'toAccountId'),
          strArg(args, 'toAccountName'),
        );
        if (!fromAcc) {
          return {
            ok: false,
            message: 'No encontré la cuenta de origen en tus productos registrados.',
          };
        }
        if (!toAcc) {
          return {
            ok: false,
            message: 'No encontré la cuenta de destino en tus productos registrados.',
          };
        }
        if (fromAcc.id === toAcc.id) {
          return {
            ok: false,
            message: 'La cuenta de origen y la de destino no pueden ser la misma.',
          };
        }
        const date = resolveDate(strArg(args, 'date'));
        const description =
          strArg(args, 'description') || `${fromAcc.name} → ${toAcc.name}`;
        const notes = strArg(args, 'notes');

        await createTransaction(
          userId,
          {
            type: 'transfer',
            amount,
            categoryId: '',
            categoryName: 'Entre cuentas',
            accountId: fromAcc.id,
            accountName: fromAcc.name,
            toAccountId: toAcc.id,
            toAccountName: toAcc.name,
            description,
            date,
            notes,
          },
          accounts,
          usdToCopRate,
        );

        return {
          ok: true,
          message: `Traslado de ${formatCOP(amount)} de ${fromAcc.name} a ${toAcc.name} aplicado en ambos saldos.`,
        };
      }

      case 'adjust_account_balance': {
        const acc = findAccount(
          accounts,
          strArg(args, 'accountId'),
          strArg(args, 'accountName'),
        );
        if (!acc) {
          return {
            ok: false,
            message: 'No encontré esa cuenta en tu consolidado de productos.',
          };
        }
        const nextBalance = optNumArg(args, 'newBalance') ?? acc.balance;
        const nextYield = optNumArg(args, 'newYieldEarned');
        const nextCryptoQty = optNumArg(args, 'newCryptoQuantity');

        const result = await adjustAccountBalance(
          userId,
          acc.id,
          nextBalance,
          acc.currency,
          nextYield,
          nextCryptoQty,
          {
            account: acc,
            categories,
            usdToCopRate,
            source: 'manual',
            recordAsMovement: acc.kind !== 'crypto',
          },
        );

        const baseMsg =
          nextCryptoQty !== undefined && acc.cryptoSymbol
            ? `Saldo de ${acc.name} actualizado (${nextCryptoQty} ${acc.cryptoSymbol}).`
            : `Saldo de ${acc.name} actualizado a ${formatCurrencyAmount(nextBalance, acc.currency)}.`;
        const movSuffix =
          result.linkedTransactionId && result.movementType
            ? ` Se registró el ${result.movementType === 'income' ? 'ingreso' : 'gasto'} correspondiente por ${formatCOP(Math.abs(result.deltaCOP))}.`
            : '';

        return {
          ok: true,
          message: `${baseMsg}${movSuffix}`,
        };
      }

      case 'create_account': {
        const name = strArg(args, 'name');
        const institution = strArg(args, 'institution') || name;
        const rawKind = strArg(args, 'kind');
        const kind: AccountKind =
          rawKind === 'savings' ||
          rawKind === 'savings_box' ||
          rawKind === 'etf' ||
          rawKind === 'crypto' ||
          rawKind === 'cash' ||
          rawKind === 'credit_card' ||
          rawKind === 'loan'
            ? rawKind
            : 'savings';
        const rawCurrency = strArg(args, 'currency');
        const currency: AccountCurrency =
          rawCurrency === 'USD' ||
          kind === 'crypto' ||
          (kind === 'etf' && rawCurrency !== 'COP')
            ? 'USD'
            : 'COP';
        const brandKey = detectBrandKeyFromText(institution, name, kind);
        const colorHex =
          brandKey !== 'custom'
            ? ACCOUNT_BRAND_MAP[brandKey].defaultColorHex
            : (ACCOUNT_KIND_MAP[kind]?.colorHex ?? '#1B4D3E');
        const rawGroup = strArg(args, 'consolidationGroup');
        const consolidationGroup: ConsolidationGroup =
          rawGroup && VALID_CONSOLIDATION_GROUPS.has(rawGroup)
            ? (rawGroup as ConsolidationGroup)
            : inferDefaultConsolidationGroup(kind, brandKey, institution, name);

        const balance = Math.max(0, numArg(args, 'balance'));
        const creditLimit = Math.max(0, numArg(args, 'creditLimit'));
        const annualRate = Math.max(0, numArg(args, 'annualRate'));
        const purchaseRate = Math.max(0, numArg(args, 'purchaseRate') || annualRate);
        const cashAdvanceRate = Math.max(0, numArg(args, 'cashAdvanceRate'));
        const latePaymentRate = Math.max(0, numArg(args, 'latePaymentRate'));
        const managementFee = Math.max(0, numArg(args, 'managementFee'));
        const yieldEarned = Math.max(0, numArg(args, 'yieldEarned'));
        const cryptoSymbol = strArg(args, 'cryptoSymbol').toUpperCase();
        const cryptoQuantity = Math.max(0, numArg(args, 'cryptoQuantity'));
        const notes = strArg(args, 'notes');

        await createAccount(userId, {
          name,
          institution,
          kind,
          currency,
          consolidationGroup,
          balance,
          creditLimit,
          annualRate,
          purchaseRate,
          cashAdvanceRate,
          latePaymentRate,
          managementFee,
          yieldEarned,
          cryptoSymbol,
          cryptoQuantity,
          brandKey,
          colorHex,
          notes,
        });

        return {
          ok: true,
          message: `Producto "${name}" (${institution}) agregado a tus cuentas.`,
        };
      }

      case 'create_recurring_expense': {
        const name = strArg(args, 'name');
        const provider = strArg(args, 'provider');
        const variableAmount = boolArg(args, 'variableAmount', false);
        const rawSection = normalizeText(args.section);
        const section: RecurringSection =
          rawSection === 'work' || rawSection === 'trabajo'
            ? 'work'
            : 'personal';
        const amount = Math.max(0, Math.round(numArg(args, 'amount')));
        const rawFreq = strArg(args, 'frequency');
        const frequency: RecurringFrequency = VALID_RECURRING_FREQUENCIES.has(
          rawFreq,
        )
          ? (rawFreq as RecurringFrequency)
          : 'monthly';
        const billingDay = Math.min(
          31,
          Math.max(1, Math.round(numArg(args, 'billingDay') || 1)),
        );
        const category = findCategory(
          categories,
          'expense',
          strArg(args, 'categoryId'),
          strArg(args, 'categoryName') || (section === 'work' ? 'Trabajo' : ''),
        );
        if (!category) {
          return {
            ok: false,
            message: 'No encontré una categoría de gasto para asociar este gasto recurrente.',
          };
        }
        const account = findAccount(
          accounts,
          strArg(args, 'accountId'),
          strArg(args, 'accountName'),
        );
        const autoDebit = boolArg(args, 'autoDebit', false);
        const notes = strArg(args, 'notes');

        await createRecurringExpense(userId, {
          name,
          provider,
          amount,
          variableAmount,
          section,
          frequency,
          billingDay,
          categoryId: category.id,
          categoryName: category.name,
          accountId: account?.id ?? '',
          accountName: account?.name ?? '',
          autoDebit,
          active: true,
          notes,
        });

        const sectionSuffix = section === 'work' ? ' en Trabajo' : '';
        return {
          ok: true,
          message: variableAmount
            ? `Gasto recurrente variable "${name}" creado${sectionSuffix} (día ${billingDay}).`
            : `Gasto recurrente "${name}" por ${formatCOP(amount)} creado${sectionSuffix} (día ${billingDay}).`,
        };
      }

      case 'record_recurring_payment': {
        const item = findRecurring(
          recurringExpenses,
          strArg(args, 'recurringId'),
          strArg(args, 'recurringName'),
        );
        if (!item) {
          return {
            ok: false,
            message: 'No encontré ese gasto recurrente en tu lista.',
          };
        }
        const amount = Math.round(optNumArg(args, 'amount') ?? item.amount);
        if (amount < SCHEMA_LIMITS.AMOUNT_MIN) {
          return {
            ok: false,
            message: `Indica el valor exacto pagado para "${item.name}".`,
          };
        }
        const date = resolveDate(strArg(args, 'date'));
        const recordInTransactions = boolArg(args, 'recordInTransactions', true);
        const updateEstimate = boolArg(args, 'updateEstimate', false);

        await recordRecurringExpensePayment(userId, item, {
          date,
          amount,
          recordInTransactions,
          updateEstimate,
          accounts,
          usdToCopRate,
        });

        return {
          ok: true,
          message: recordInTransactions
            ? `Pago de "${item.name}" por ${formatCOP(amount)} marcado y registrado en Movimientos.`
            : `Pago de "${item.name}" por ${formatCOP(amount)} marcado como pagado.`,
        };
      }

      case 'create_debt': {
        const title = strArg(args, 'title');
        const creditor = strArg(args, 'creditor');
        const totalAmount = Math.round(numArg(args, 'totalAmount'));
        const startDate = resolveDate(strArg(args, 'startDate'));
        const rawDue = strArg(args, 'dueDate');
        const dueDate = SCHEMA_LIMITS.DATE_REGEX.test(rawDue) ? rawDue : '';
        const notes = strArg(args, 'notes');

        await createDebt(userId, {
          title,
          creditor,
          totalAmount,
          startDate,
          dueDate,
          notes,
        });

        return {
          ok: true,
          message: `Deuda "${title}" con ${creditor} por ${formatCOP(totalAmount)} registrada.`,
        };
      }

      case 'record_debt_payment': {
        const debt = findDebt(
          debts,
          strArg(args, 'debtId'),
          strArg(args, 'debtTitle'),
        );
        if (!debt) {
          return {
            ok: false,
            message: 'No encontré esa deuda activa en tu lista.',
          };
        }
        const amount = Math.round(numArg(args, 'amount'));
        const date = resolveDate(strArg(args, 'date'));
        const recordAsExpense = boolArg(args, 'recordAsExpense', true);
        const notes = strArg(args, 'notes');

        const expenseCat = recordAsExpense
          ? findCategory(
              categories,
              'expense',
              strArg(args, 'expenseCategoryId'),
              strArg(args, 'expenseCategoryName'),
            )
          : undefined;
        const expenseAcc = findAccount(
          accounts,
          strArg(args, 'expenseAccountId'),
          strArg(args, 'expenseAccountName'),
        );

        await recordDebtPayment(
          userId,
          debt,
          {
            amount,
            date,
            notes,
            recordAsExpense: Boolean(recordAsExpense && expenseCat),
            expenseCategoryId: expenseCat?.id,
            expenseCategoryName: expenseCat?.name,
            expenseAccountId: expenseAcc?.id,
            expenseAccountName: expenseAcc?.name,
          },
          accounts,
          usdToCopRate,
        );

        return {
          ok: true,
          message: `Abono de ${formatCOP(amount)} registrado en "${debt.title}".`,
        };
      }

      case 'create_category': {
        const name = strArg(args, 'name');
        const type: FlowType =
          strArg(args, 'type') === 'income' ? 'income' : 'expense';
        const rawColor = strArg(args, 'colorToken');
        const validToken = CATEGORY_COLORS.some((c) => c.token === rawColor)
          ? (rawColor as CategoryColorToken)
          : type === 'income'
            ? 'forest'
            : 'slate';

        await createCategory(userId, {
          name,
          type,
          colorToken: validToken,
        });

        return {
          ok: true,
          message: `Categoría "${name}" (${type === 'income' ? 'Ingreso' : 'Gasto'}) creada.`,
        };
      }

      default:
        return {
          ok: false,
          message: 'Tipo de solicitud no soportado.',
        };
    }
  } catch (err: unknown) {
    const rawMsg =
      err instanceof Error ? err.message : 'No se pudo ejecutar la solicitud.';
    return {
      ok: false,
      message: rawMsg.startsWith('{')
        ? 'No pudimos guardar el cambio en la nube. Verifica los datos e intenta de nuevo.'
        : rawMsg,
    };
  }
}
