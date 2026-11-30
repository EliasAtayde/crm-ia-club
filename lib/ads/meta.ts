/**
 * Meta Marketing API — insights por campanha/dia (gratuito, só precisa de token).
 *
 * Token vai no header `Authorization: Bearer`, NUNCA na query string (doutrina:
 * query string vaza em logs de proxy/Vercel). A Graph API aceita o header.
 */
import type { AdMetricRow } from "./types";

export const META_GRAPH_VERSION = "v23.0";
const GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

/** Ações que a Meta conta como lead. `lead` já agrega pixel + formulário. */
const LEAD_ACTION = "lead";
const LEAD_FALLBACK_ACTIONS = [
  "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead",
] as const;
/** Clique-para-WhatsApp/Messenger/Direct: a métrica é conversa iniciada. */
const CONVERSATION_ACTION = "onsite_conversion.messaging_conversation_started_7d";

interface MetaAction {
  action_type: string;
  value: string;
}

export interface MetaInsightRow {
  account_id?: string;
  account_currency?: string;
  campaign_id?: string;
  campaign_name?: string;
  date_start?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  actions?: MetaAction[];
}

interface MetaInsightsPage {
  data?: MetaInsightRow[];
  paging?: { next?: string };
  error?: { message?: string; code?: number; type?: string };
}

/** Normaliza "123", "act_123" → "act_123". */
export function normalizeMetaAccountId(raw: string): string {
  const id = raw.trim();
  return id.startsWith("act_") ? id : `act_${id}`;
}

export function parseMetaAccountIds(csv: string): string[] {
  return csv
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(normalizeMetaAccountId);
}

function num(v: string | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function actionValue(actions: MetaAction[] | undefined, type: string): number {
  return num(actions?.find((a) => a.action_type === type)?.value);
}

export function countMetaLeads(actions: MetaAction[] | undefined): number {
  const direct = actionValue(actions, LEAD_ACTION);
  if (direct > 0) return direct;
  return LEAD_FALLBACK_ACTIONS.reduce((sum, t) => sum + actionValue(actions, t), 0);
}

/** Converte uma linha da Graph API no formato da tabela. `null` = linha inútil. */
export function mapMetaInsight(row: MetaInsightRow, accountId: string): AdMetricRow | null {
  if (!row.campaign_id || !row.date_start) return null;
  return {
    platform: "meta",
    account_id: normalizeMetaAccountId(row.account_id ?? accountId),
    campaign_id: row.campaign_id,
    campaign_name: row.campaign_name ?? "",
    date: row.date_start,
    // spend vem em unidade da moeda ("12.34"); arredonda para centavos.
    spend_cents: Math.round(num(row.spend) * 100),
    currency: (row.account_currency ?? "BRL").toUpperCase(),
    impressions: Math.round(num(row.impressions)),
    clicks: Math.round(num(row.clicks)),
    leads: countMetaLeads(row.actions),
    conversations: actionValue(row.actions, CONVERSATION_ACTION),
  };
}

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly accountId: string,
  ) {
    super(message);
    this.name = "MetaApiError";
  }
}

export interface FetchMetaOptions {
  token: string;
  accountId: string;
  since: string;
  until: string;
  fetchImpl?: typeof fetch;
  /** Trava de segurança contra paginação infinita. */
  maxPages?: number;
}

export async function fetchMetaCampaignInsights(opts: FetchMetaOptions): Promise<AdMetricRow[]> {
  const doFetch = opts.fetchImpl ?? fetch;
  const accountId = normalizeMetaAccountId(opts.accountId);
  const params = new URLSearchParams({
    level: "campaign",
    time_increment: "1",
    time_range: JSON.stringify({ since: opts.since, until: opts.until }),
    fields:
      "account_id,account_currency,campaign_id,campaign_name,spend,impressions,clicks,actions",
    limit: "500",
  });
  let url: string | undefined = `${GRAPH_BASE}/${accountId}/insights?${params.toString()}`;
  const out: AdMetricRow[] = [];
  const maxPages = opts.maxPages ?? 50;

  for (let page = 0; url && page < maxPages; page++) {
    const res = await doFetch(url, {
      headers: { Authorization: `Bearer ${opts.token}` },
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as MetaInsightsPage;
    if (!res.ok || body.error) {
      throw new MetaApiError(
        body.error?.message ?? `Meta API respondeu ${res.status}`,
        res.status,
        accountId,
      );
    }
    for (const row of body.data ?? []) {
      const mapped = mapMetaInsight(row, accountId);
      if (mapped) out.push(mapped);
    }
    // `paging.next` só é seguido se continuar no host da Graph API.
    const next = body.paging?.next;
    url = next && next.startsWith("https://graph.facebook.com/") ? next : undefined;
  }
  return out;
}
