import { describe, expect, it } from "vitest";

import { engagementRate, igTotals, mediaLabel } from "./aggregate";
import { mapAccountInsights, mapMedia, spDayBounds } from "./graph";
import { parseIgIds } from "./sync";

const acc = { id: "178", username: "dayanamariz", followers_count: 1000 };

describe("graph mappers", () => {
  it("lê total_value das métricas da conta", () => {
    const r = mapAccountInsights(acc, "2026-12-01", [
      { name: "reach", total_value: { value: 120 } },
      { name: "views", total_value: { value: 300 } },
      { name: "profile_views", total_value: { value: 9 } },
    ], null);
    expect(r).toMatchObject({ reach: 120, views: 300, profile_views: 9, website_clicks: 0, date: "2026-12-01" });
  });

  it("mapeia post com insights e usa thumbnail para vídeo", () => {
    const m = mapMedia(acc, {
      id: "m1", media_type: "VIDEO", media_product_type: "REELS", thumbnail_url: "t.jpg", media_url: "v.mp4",
      timestamp: "2026-12-01T10:00:00+0000", like_count: 10, comments_count: 2,
    }, [{ name: "reach", values: [{ value: 500 }] }, { name: "saved", values: [{ value: 4 }] }]);
    expect(m).toMatchObject({ media_id: "m1", thumbnail_url: "t.jpg", reach: 500, saved: 4, like_count: 10 });
  });

  it("dia de São Paulo começa às 03:00 UTC", () => {
    const b = spDayBounds("2026-12-01");
    expect(new Date(b.since * 1000).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(b.until - b.since).toBe(86400);
  });

  it("aceita só IDs numéricos", () => {
    expect(parseIgIds("178, abc ,179")).toEqual(["178", "179"]);
  });
});

describe("aggregate", () => {
  const base = { ig_user_id: "178", username: "d", website_clicks: 0, accounts_engaged: 0, total_interactions: 0, views: 0, profile_views: 0 };
  it("soma o período e calcula variação de seguidores", () => {
    const t = igTotals([
      { ...base, date: "2026-12-01", followers_count: 1000, reach: 10 },
      { ...base, date: "2026-12-02", followers_count: null, reach: 20 },
      { ...base, date: "2026-12-03", followers_count: 1012, reach: 5 },
    ]);
    expect(t).toMatchObject({ followers: 1012, followersDelta: 12, reach: 35 });
  });

  it("sem duas fotos de seguidores não inventa variação", () => {
    expect(igTotals([{ ...base, date: "2026-12-01", followers_count: 1000, reach: 1 }]).followersDelta).toBeNull();
  });

  it("rotula formatos e calcula engajamento", () => {
    expect(mediaLabel({ media_type: "VIDEO", media_product_type: "REELS" })).toBe("Reels");
    expect(mediaLabel({ media_type: "CAROUSEL_ALBUM", media_product_type: "FEED" })).toBe("Carrossel");
    expect(engagementRate({ reach: 200, total_interactions: 20, like_count: 0, comments_count: 0, saved: 0, shares: 0 })).toBe(0.1);
    expect(engagementRate({ reach: 0, total_interactions: 5, like_count: 0, comments_count: 0, saved: 0, shares: 0 })).toBeNull();
  });
});
