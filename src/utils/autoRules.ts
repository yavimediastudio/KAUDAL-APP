import type {
  AutoCategorizationRule,
  AutoRuleInput,
  Category,
  FinancialAccount,
  FlowType,
} from '../types/finance';

export interface AutoRuleMatchResult {
  rule: AutoCategorizationRule;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
}

export function normalizeMatchText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Finds the best matching active auto-categorization rule for a given description
 * and flow type. Longer keywords are prioritized so specific rules ("uber eats")
 * win over generic ones ("uber").
 */
export function matchAutoRule(
  text: string,
  flowType: FlowType,
  rules: AutoCategorizationRule[],
  categories: Category[],
  accounts: FinancialAccount[],
): AutoRuleMatchResult | null {
  const haystack = normalizeMatchText(text);
  if (!haystack || rules.length === 0) return null;

  const eligible = rules
    .filter((r) => r.active && r.flowType === flowType && r.keyword.trim().length >= 2)
    .sort(
      (a, b) =>
        normalizeMatchText(b.keyword).length - normalizeMatchText(a.keyword).length,
    );

  for (const rule of eligible) {
    const needle = normalizeMatchText(rule.keyword);
    if (!needle) continue;

    const matched =
      rule.matchType === 'starts_with'
        ? haystack.startsWith(needle)
        : haystack.includes(needle);

    if (!matched) continue;

    const validCategory = categories.find(
      (c) => c.id === rule.categoryId && c.type === flowType,
    );
    if (!validCategory) continue;

    const validAccount = rule.accountId
      ? accounts.find((a) => a.id === rule.accountId) ?? null
      : null;

    return {
      rule,
      categoryId: validCategory.id,
      categoryName: validCategory.name,
      accountId: validAccount?.id ?? '',
      accountName: validAccount?.name ?? '',
    };
  }

  return null;
}

interface StarterRulePreset {
  keyword: string;
  flowType: FlowType;
  categoryKeywords: string[];
}

export const COLOMBIA_STARTER_RULE_PRESETS: StarterRulePreset[] = [
  { keyword: 'Uber', flowType: 'expense', categoryKeywords: ['transporte', 'movilidad'] },
  { keyword: 'DiDi', flowType: 'expense', categoryKeywords: ['transporte', 'movilidad'] },
  { keyword: 'D1', flowType: 'expense', categoryKeywords: ['mercado', 'supermercado', 'alimentacion'] },
  { keyword: 'Éxito', flowType: 'expense', categoryKeywords: ['mercado', 'supermercado'] },
  { keyword: 'Ara', flowType: 'expense', categoryKeywords: ['mercado', 'supermercado'] },
  { keyword: 'Rappi', flowType: 'expense', categoryKeywords: ['restaurante', 'domicilio', 'comida'] },
  { keyword: 'Enel', flowType: 'expense', categoryKeywords: ['servicio', 'hogar', 'publico'] },
  { keyword: 'Claro', flowType: 'expense', categoryKeywords: ['servicio', 'internet', 'celular'] },
  { keyword: 'Netflix', flowType: 'expense', categoryKeywords: ['entretenimiento', 'suscripcion'] },
  { keyword: 'Spotify', flowType: 'expense', categoryKeywords: ['entretenimiento', 'suscripcion'] },
  { keyword: 'Nómina', flowType: 'income', categoryKeywords: ['salario', 'nomina', 'sueldo'] },
];

/**
 * Resolves Colombian starter rules against the user's existing categories,
 * skipping any keywords that already exist.
 */
export function buildColombiaStarterRules(
  categories: Category[],
  existingRules: AutoCategorizationRule[],
): AutoRuleInput[] {
  const existingKeys = new Set(
    existingRules.map((r) => `${r.flowType}:${normalizeMatchText(r.keyword)}`),
  );

  const output: AutoRuleInput[] = [];

  for (const preset of COLOMBIA_STARTER_RULE_PRESETS) {
    const key = `${preset.flowType}:${normalizeMatchText(preset.keyword)}`;
    if (existingKeys.has(key)) continue;

    const matchingCats = categories.filter((c) => c.type === preset.flowType);
    const resolvedCategory =
      matchingCats.find((c) => {
        const normName = normalizeMatchText(c.name);
        return preset.categoryKeywords.some((kw) => normName.includes(kw));
      }) ?? null;

    if (!resolvedCategory) continue;

    output.push({
      keyword: preset.keyword,
      matchType: 'contains',
      flowType: preset.flowType,
      categoryId: resolvedCategory.id,
      categoryName: resolvedCategory.name,
      accountId: '',
      accountName: '',
      active: true,
    });
  }

  return output;
}
