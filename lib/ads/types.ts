/**
 * Dashboard de tráfego — tipos compartilhados (migration 0087).
 *
 * Uma `AdMetricRow` é uma linha de `ad_campaign_daily_metrics`: uma campanha num
 * dia. Meta e Google convergem para este formato antes de gravar, então o
 * dashboard nunca precisa saber de onde a linha veio para somar.
 */

// Union LITERAL de propósito: o invariante tests/invariants/vocabulario-banco-x-
// typescript.test.ts lê este tipo do arquivo e compara com o CHECK
// ad_campaign_daily_metrics_platform_check (migration 0087).
export type AdPlatform = "meta" | "google";
export const AD_PLATFORMS: readonly AdPlatform[] = ["meta", "google"];

export const AD_PLATFORM_LABEL: Record<AdPlatform, string> = {
  meta: "Meta Ads",
  google: "Google Ads",
};

/** Tag de origem no CRM correspondente a cada plataforma (crm_leads.tags). */
export const AD_PLATFORM_CRM_TAG: Record<AdPlatform, string> = {
  meta: "meta_ads",
  google: "google_ads",
};

export interface AdMetricRow {
  platform: AdPlatform;
  account_id: string;
  campaign_id: string;
  campaign_name: string;
  /** YYYY-MM-DD */
  date: string;
  spend_cents: number;
  currency: string;
  impressions: number;
  clicks: number;
  leads: number;
  conversations: number;
}
