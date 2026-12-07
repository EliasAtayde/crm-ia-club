/**
 * Instagram Graph API (conta profissional ligada a uma Página) — métricas
 * orgânicas da conta e dos posts. Gratuito; precisa de token com
 * instagram_basic + instagram_manage_insights + pages_read_engagement.
 *
 * Token sempre no header Authorization, nunca na query string (doutrina).
 */
import { META_GRAPH_VERSION } from "@/lib/ads/meta";

const GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export class InstagramApiError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = "InstagramApiError";
  }
}

export interface IgAccount {
  id: string;
  username: string;
  followers_count: number | null;
}

export interface IgDailyRow {
  ig_user_id: string;
  username: string;
  date: string;
  followers_count: number | null;
  reach: number;
  views: number;
  profile_views: number;
  website_clicks: number;
  accounts_engaged: number;
  total_interactions: number;
}

export interface IgMediaRow {
  ig_user_id: string;
  media_id: string;
  media_type: string;
  media_product_type: string;
  caption: string;
  permalink: string;
  thumbnail_url: string | null;
  posted_at: string;
  like_count: number;
  comments_count: number;
  reach: number;
  views: number;
  saved: number;
  shares: number;
  total_interactions: number;
}

type Fetch = typeof fetch;

async function graphGet<T>(
  path: string,
  token: string,
  params: Record<string, string> = {},
  fetchImpl: Fetch = fetch,
): Promise<T> {
  const url = path.startsWith("https://")
    ? new URL(path)
    : new URL(`${GRAPH_BASE}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // Paginação da Meta só é seguida dentro do próprio graph.facebook.com.
  if (url.hostname !== "graph.facebook.com") throw new InstagramApiError("Host de paginação inesperado");
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string; code?: number };
  };
  if (!res.ok || body.error) {
    throw new InstagramApiError(body.error?.message ?? `HTTP ${res.status}`, body.error?.code);
  }
  return body;
}

function n(v: unknown): number {
  const x = Number(v ?? 0);
  return Number.isFinite(x) && x > 0 ? Math.round(x) : 0;
}

/**
 * Descobre as contas de Instagram que o token enxerga: páginas atribuídas ao
 * usuário de sistema → instagram_business_account. Se `ids` vier (env),
 * restringe a eles.
 */
export async function discoverIgAccounts(
  token: string,
  ids: string[] = [],
  fetchImpl: Fetch = fetch,
): Promise<IgAccount[]> {
  const out = new Map<string, IgAccount>();
  if (ids.length > 0) {
    for (const id of ids) {
      const a = await graphGet<{ id: string; username?: string; followers_count?: number }>(
        id,
        token,
        { fields: "id,username,followers_count" },
        fetchImpl,
      );
      out.set(a.id, { id: a.id, username: a.username ?? "", followers_count: a.followers_count ?? null });
    }
    return [...out.values()];
  }
  let next: string | null = "me/accounts";
  let params: Record<string, string> = {
    fields: "instagram_business_account{id,username,followers_count}",
    limit: "100",
  };
  while (next) {
    const page: {
      data?: { instagram_business_account?: { id: string; username?: string; followers_count?: number } }[];
      paging?: { next?: string };
    } = await graphGet(next, token, params, fetchImpl);
    for (const p of page.data ?? []) {
      const ig = p.instagram_business_account;
      if (ig?.id) out.set(ig.id, { id: ig.id, username: ig.username ?? "", followers_count: ig.followers_count ?? null });
    }
    next = page.paging?.next ?? null;
    params = {};
  }
  return [...out.values()];
}

export const ACCOUNT_METRICS = [
  "reach",
  "views",
  "profile_views",
  "website_clicks",
  "accounts_engaged",
  "total_interactions",
] as const;

interface InsightValue {
  name: string;
  total_value?: { value?: number };
  values?: { value?: number }[];
}

export function mapAccountInsights(
  account: IgAccount,
  date: string,
  data: InsightValue[],
  followers: number | null,
): IgDailyRow {
  const get = (name: string) => {
    const m = data.find((d) => d.name === name);
    return n(m?.total_value?.value ?? m?.values?.[0]?.value);
  };
  return {
    ig_user_id: account.id,
    username: account.username,
    date,
    followers_count: followers,
    reach: get("reach"),
    views: get("views"),
    profile_views: get("profile_views"),
    website_clicks: get("website_clicks"),
    accounts_engaged: get("accounts_engaged"),
    total_interactions: get("total_interactions"),
  };
}

/** Unix (segundos) do início do dia em São Paulo (UTC-3, sem horário de verão). */
export function spDayBounds(ymd: string): { since: number; until: number } {
  const since = Math.floor(new Date(`${ymd}T03:00:00Z`).getTime() / 1000);
  return { since, until: since + 86_400 };
}

/** Métricas de um dia da conta (total_value — a Meta só entrega assim as novas). */
export async function fetchAccountDay(
  token: string,
  account: IgAccount,
  ymd: string,
  followers: number | null,
  fetchImpl: Fetch = fetch,
): Promise<IgDailyRow> {
  const { since, until } = spDayBounds(ymd);
  const res = await graphGet<{ data?: InsightValue[] }>(
    `${account.id}/insights`,
    token,
    {
      metric: ACCOUNT_METRICS.join(","),
      period: "day",
      metric_type: "total_value",
      since: String(since),
      until: String(until),
    },
    fetchImpl,
  );
  return mapAccountInsights(account, ymd, res.data ?? [], followers);
}

interface RawMedia {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
  thumbnail_url?: string;
  media_url?: string;
}

export function mapMedia(account: IgAccount, m: RawMedia, insights: InsightValue[]): IgMediaRow {
  const get = (name: string) => {
    const x = insights.find((d) => d.name === name);
    return n(x?.values?.[0]?.value ?? x?.total_value?.value);
  };
  const isVideo = m.media_type === "VIDEO";
  return {
    ig_user_id: account.id,
    media_id: m.id,
    media_type: m.media_type ?? "",
    media_product_type: m.media_product_type ?? "",
    caption: (m.caption ?? "").slice(0, 2000),
    permalink: m.permalink ?? "",
    thumbnail_url: (isVideo ? m.thumbnail_url : m.media_url) ?? m.thumbnail_url ?? null,
    posted_at: m.timestamp ?? new Date(0).toISOString(),
    like_count: n(m.like_count),
    comments_count: n(m.comments_count),
    reach: get("reach"),
    views: get("views"),
    saved: get("saved"),
    shares: get("shares"),
    total_interactions: get("total_interactions"),
  };
}

const MEDIA_METRICS = ["reach", "views", "saved", "shares", "total_interactions"];

/** Posts mais recentes (até `limit`) com as métricas de cada um. */
export async function fetchRecentMedia(
  token: string,
  account: IgAccount,
  limit = 50,
  fetchImpl: Fetch = fetch,
): Promise<IgMediaRow[]> {
  const rows: IgMediaRow[] = [];
  let next: string | null = `${account.id}/media`;
  let params: Record<string, string> = {
    fields:
      "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url",
    limit: String(Math.min(limit, 50)),
  };
  while (next && rows.length < limit) {
    const page: { data?: RawMedia[]; paging?: { next?: string } } = await graphGet(next, token, params, fetchImpl);
    for (const m of page.data ?? []) {
      if (rows.length >= limit) break;
      let insights: InsightValue[] = [];
      try {
        const r = await graphGet<{ data?: InsightValue[] }>(
          `${m.id}/insights`,
          token,
          { metric: MEDIA_METRICS.join(",") },
          fetchImpl,
        );
        insights = r.data ?? [];
      } catch {
        // Story expirado, álbum antigo ou métrica não suportada para o tipo:
        // o post entra com curtidas/comentários e métricas zeradas.
      }
      rows.push(mapMedia(account, m, insights));
    }
    next = page.paging?.next ?? null;
    params = {};
  }
  return rows;
}
