/**
 * GET /api/v1/cron/ads-sync
 *
 * Cron diário: puxa da Meta Marketing API os últimos 7 dias por campanha e
 * regrava em `ad_campaign_daily_metrics` (a Meta reprocessa dias recentes).
 * Também atualiza o Instagram orgânico (últimos 3 dias + posts recentes).
 * Google não passa por aqui — o Google Ads Script empurra os dados (ingest).
 *
 * Auth: `Authorization: Bearer <CRON_SECRET|INTERNAL_CRON_SECRET|INTERNAL_SECRET>`
 * (Vercel Cron envia CRON_SECRET automaticamente). Fail-closed.
 * `?days=N` (1–400) permite backfill manual.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { isAuthorizedCron } from "@/lib/ads/auth";
import { getAdsConfigStatus, syncMetaAds } from "@/lib/ads/sync";
import { syncInstagram } from "@/lib/instagram/sync";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  if (
    !isAuthorizedCron(req.headers.get("authorization"), [
      env.CRON_SECRET,
      env.INTERNAL_CRON_SECRET,
      env.INTERNAL_SECRET,
    ])
  ) {
    return fail("forbidden", "Cron secret missing or invalid.", 403, { requestId });
  }

  const daysParam = Number(req.nextUrl.searchParams.get("days") ?? 7);
  const days = Number.isFinite(daysParam) ? daysParam : 7;
  const [result, instagram] = await Promise.all([syncMetaAds(days), syncInstagram(3)]);

  if (!instagram.skipped) {
    void audit({
      action: "instagram.synced",
      organizationId: getAdsConfigStatus().organizationId,
      resourceType: "instagram_account_daily",
      requestId,
      bypassedRls: true,
      metadata: {
        trigger: "cron",
        accounts: instagram.accounts,
        days: instagram.days,
        media: instagram.media,
        errors: instagram.errors,
      },
    });
  }

  if (result.skipped) {
    return ok({ skipped: result.skipped, instagram }, { requestId });
  }

  void audit({
    action: "ads.meta_synced",
    organizationId: getAdsConfigStatus().organizationId,
    resourceType: "ad_campaign_daily_metrics",
    requestId,
    bypassedRls: true,
    metadata: {
      trigger: "cron",
      rows: result.rows,
      since: result.since,
      until: result.until,
      errors: result.errors,
    },
  });

  // 200 mesmo com erro parcial: o detalhe por conta vai em `errors` (e no audit).
  return ok({ ...result, instagram }, { requestId });
}
