import {
  ArrowLeftRight,
  BarChart3,
  Calculator,
  CalendarDays,
  Database,
  Download,
  Eye,
  EyeOff,
  Gauge,
  Hash,
  Images,
  Landmark,
  LayoutDashboard,
  Lock,
  Mic,
  Moon,
  Newspaper,
  Plus,
  Repeat,
  Scale,
  ScanLine,
  Search,
  Sparkles,
  Sun,
  Tags,
  Target,
  TrendingUp,
  Upload,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrivacy } from '../context/PrivacyContext';
import { useTheme } from '../context/ThemeContext';
import type {
  Debt,
  FinancialAccount,
  Receivable,
  RecurringExpense,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import { normalizeMatchText } from '../utils/autoRules';
import { formatCOP, formatShortDate } from '../utils/format';
import type { WorkspaceSection } from './AppShell';
import type { DataTransferTab } from './DataTransferModal';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  trailing?: string;
  trailingTone?: 'income' | 'expense' | 'neutral';
  icon: typeof Search;
  keywords: string;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  pinEnabled: boolean;
  transactions: Transaction[];
  accounts: FinancialAccount[];
  debts: Debt[];
  receivables: Receivable[];
  recurring: RecurringExpense[];
  goals: SavingsGoal[];
  onClose: () => void;
  onNavigate: (section: WorkspaceSection) => void;
  onOpenNewTransaction: () => void;
  onOpenCaptureTransaction: () => void;
  onOpenVoiceTransaction: () => void;
  onOpenDataTransfer: (tab: DataTransferTab) => void;
  onLockNow: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onSelectTag: (tag: string) => void;
}

