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

/** Máximo de dias por sync (a Meta guarda ~37 meses; 400 cobre 12 meses com folga). */
export const MAX_SYNC_DAYS = 400;
/** A Graph API responde melhor a janelas curtas: o histórico é buscado em blocos. */
const CHUNK_DAYS = 90;

export function syncWindow(days: number, now = new Date()): { since: string; until: string } {
  const safeDays = Math.min(Math.max(Math.trunc(days), 1), MAX_SYNC_DAYS);
  const start = new Date(now.getTime() - (safeDays - 1) * 86_400_000);
  return { since: ymdInSaoPaulo(start), until: ymdInSaoPaulo(now) };
}

function shiftYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Divide [since, until] em blocos de até CHUNK_DAYS dias, em ordem. */
export function chunkRange(
  since: string,
  until: string,
  size = CHUNK_DAYS,
): { since: string; until: string }[] {
  const out: { since: string; until: string }[] = [];
  for (let start = since; start <= until; start = shiftYmd(start, size)) {
    const end = shiftYmd(start, size - 1);
    out.push({ since: start, until: end < until ? end : until });
  }
  return out;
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
      for (const chunk of chunkRange(since, until)) {
        const metrics = await fetchMetaCampaignInsights({
          token: env.META_ADS_ACCESS_TOKEN,
          accountId,
          since: chunk.since,
          until: chunk.until,
        });
        rows += await upsertAdMetrics(admin, status.organizationId, metrics);
      }
    } catch (e) {
      // Uma conta com problema (token sem acesso a ela) não derruba as outras.
      const message = e instanceof MetaApiError || e instanceof Error ? e.message : String(e);
      errors.push({ accountId, message });
    }
  }

  return { ok: errors.length === 0, rows, since, until, errors };
}
