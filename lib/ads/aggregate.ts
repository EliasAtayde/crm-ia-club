/**
 * Agregações puras do dashboard de tráfego. Sem I/O — testáveis isoladas.
 */
import { eachDay, type DateRange } from "./period";
import { AD_PLATFORM_CRM_TAG, AD_PLATFORMS, type AdMetricRow, type AdPlatform } from "./types";

export interface AdTotals {
  spend_cents: number;
  impressions: number;
  clicks: number;
  leads: number;
  conversations: number;
}

const ZERO: AdTotals = { spend_cents: 0, impressions: 0, clicks: 0, leads: 0, conversations: 0 };

export function sumMetrics(rows: Pick<AdMetricRow, keyof AdTotals>[]): AdTotals {
  return rows.reduce<AdTotals>(
    (acc, r) => ({
      spend_cents: acc.spend_cents + Number(r.spend_cents),
      impressions: acc.impressions + Number(r.impressions),
      clicks: acc.clicks + Number(r.clicks),
      leads: acc.leads + Number(r.leads),
      conversations: acc.conversations + Number(r.conversations),
    }),
    { ...ZERO },
  );
}

/** Divisão que devolve null quando o denominador é zero (exibe "—"). */
export function ratio(num: number, den: number): number | null {
  return den > 0 ? num / den : null;
}

export interface DerivedMetrics {
  ctr: number | null;
  cpc_cents: number | null;
  /** Resultados da plataforma = leads + conversas iniciadas. */
  results: number;
  cost_per_result_cents: number | null;
}

export function derive(t: AdTotals): DerivedMetrics {
  const results = t.leads + t.conversations;
  return {
    ctr: ratio(t.clicks, t.impressions),
    cpc_cents: ratio(t.spend_cents, t.clicks),
    results,
    cost_per_result_cents: ratio(t.spend_cents, results),
  };
}

export interface DailyPoint {
  date: string;
  meta: number;
  google: number;
}

/** Gasto diário em reais por plataforma, com dias sem dado preenchidos com 0. */
export function dailySpend(rows: AdMetricRow[], range: DateRange): DailyPoint[] {
  const byDay = new Map<string, DailyPoint>(
    eachDay(range).map((d) => [d, { date: d, meta: 0, google: 0 }]),
  );
  for (const r of rows) {
    const p = byDay.get(r.date);
    if (p) p[r.platform] += Number(r.spend_cents) / 100;
  }
  return [...byDay.values()];
}

export interface CampaignSummary extends AdTotals, DerivedMetrics {
  platform: AdPlatform;
  campaign_id: string;
  campaign_name: string;
}

export function byCampaign(rows: AdMetricRow[]): CampaignSummary[] {
  const groups = new Map<string, AdMetricRow[]>();
  for (const r of rows) {
    const k = `${r.platform}|${r.campaign_id}`;
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  return [...groups.values()]
    .map((g) => {
      // Nome mais recente vence (campanha renomeada no meio do período).
      const latest = g.reduce((a, b) => (b.date > a.date ? b : a));
      const totals = sumMetrics(g);
      return {
        platform: latest.platform,
        campaign_id: latest.campaign_id,
        campaign_name: latest.campaign_name || latest.campaign_id,
        ...totals,
        ...derive(totals),
      };
    })
    .sort((a, b) => b.spend_cents - a.spend_cents);
}

// ---------------------------------------------------------------------------
// Cruzamento com o CRM
// ---------------------------------------------------------------------------

/**
 * Ordem = prioridade. `trafego` é o lead pago sem plataforma marcada (tag
 * genérica usada no funil); fica depois das plataformas para não roubar
 * leads que também têm meta_ads/google_ads.
 */
export const CRM_SOURCE_TAGS = ["meta_ads", "google_ads", "trafego", "organico", "indicacao"] as const;
export type CrmSource = (typeof CRM_SOURCE_TAGS)[number] | "outros";

export const CRM_SOURCE_LABEL: Record<CrmSource, string> = {
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
  trafego: "Tráfego (plataforma não marcada)",
  organico: "Orgânico",
  indicacao: "Indicação",
  outros: "Sem origem",
};

export interface CrmLeadLite {
  tags: string[] | null;
  status: string;
  value_cents: number | null;
  created_at: string;
  closed_at: string | null;
}

/** Primeira tag de origem reconhecida decide; sem tag → "outros". */
export function leadSource(tags: string[] | null): CrmSource {
  const set = new Set(tags ?? []);
  return CRM_SOURCE_TAGS.find((t) => set.has(t)) ?? "outros";
}

export interface CrmCross {
  leadsBySource: Record<CrmSource, number>;
  contractsBySource: Record<CrmSource, number>;
  revenueCentsBySource: Record<CrmSource, number>;
  totalLeads: number;
  totalContracts: number;
  totalRevenueCents: number;
}

function emptyBySource(): Record<CrmSource, number> {
  return { meta_ads: 0, google_ads: 0, trafego: 0, organico: 0, indicacao: 0, outros: 0 };
}

/**
 * `created` = leads criados no período; `won` = negócios ganhos (status won)
 * com fechamento no período. Os dois conjuntos vêm filtrados do banco.
 */
export function crossCrm(created: CrmLeadLite[], won: CrmLeadLite[]): CrmCross {
  const leadsBySource = emptyBySource();
  const contractsBySource = emptyBySource();
  const revenueCentsBySource = emptyBySource();
  for (const l of created) leadsBySource[leadSource(l.tags)]++;
  for (const l of won) {
    const s = leadSource(l.tags);
    contractsBySource[s]++;
    revenueCentsBySource[s] += Number(l.value_cents ?? 0);
  }
  const sum = (r: Record<CrmSource, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  return {
    leadsBySource,
    contractsBySource,
    revenueCentsBySource,
    totalLeads: created.length,
    totalContracts: won.length,
    totalRevenueCents: sum(revenueCentsBySource),
  };
}

export interface PlatformSummary extends AdTotals, DerivedMetrics {
  platform: AdPlatform;
  crmLeads: number;
  contracts: number;
  revenue_cents: number;
  real_cpl_cents: number | null;
  cost_per_contract_cents: number | null;
  roas: number | null;
}

export function platformSummaries(rows: AdMetricRow[], crm: CrmCross): PlatformSummary[] {
  return AD_PLATFORMS.map((platform) => {
    const totals = sumMetrics(rows.filter((r) => r.platform === platform));
    const tag = AD_PLATFORM_CRM_TAG[platform] as CrmSource;
    const crmLeads = crm.leadsBySource[tag];
    const contracts = crm.contractsBySource[tag];
    const revenue = crm.revenueCentsBySource[tag];
    return {
      platform,
      ...totals,
      ...derive(totals),
      crmLeads,
      contracts,
      revenue_cents: revenue,
      real_cpl_cents: ratio(totals.spend_cents, crmLeads),
      cost_per_contract_cents: ratio(totals.spend_cents, contracts),
      roas: ratio(revenue, totals.spend_cents),
    };
  });
}