export function CommandPaletteModal({
  open,
  pinEnabled,
  transactions,
  accounts,
  debts,
  receivables,
  recurring,
  goals,
  onClose,
  onNavigate,
  onOpenNewTransaction,
  onOpenCaptureTransaction,
  onOpenVoiceTransaction,
  onOpenDataTransfer,
  onLockNow,
  onSelectTransaction,
  onSelectTag,
}: CommandPaletteModalProps) {
  const { privacyMode, togglePrivacyMode } = usePrivacy();
  const { resolvedTheme, toggleDarkLight } = useTheme();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const formatMoney = (amount: number, type?: 'income' | 'expense' | 'transfer') => {
    if (privacyMode) return '$ ••••••';
    return formatCOP(amount, type ? { type } : undefined);
  };

  // Aggregate unique #tags with count & total
  const tagSummaries = useMemo(() => {
    const map = new Map<string, { tag: string; count: number; total: number }>();
    for (const tx of transactions) {
      if (!tx.tags || tx.tags.length === 0) continue;
      for (const rawTag of tx.tags) {
        const key = rawTag.toLowerCase();
        const existing = map.get(key) ?? { tag: rawTag, count: 0, total: 0 };
        existing.count += 1;
        existing.total += tx.amount;
        map.set(key, existing);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [transactions]);

  const allItems = useMemo<CommandItem[]>(() => {
    const runAndClose = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const actions: CommandItem[] = [
      {
        id: 'act-new-tx',
        group: 'Acciones rápidas',
        label: 'Registrar nuevo movimiento',
        subtitle: 'Ingreso, gasto o transferencia',
        icon: Plus,
        keywords: 'nuevo registrar gasto ingreso movimiento crear agregar',
        onSelect: runAndClose(onOpenNewTransaction),
      },
      {
        id: 'act-voice',
        group: 'Acciones rápidas',
        label: 'Dictar movimiento por voz',
        subtitle: 'Registro ultrarrápido en 1 toque',
        icon: Mic,
        keywords: 'voz dictar microfono hablar rapido',
        onSelect: runAndClose(onOpenVoiceTransaction),
      },
      {
        id: 'act-capture',
        group: 'Acciones rápidas',
        label: 'Escanear factura o captura bancaria',
        subtitle: 'Cámara, imagen o pegar captura (Ctrl+V)',
        icon: ScanLine,
        keywords: 'escanear factura recibo foto camara captura imagen comprobante',
        onSelect: runAndClose(onOpenCaptureTransaction),
      },
      {
        id: 'act-theme',
        group: 'Acciones rápidas',
        label:
          resolvedTheme === 'dark'
            ? 'Cambiar a modo claro'
            : 'Cambiar a modo oscuro',
        subtitle: 'Alternar apariencia de Kaudal',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        keywords: 'tema oscuro claro dark light noche apariencia',
        onSelect: runAndClose(toggleDarkLight),
      },
      {
        id: 'act-privacy',
        group: 'Acciones rápidas',
        label: privacyMode
          ? 'Mostrar saldos y montos'
          : 'Ocultar saldos (Modo privacidad)',
        subtitle: 'Atajo: Shift + P',
        icon: privacyMode ? Eye : EyeOff,
        keywords: 'privacidad ocultar saldos montos ojo discreto',
        onSelect: runAndClose(togglePrivacyMode),
      },
      {
        id: 'act-export',
        group: 'Acciones rápidas',
        label: 'Exportar reporte PDF o Excel/CSV',
        subtitle: 'Resumen contable y declaración de renta',
        icon: Download,
        keywords: 'exportar pdf excel csv descargar contador renta',
        onSelect: runAndClose(() => onOpenDataTransfer('export')),
      },
      {
        id: 'act-import',
        group: 'Acciones rápidas',
        label: 'Importar extracto bancario CSV',
        subtitle: 'Bancolombia, Nequi, Nu o Excel',
        icon: Upload,
        keywords: 'importar csv extracto bancolombia nequi nu banco',
        onSelect: runAndClose(() => onOpenDataTransfer('import')),
      },
      {
        id: 'act-backup',
        group: 'Acciones rápidas',
        label: 'Respaldo completo y restauración (JSON)',
        subtitle: 'Copia de seguridad integral de todos tus módulos',
        icon: Database,
        keywords: 'respaldo backup json restaurar copia seguridad exportar importar',
        onSelect: runAndClose(() => onOpenDataTransfer('backup')),
      },
    ];

    if (pinEnabled) {
      actions.push({
        id: 'act-lock',
        group: 'Acciones rápidas',
        label: 'Bloquear pantalla con PIN ahora',
        subtitle: 'Cierra la vista hasta ingresar tu PIN',
        icon: Lock,
        keywords: 'bloquear pin candado seguridad pantalla',
        onSelect: runAndClose(onLockNow),
      });
    }

    const sections: CommandItem[] = [
      {
        id: 'sec-summary',
        group: 'Ir a sección',
        label: 'Resumen general',
        subtitle: 'Salud financiera, KPIs y flujo del periodo',
        icon: LayoutDashboard,
        keywords: 'resumen inicio dashboard kpi salud financiera',
        onSelect: runAndClose(() => onNavigate('summary')),
      },
      {
        id: 'sec-accounts',
        group: 'Ir a sección',
        label: 'Cuentas y productos',
        subtitle: 'Ahorros, cajitas, Binance, efectivo y tarjetas',
        icon: Wallet,
        keywords: 'cuentas bancos tarjetas cajitas patrimonio binance cripto',
        onSelect: runAndClose(() => onNavigate('accounts')),
      },
      {
        id: 'sec-transactions',
        group: 'Ir a sección',
        label: 'Movimientos',
        subtitle: 'Historial completo y filtros por etiqueta',
        icon: ArrowLeftRight,
        keywords: 'movimientos transacciones historial gastos ingresos',
        onSelect: runAndClose(() => onNavigate('transactions')),
      },
      {
        id: 'sec-captures',
        group: 'Ir a sección',
        label: 'Capturas y recibos',
        subtitle: 'En Movimientos · Galería de fotos, comprobantes y capturas',
        icon: Images,
        keywords: 'capturas recibos fotos galeria imagenes comprobantes facturas',
        onSelect: runAndClose(() => onNavigate('captures')),
      },
      {
        id: 'sec-reports',
        group: 'Ir a sección',
        label: 'Reportes y comparador anual',
        subtitle: 'En Análisis y proyección · Mes vs mes y cierre anual',
        icon: BarChart3,
        keywords: 'reportes comparador anual wrapped renta uvt meses analisis',
        onSelect: runAndClose(() => onNavigate('reports')),
      },
      {
        id: 'sec-calendar',
        group: 'Ir a sección',
        label: 'Calendario de pagos',
        subtitle: 'En Pagos y recurrentes · Vencimientos, tarjetas y gastos fijos',
        icon: CalendarDays,
        keywords: 'calendario pagos vencimientos corte mora',
        onSelect: runAndClose(() => onNavigate('calendar')),
      },
      {
        id: 'sec-planner',
        group: 'Ir a sección',
        label: 'Proyección y radar hormiga',
        subtitle: 'En Análisis y proyección · 6/12 meses y gastos hormiga',
        icon: TrendingUp,
        keywords: 'proyeccion radar hormiga futuro simulacion analisis',
        onSelect: runAndClose(() => onNavigate('planner')),
      },
      {
        id: 'sec-budgets',
        group: 'Ir a sección',
        label: 'Presupuestos mensuales',
        subtitle: 'En Presupuestos y metas · Topes y alertas por categoría',
        icon: Gauge,
        keywords: 'presupuestos topes limites categorias',
        onSelect: runAndClose(() => onNavigate('budgets')),
      },
      {
        id: 'sec-goals',
        group: 'Ir a sección',
        label: 'Metas de ahorro',
        subtitle: 'En Presupuestos y metas · Objetivos y aportes acumulados',
        icon: Target,
        keywords: 'metas ahorro objetivos fondo emergencia',
        onSelect: runAndClose(() => onNavigate('goals')),
      },
      {
        id: 'sec-recurring',
        group: 'Ir a sección',
        label: 'Gastos recurrentes',
        subtitle: 'En Pagos y recurrentes · Suscripciones y pagos fijos',
        icon: Repeat,
        keywords: 'recurrentes fijos suscripciones servicios pagos',
        onSelect: runAndClose(() => onNavigate('recurring')),
      },
      {
        id: 'sec-debts',
        group: 'Ir a sección',
        label: 'Deudas y Me deben',
        subtitle: 'Deudas, simulador bola de nieve y cobros',
        icon: Landmark,
        keywords: 'deudas me deben cobros prestamos avalancha bola de nieve',
        onSelect: runAndClose(() => onNavigate('debts')),
      },
      {
        id: 'sec-categories',
        group: 'Ir a sección',
        label: 'Categorías',
        subtitle: 'En Perfil y ajustes · Organizar ingresos y gastos',
        icon: Tags,
        keywords: 'categorias etiquetas tipos perfil ajustes',
        onSelect: runAndClose(() => onNavigate('categories')),
      },
      {
        id: 'sec-calculator',
        group: 'Ir a sección',
        label: 'Calculadora financiera',
        subtitle: 'En Fiscal y herramientas · COP, divisas y cuotas',
        icon: Calculator,
        keywords: 'calculadora divisas dolar cuota interes herramientas',
        onSelect: runAndClose(() => onNavigate('calculator')),
      },
      {
        id: 'sec-news',
        group: 'Ir a sección',
        label: 'Noticias y mercados',
        subtitle: 'Resumen económico diario e impacto en tus cuentas',
        icon: Newspaper,
        keywords: 'noticias mercados economia dolar trm banrep cdt cajitas bolsa etf fed cripto invertir',
        onSelect: runAndClose(() => onNavigate('news')),
      },
      {
        id: 'sec-legal-tax',
        group: 'Ir a sección',
        label: 'Fiscal y legal (Colombia)',
        subtitle: 'Topes DIAN, declaración de renta, 4x1000, retenciones, cripto y PILA',
        icon: Scale,
        keywords: 'fiscal legal dian renta impuestos 4x1000 gmf uvt retencion pila fogafin habeas data datacredito colombia ley',
        onSelect: runAndClose(() => onNavigate('legal_tax')),
      },
      {
        id: 'sec-analyst',
        group: 'Ir a sección',
        label: 'Analista financiero IA',
        subtitle: 'Preguntas sobre tus finanzas reales',
        icon: Sparkles,
        keywords: 'analista ia inteligencia artificial asistente',
        onSelect: runAndClose(() => onNavigate('analyst')),
      },
      {
        id: 'sec-profile',
        group: 'Ir a sección',
        label: 'Perfil, apariencia y reglas',
        subtitle: 'Tema oscuro, acento, ciclo salarial, PIN y reglas',
        icon: UserCog,
        keywords: 'perfil preferencias ajustes configuracion pin reglas tema',
        onSelect: runAndClose(() => onNavigate('profile')),
      },
    ];

    const tagItems: CommandItem[] = tagSummaries.map((entry) => ({
      id: `tag-${entry.tag}`,
      group: 'Etiquetas y proyectos',
      label: `#${entry.tag}`,
      subtitle: `${entry.count} ${entry.count === 1 ? 'movimiento' : 'movimientos'}`,
      trailing: formatMoney(entry.total),
      trailingTone: 'neutral',
      icon: Hash,
      keywords: `#${entry.tag} ${entry.tag} etiqueta proyecto tag`,
      onSelect: runAndClose(() => onSelectTag(entry.tag)),
    }));

    const accountItems: CommandItem[] = accounts.map((acc) => ({
      id: `acc-${acc.id}`,
      group: 'Cuentas y productos',
      label: acc.name,
      subtitle: acc.institution,
      trailing:
        acc.currency === 'USD'
          ? privacyMode
            ? 'US$ ••••'
            : `US$ ${acc.balance.toLocaleString('es-CO', { maximumFractionDigits: 2 })}`
          : formatMoney(acc.balance),
      trailingTone: 'neutral',
      icon: Wallet,
      keywords: `${acc.name} ${acc.institution} ${acc.kind} cuenta producto`,
      onSelect: runAndClose(() => onNavigate('accounts')),
    }));

    const debtItems: CommandItem[] = debts
      .filter((d) => d.status === 'active')
      .map((d) => ({
        id: `debt-${d.id}`,
        group: 'Deudas y planificación',
        label: d.title,
        subtitle: `Deuda · ${d.creditor}`,
        trailing: formatMoney(Math.max(0, d.totalAmount - d.paidAmount)),
        trailingTone: 'expense',
        icon: Landmark,
        keywords: `${d.title} ${d.creditor} deuda saldo`,
        onSelect: runAndClose(() => onNavigate('debts')),
      }));

    const receivableItems: CommandItem[] = receivables
      .filter((r) => r.status === 'pending')
      .map((r) => ({
        id: `rec-${r.id}`,
        group: 'Deudas y planificación',
        label: `${r.personName} · ${r.title}`,
        subtitle: 'Me deben',
        trailing: formatMoney(Math.max(0, r.totalAmount - r.collectedAmount)),
        trailingTone: 'income',
        icon: Users,
        keywords: `${r.personName} ${r.title} me deben cobro prestamo`,
        onSelect: runAndClose(() => onNavigate('debts')),
      }));

    const recurringItems: CommandItem[] = recurring
      .filter((r) => r.active)
      .map((r) => ({
        id: `recur-${r.id}`,
        group: 'Deudas y planificación',
        label: r.name,
        subtitle: `Gasto fijo · Día ${r.billingDay}${r.provider ? ` · ${r.provider}` : ''}`,
        trailing: formatMoney(r.amount),
        trailingTone: 'expense',
        icon: Repeat,
        keywords: `${r.name} ${r.provider} ${r.categoryName} recurrente fijo`,
        onSelect: runAndClose(() => onNavigate('recurring')),
      }));

    const goalItems: CommandItem[] = goals
      .filter((g) => g.status === 'active')
      .map((g) => ({
        id: `goal-${g.id}`,
        group: 'Deudas y planificación',
        label: g.name,
        subtitle: `Meta de ahorro · ${Math.min(100, Math.round((g.currentAmount / Math.max(1, g.targetAmount)) * 100))}%`,
        trailing: formatMoney(g.currentAmount),
        trailingTone: 'income',
        icon: Target,
        keywords: `${g.name} meta ahorro objetivo`,
        onSelect: runAndClose(() => onNavigate('goals')),
      }));

    const txItems: CommandItem[] = transactions.map((tx) => ({
      id: `tx-${tx.id}`,
      group: 'Movimientos',
      label: tx.description,
      subtitle: [
        formatShortDate(tx.date),
        tx.categoryName || 'Entre cuentas',
        tx.accountName,
        ...(tx.tags ?? []).map((t) => `#${t}`),
      ]
        .filter(Boolean)
        .join(' · '),
      trailing: formatMoney(tx.amount, tx.type),
      trailingTone:
        tx.type === 'income'
          ? 'income'
          : tx.type === 'expense'
            ? 'expense'
            : 'neutral',
      icon: ArrowLeftRight,
      keywords: `${tx.description} ${tx.categoryName} ${tx.accountName} ${tx.notes} ${(tx.tags ?? []).map((t) => `#${t} ${t}`).join(' ')} ${tx.amount} ${tx.date}`,
      onSelect: runAndClose(() => onSelectTransaction(tx)),
    }));

    return [
      ...actions,
      ...sections,
      ...tagItems,
      ...accountItems,
      ...debtItems,
      ...receivableItems,
      ...recurringItems,
      ...goalItems,
      ...txItems,
    ];
  }, [
    accounts,
    debts,
    goals,
    onClose,
    onLockNow,
    onNavigate,
    onOpenCaptureTransaction,
    onOpenDataTransfer,
    onOpenNewTransaction,
    onOpenVoiceTransaction,
    onSelectTag,
    onSelectTransaction,
    pinEnabled,
    privacyMode,
    receivables,
    recurring,
    resolvedTheme,
    tagSummaries,
    toggleDarkLight,
    togglePrivacyMode,
    transactions,
  ]);

  const filteredItems = useMemo(() => {
    const tokens = normalizeMatchText(query)
      .split(/\s+/)
      .filter((t) => t.length > 0);

    if (tokens.length === 0) {
      // Show concise default set: all quick actions + top 6 sections + top 4 recent transactions
      const quick = allItems.filter((i) => i.group === 'Acciones rápidas');
      const topSections = allItems
        .filter((i) => i.group === 'Ir a sección')
        .slice(0, 6);
      const recentTx = allItems
        .filter((i) => i.group === 'Movimientos')
        .slice(0, 4);
      return [...quick, ...topSections, ...recentTx];
    }

    const matches = allItems.filter((item) => {
      const hay = normalizeMatchText(
        `${item.label} ${item.subtitle ?? ''} ${item.keywords}`,
      );
      return tokens.every((tok) => hay.includes(tok));
    });

    // Cap transactions to 8 matches so results stay snappy and scannable
    let txCount = 0;
    const capped: CommandItem[] = [];
    for (const item of matches) {
      if (item.group === 'Movimientos') {
        if (txCount >= 8) continue;
        txCount += 1;
      }
      capped.push(item);
      if (capped.length >= 28) break;
    }
    return capped;
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length,
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : (prev - 1 + filteredItems.length) % filteredItems.length,
        );
        return;
      }
      if (e.key === 'Enter' && filteredItems[activeIndex]) {
        e.preventDefault();
        filteredItems[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, filteredItems, activeIndex, onClose]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-cmd-index="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  // Group filtered items preserving order
  const grouped: Array<{ group: string; items: Array<{ item: CommandItem; flatIndex: number }> }> = [];
  const groupIndexMap = new Map<string, number>();
  filteredItems.forEach((item, flatIndex) => {
    const existingIdx = groupIndexMap.get(item.group);
    if (existingIdx !== undefined) {
      grouped[existingIdx].items.push({ item, flatIndex });
    } else {
      groupIndexMap.set(item.group, grouped.length);
      grouped.push({ group: item.group, items: [{ item, flatIndex }] });
    }
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Búsqueda global y acciones rápidas"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-3 sm:px-4"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl bg-white border border-[#E5DFD5] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[76vh]">
        {/* Search Input */}
        <div className="px-4 py-3.5 border-b border-[#E5DFD5] flex items-center gap-3 shrink-0">
          <Search className="w-4 h-4 text-[#8C847A] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca movimientos, cuentas, #etiquetas o acciones..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[#1C1917] placeholder:text-[#8C847A] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="p-1 text-[#8C847A] hover:text-[#1C1917] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <span className="hidden sm:inline text-[11px] font-medium text-[#8C847A] shrink-0">
            ESC
          </span>
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto py-2">
          {filteredItems.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-1">
              <p className="text-sm font-medium text-[#1C1917]">
                No encontramos coincidencias para “{query}”
              </p>
              <p className="text-xs text-[#6B645C]">
                Prueba buscar por comercio, cuenta (ej. Nequi, Nu), #etiqueta o sección.
              </p>
            </div>
          ) : (
            <div className="space-y-3 px-2">
              {grouped.map((section) => (
                <div key={section.group}>
                  <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#8C847A]">
                    {section.group}
                  </p>
                  <div className="space-y-0.5">
                    {section.items.map(({ item, flatIndex }) => {
                      const Icon = item.icon;
                      const isActive = flatIndex === activeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-cmd-index={flatIndex}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={item.onSelect}
                          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#F3EFE8] text-[#1C1917]'
                              : 'text-[#1C1917] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-[#1B4D3E]' : 'text-[#8C847A]'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">
                                {item.label}
                              </p>
                              {item.subtitle && (
                                <p className="text-xs text-[#6B645C] truncate">
                                  {item.subtitle}
                                </p>
                              )}
                            </div>
                          </div>

                          {item.trailing && (
                            <span
                              className={`num-tabular text-xs font-semibold whitespace-nowrap shrink-0 ${
                                item.trailingTone === 'income'
                                  ? 'text-[#166534]'
                                  : item.trailingTone === 'expense'
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#6B645C]'
                              }`}
                            >
                              {item.trailing}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 bg-[#FAF8F5] border-t border-[#E5DFD5] flex items-center justify-between gap-2 text-[11px] text-[#8C847A] shrink-0">
          <span>↑↓ para moverte · Enter para abrir</span>
          <span>Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
