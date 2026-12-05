/** Agregações puras do Instagram orgânico para o dashboard. */
export interface IgDailyLite {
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

export interface IgTotals {
  username: string;
  followers: number | null;
  followersDelta: number | null;
  reach: number;
  views: number;
  profile_views: number;
  website_clicks: number;
  total_interactions: number;
  days: number;
}

/**
 * Soma o período. Seguidores = foto mais recente; variação = mais recente menos
 * a mais antiga do período (só existe quando há duas fotos).
 */
export function igTotals(rows: IgDailyLite[]): IgTotals {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const withFollowers = sorted.filter((r) => r.followers_count != null);
  const last = withFollowers.at(-1)?.followers_count ?? null;
  const first = withFollowers[0]?.followers_count ?? null;
  const sum = (k: keyof IgDailyLite) => sorted.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  return {
    username: sorted.at(-1)?.username ?? "",
    followers: last,
    followersDelta: withFollowers.length >= 2 && last != null && first != null ? last - first : null,
    reach: sum("reach"),
    views: sum("views"),
    profile_views: sum("profile_views"),
    website_clicks: sum("website_clicks"),
    total_interactions: sum("total_interactions"),
    days: new Set(sorted.filter((r) => r.reach || r.views || r.profile_views).map((r) => r.date)).size,
  };
}

export interface IgMediaLite {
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

/** Rótulo curto do formato do post. */
export function mediaLabel(m: Pick<IgMediaLite, "media_type" | "media_product_type">): string {
  if (m.media_product_type === "REELS") return "Reels";
  if (m.media_product_type === "STORY") return "Story";
  if (m.media_type === "CAROUSEL_ALBUM") return "Carrossel";
  if (m.media_type === "VIDEO") return "Vídeo";
  return "Foto";
}

/** Engajamento = interações / alcance (null sem alcance). */
export function engagementRate(m: Pick<IgMediaLite, "reach" | "total_interactions" | "like_count" | "comments_count" | "saved" | "shares">): number | null {
  if (!m.reach) return null;
  const inter = m.total_interactions || m.like_count + m.comments_count + m.saved + m.shares;
  return inter / m.reach;
}
