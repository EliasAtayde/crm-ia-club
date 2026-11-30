/**
 * POST /api/v1/integrations/google-ads/ingest
 *
 * Recebe as métricas que o Google Ads Script (rodando dentro da conta Google
 * Ads) envia. Gratuito: dispensa o developer token da API oficial.
 *
 * Auth: `Authorization: Bearer <GOOGLE_ADS_INGEST_SECRET>` (mín. 32 chars),
 * comparado em tempo constante. A organização vem de ADS_ORGANIZATION_ID —
 * fonte confiável — e NUNCA do body. Body validado por Zod e limitado em tamanho.
 */
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { bearerFrom, secretMatches } from "@/lib/ads/auth";
import { googleAdsIngestSchema, mapGoogleAdsPayload } from "@/lib/ads/google";
import { upsertAdMetrics } from "@/lib/ads/store";
import { getAdsConfigStatus } from "@/lib/ads/sync";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const status = getAdsConfigStatus();

  if (!status.google.configured || !status.organizationId) {
    return fail("unavailable", "Integração Google Ads não configurada no servidor.", 503, {
      requestId,
    });
  }
  if (!secretMatches(bearerFrom(req.headers.get("authorization")), env.GOOGLE_ADS_INGEST_SECRET)) {
    return fail("unauthenticated", "Segredo inválido.", 401, { requestId });
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return fail("invalid_request", "Payload grande demais.", 413, { requestId });
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return fail("invalid_request", "Payload grande demais.", 413, { requestId });
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail("invalid_request", "JSON inválido.", 400, { requestId });
  }
  const parsed = googleAdsIngestSchema.safeParse(json);
  if (!parsed.success) {
    return fail("validation_failed", "Payload fora do formato esperado.", 422, {
      requestId,
      details: parsed.error.flatten(),
    });
  }

  const rows = mapGoogleAdsPayload(parsed.data);
  let saved: number;
  try {
    saved = await upsertAdMetrics(createAdminClient(), status.organizationId, rows);
  } catch {
    return fail("internal_error", "Falha ao gravar métricas.", 500, { requestId });
  }

  void audit({
    action: "ads.google_ingested",
    organizationId: status.organizationId,
    resourceType: "ad_campaign_daily_metrics",
    requestId,
    bypassedRls: true,
    metadata: { account_id: rows[0]?.account_id ?? parsed.data.account_id, rows: saved },
  });

  return ok({ saved }, { requestId });
}
