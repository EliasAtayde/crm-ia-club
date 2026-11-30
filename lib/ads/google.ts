/**
 * Google Ads — ingestão via Google Ads Script (gratuito, sem developer token).
 *
 * O script roda DENTRO da conta Google Ads (Ferramentas → Scripts), consulta o
 * relatório de campanhas e faz POST para /api/v1/integrations/google-ads/ingest
 * com `Authorization: Bearer <GOOGLE_ADS_INGEST_SECRET>`. A API oficial do
 * Google Ads exige developer token aprovado; o script não.
 */
import { z } from "zod";

import type { AdMetricRow } from "./types";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data deve ser YYYY-MM-DD");
const nonNeg = z.coerce.number().finite().min(0);

export const googleAdsIngestSchema = z.object({
  account_id: z.string().trim().min(1).max(32),
  currency: z.string().trim().length(3).default("BRL"),
  rows: z
    .array(
      z.object({
        campaign_id: z.string().trim().min(1).max(64),
        campaign_name: z.string().max(500).default(""),
        date: dateStr,
        cost_micros: nonNeg,
        impressions: nonNeg,
        clicks: nonNeg,
        conversions: nonNeg.default(0),
      }),
    )
    .max(10_000),
});

export type GoogleAdsIngestPayload = z.infer<typeof googleAdsIngestSchema>;

/** "123-456-7890" → "1234567890" (forma estável para chave). */
export function normalizeGoogleCustomerId(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function mapGoogleAdsPayload(payload: GoogleAdsIngestPayload): AdMetricRow[] {
  const accountId = normalizeGoogleCustomerId(payload.account_id);
  const currency = payload.currency.toUpperCase();
  return payload.rows.map((r) => ({
    platform: "google" as const,
    account_id: accountId,
    campaign_id: r.campaign_id,
    campaign_name: r.campaign_name,
    date: r.date,
    // 1 unidade = 1.000.000 micros → centavos = micros / 10.000
    spend_cents: Math.round(r.cost_micros / 10_000),
    currency,
    impressions: Math.round(r.impressions),
    clicks: Math.round(r.clicks),
    leads: r.conversions,
    conversations: 0,
  }));
}

/**
 * Script para colar no Google Ads. `__INGEST_URL__` é preenchido pela tela;
 * o segredo o usuário cola à mão (nunca renderizamos o segredo na página).
 */
export function buildGoogleAdsScript(ingestUrl: string): string {
  return `/**
 * CRM Agência Atayde — envia métricas de campanhas para o dashboard.
 * Google Ads → Ferramentas → Ações em massa → Scripts → (+) → cole tudo isto.
 * Programe para rodar "Diariamente" (ou "De hora em hora").
 */
var INGEST_URL = '${ingestUrl}';
var SECRET = 'COLE_AQUI_O_GOOGLE_ADS_INGEST_SECRET';
var DAYS = 30; // janela regravada a cada execução (conversões chegam atrasadas)

function main() {
  var account = AdsApp.currentAccount();
  var tz = account.getTimeZone();
  var end = new Date();
  var start = new Date(end.getTime() - (DAYS - 1) * 86400000);
  var fmt = function (d) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); };

  var query =
    'SELECT campaign.id, campaign.name, segments.date, metrics.cost_micros, ' +
    'metrics.impressions, metrics.clicks, metrics.conversions ' +
    'FROM campaign WHERE segments.date BETWEEN "' + fmt(start) + '" AND "' + fmt(end) + '"';

  var rows = [];
  var it = AdsApp.search(query);
  while (it.hasNext()) {
    var r = it.next();
    rows.push({
      campaign_id: String(r.campaign.id),
      campaign_name: r.campaign.name,
      date: r.segments.date,
      cost_micros: Number(r.metrics.costMicros || 0),
      impressions: Number(r.metrics.impressions || 0),
      clicks: Number(r.metrics.clicks || 0),
      conversions: Number(r.metrics.conversions || 0)
    });
  }

  var res = UrlFetchApp.fetch(INGEST_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + SECRET },
    payload: JSON.stringify({
      account_id: account.getCustomerId(),
      currency: account.getCurrencyCode(),
      rows: rows
    }),
    muteHttpExceptions: true
  });
  Logger.log('CRM respondeu ' + res.getResponseCode() + ': ' + res.getContentText());
}
`;
}
