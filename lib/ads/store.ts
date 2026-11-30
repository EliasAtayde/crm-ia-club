/**
 * Gravação idempotente em `ad_campaign_daily_metrics` (migration 0087).
 *
 * Usa o admin client (cron e ingest não têm sessão), então o `organizationId`
 * TEM de vir de fonte confiável — aqui, a env ADS_ORGANIZATION_ID resolvida por
 * quem chama. Nunca do body.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { AdMetricRow } from "./types";

const CHUNK = 500;

export async function upsertAdMetrics(
  client: SupabaseClient,
  organizationId: string,
  rows: AdMetricRow[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const syncedAt = new Date().toISOString();
  // Mesma campanha/dia repetida no lote faria o Postgres recusar o upsert
  // ("cannot affect row a second time"); a última ocorrência vence.
  const dedup = new Map<string, AdMetricRow>();
  for (const r of rows) dedup.set(`${r.platform}|${r.campaign_id}|${r.date}`, r);
  const all = [...dedup.values()].map((r) => ({
    ...r,
    organization_id: organizationId,
    synced_at: syncedAt,
  }));

  for (let i = 0; i < all.length; i += CHUNK) {
    const { error } = await client
      .from("ad_campaign_daily_metrics")
      .upsert(all.slice(i, i + CHUNK), {
        onConflict: "organization_id,platform,campaign_id,date",
      });
    if (error) throw new Error(`upsert ad_campaign_daily_metrics: ${error.message}`);
  }
  return all.length;
}
