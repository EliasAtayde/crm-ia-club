/**
 * Orquestra o sync da Meta: lê as credenciais da env, busca cada conta e grava.
 * Chamado pelo cron diário e pelo botão "Sincronizar agora" do dashboard.
 */
import { z } from "zod";

import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

import { fetchMetaCampaignInsights, MetaApiError, parseMetaAccountIds } from "./meta";
import { ymdInSaoPaulo } from "./period";
import { upsertAdMetrics } from "./store";

export { ymdInSaoPaulo };

const uuid = z.string().uuid();

export interface AdsConfigStatus {
  organizationId: string | null;
  meta: { configured: boolean; accounts: number };
  google: { configured: boolean };
}

export function getAdsConfigStatus(): AdsConfigStatus {
  const org = uuid.safeParse(env.ADS_ORGANIZATION_ID);
  const accounts = parseMetaAccountIds(env.META_AD_ACCOUNT_IDS);
  return {
    organizationId: org.success ? org.data : null,
    meta: { configured: !!env.META_ADS_ACCESS_TOKEN && accounts.length > 0, accounts: accounts.length },
    google: { configured: env.GOOGLE_ADS_INGEST_SECRET.length >= 32 },
  };
}

export function syncWindow(days: number, now = new Date()): { since: string; until: string } {
  const safeDays = Math.min(Math.max(Math.trunc(days), 1), 90);
  const start = new Date(now.getTime() - (safeDays - 1) * 86_400_000);
  return { since: ymdInSaoPaulo(start), until: ymdInSaoPaulo(now) };
}

export interface MetaSyncResult {
  ok: boolean;
  rows: number;
  since: string;
  until: string;
  errors: { accountId: string; message: string }[];
  skipped?: "not_configured";
}

export async function syncMetaAds(days = 7): Promise<MetaSyncResult> {
  const status = getAdsConfigStatus();
  const { since, until } = syncWindow(days);
  if (!status.organizationId || !status.meta.configured) {
    return { ok: false, rows: 0, since, until, errors: [], skipped: "not_configured" };
  }

  const admin = createAdminClient();
  const errors: MetaSyncResult["errors"] = [];
  let rows = 0;

  for (const accountId of parseMetaAccountIds(env.META_AD_ACCOUNT_IDS)) {
    try {
      const metrics = await fetchMetaCampaignInsights({
        token: env.META_ADS_ACCESS_TOKEN,
        accountId,
        since,
        until,
      });
      rows += await upsertAdMetrics(admin, status.organizationId, metrics);
    } catch (e) {
      // Uma conta com problema (token sem acesso a ela) não derruba as outras.
      const message = e instanceof MetaApiError || e instanceof Error ? e.message : String(e);
      errors.push({ accountId, message });
    }
  }

  return { ok: errors.length === 0, rows, since, until, errors };
}
