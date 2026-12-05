import type { AccountCurrency, AccountKind, ConsolidationGroup } from './finance';

export type NewsTopic = 'colombia' | 'crypto' | 'us_markets' | 'global_macro';

export type NewsImpactStance = 'positive' | 'watch' | 'neutral';

export type NewsMacroTrend = 'up' | 'down' | 'neutral';

export interface NewsPortfolioAccountInput {
  name: string;
  institution: string;
  kind: AccountKind;
  consolidationGroup: ConsolidationGroup;
  currency: AccountCurrency;
  annualRate: number;
  cryptoSymbol: string;
  sharePct: number;
}

export interface NewsPortfolioContext {
  todayDate: string;
  usdToCopRate: number;
  ahorroPct: number;
  liquidityPct: number;
  cryptoPct: number;
  hasCreditCards: boolean;
  hasLoans: boolean;
  accounts: NewsPortfolioAccountInput[];
}

export interface NewsMacroHighlight {
  label: string;
  value: string;
  trend: NewsMacroTrend;
  note: string;
}

export interface NewsPortfolioImpact {
  id: string;
  accountName: string;
  categoryLabel: string;
  stance: NewsImpactStance;
  summary: string;
  actionHint: string;
}

export interface EconomicNewsArticle {
  id: string;
  topic: NewsTopic;
  title: string;
  summary: string;
  investmentTakeaway: string;
  relatedAccountNames: string[];
  stance: NewsImpactStance;
  sourceName: string;
  sourceUrl: string;
  publishedLabel: string;
}

export interface NewsGroundedSource {
  title: string;
  url: string;
}

export interface EconomicNewsBriefing {
  dateKey: string;
  generatedAt: number;
  headline: string;
  marketMoodLabel: string;
  summaryBullets: string[];
  macroHighlights: NewsMacroHighlight[];
  portfolioImpacts: NewsPortfolioImpact[];
  articles: EconomicNewsArticle[];
  sources: NewsGroundedSource[];
}

export const NEWS_TOPIC_META: Record<
  NewsTopic,
  { label: string; shortLabel: string; description: string }
> = {
  colombia: {
    label: 'Colombia y Tasas',
    shortLabel: 'Colombia',
    description: 'Dólar (TRM), Banco de la República, CDTs, cajitas e inflación local',
  },
  crypto: {
    label: 'Cripto y Binance',
    shortLabel: 'Cripto',
    description: 'Bitcoin, Ethereum, altcoins y movimientos del mercado cripto',
  },
  us_markets: {
    label: 'Bolsa EE. UU. y ETFs',
    shortLabel: 'Bolsa y ETFs',
    description: 'S&P 500, Nasdaq, acciones globales y ETFs populares desde Colombia',
  },
  global_macro: {
    label: 'Macro global',
    shortLabel: 'Macro global',
    description: 'Tasas de la FED, inflación global, petróleo y divisas internacionales',
  },
};
