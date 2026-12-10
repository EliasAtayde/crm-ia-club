import { describe, expect, it, vi } from "vitest";

import {
  byCampaign,
  crossCrm,
  dailySpend,
  derive,
  leadSource,
  platformSummaries,
  sumMetrics,
} from "./aggregate";
import { secretMatches, isAuthorizedCron } from "./auth";
import { googleAdsIngestSchema, mapGoogleAdsPayload, normalizeGoogleCustomerId } from "./google";
import {
  countMetaLeads,
  fetchMetaCampaignInsights,
  mapMetaInsight,
  parseMetaAccountIds,
} from "./meta";
import { eachDay, monthRange, parseCustomRange, rangeToIsoBounds, resolvePeriod, shiftMonth } from "./period";
import { chunkRange, syncWindow } from "./sync";
import type { AdMetricRow } from "./types";

const row = (over: Partial<AdMetricRow>): AdMetricRow => ({
  platform: "meta",
  account_id: "act_1",
  campaign_id: "c1",
  campaign_name: "Campanha",
  date: "2026-11-01",
  spend_cents: 0,
  currency: "BRL",
  impressions: 0,
  clicks: 0,
  leads: 0,
  conversations: 0,
  ...over,
});

describe("meta", () => {
  it("normaliza ids de conta", () => {
    expect(parseMetaAccountIds("123, act_456\n789")).toEqual(["act_123", "act_456", "act_789"]);
  });

  it("conta lead direto e usa fallback só quando 'lead' não existe", () => {
    expect(
      countMetaLeads([
        { action_type: "lead", value: "4" },
        { action_type: "offsite_conversion.fb_pixel_lead", value: "4" },
      ]),
    ).toBe(4);
    expect(
      countMetaLeads([
        { action_type: "onsite_conversion.lead_grouped", value: "2" },
        { action_type: "offsite_conversion.fb_pixel_lead", value: "1" },
      ]),
    ).toBe(3);
  });

  it("mapeia insight em centavos e conversas de WhatsApp", () => {
    const r = mapMetaInsight(
      {
        account_id: "999",
        account_currency: "brl",
        campaign_id: "c9",
        campaign_name: "Clique WhatsApp",
        date_start: "2026-11-10",
        spend: "123.456",
        impressions: "1000",
        clicks: "50",
        actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "7" }],
      },
      "act_999",
    );
    expect(r).toMatchObject({
      account_id: "act_999",
      spend_cents: 12346,
      currency: "BRL",
      leads: 0,
      conversations: 7,
    });
    expect(mapMetaInsight({ spend: "1" }, "act_1")).toBeNull();
  });

  it("manda o token no header (nunca na URL) e segue a paginação", async () => {
    const calls: { url: string; auth: string | null }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, auth: new Headers(init?.headers).get("authorization") });
      const page2 = u.includes("after=x");
      return new Response(
        JSON.stringify({
          data: [{ campaign_id: page2 ? "b" : "a", date_start: "2026-11-01", spend: "1" }],
          paging: page2 ? {} : { next: "https://graph.facebook.com/v23.0/act_1/insights?after=x" },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const rows = await fetchMetaCampaignInsights({
      token: "TOKEN_SECRETO",
      accountId: "1",
      since: "2026-11-01",
      until: "2026-11-02",
      fetchImpl,
    });
    expect(rows.map((r) => r.campaign_id)).toEqual(["a", "b"]);
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.url).not.toContain("TOKEN_SECRETO");
      expect(c.auth).toBe("Bearer TOKEN_SECRETO");
    }
  });

  it("não segue paging.next para outro host", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ data: [], paging: { next: "https://evil.example/x" } }), {
        status: 200,
      }),
    ) as unknown as typeof fetch;
    await fetchMetaCampaignInsights({ token: "t", accountId: "1", since: "a", until: "b", fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("propaga erro da Graph API", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "Invalid OAuth access token" } }), {
        status: 400,
      }),
    ) as unknown as typeof fetch;
    await expect(
      fetchMetaCampaignInsights({ token: "t", accountId: "1", since: "a", until: "b", fetchImpl }),
    ).rejects.toThrow("Invalid OAuth access token");
  });
});

describe("google", () => {
  it("valida e converte micros em centavos", () => {
    const parsed = googleAdsIngestSchema.parse({
      account_id: "123-456-7890",
      currency: "brl",
      rows: [
        {
          campaign_id: "77",
          campaign_name: "Pesquisa",
          date: "2026-11-05",
          cost_micros: 15_990_000,
          impressions: "300",
          clicks: 12,
          conversions: 1.5,
        },
      ],
    });
    const [r] = mapGoogleAdsPayload(parsed);
    expect(r).toMatchObject({
      platform: "google",
      account_id: "1234567890",
      spend_cents: 1599,
      currency: "BRL",
      impressions: 300,
      leads: 1.5,
    });
    expect(normalizeGoogleCustomerId("123-456-7890")).toBe("1234567890");
  });

  it("recusa data fora do formato e valor negativo", () => {
    const bad = googleAdsIngestSchema.safeParse({
      account_id: "1",
      rows: [{ campaign_id: "1", date: "05/11/2026", cost_micros: -1, impressions: 0, clicks: 0 }],
    });
    expect(bad.success).toBe(false);
  });
});

describe("auth", () => {
  it("compara segredos e é fail-closed", () => {
    expect(secretMatches("abc", "abc")).toBe(true);
    expect(secretMatches("abc", "abd")).toBe(false);
    expect(secretMatches("", "")).toBe(false);
    expect(isAuthorizedCron("Bearer s2", ["", "s1", "s2"])).toBe(true);
    expect(isAuthorizedCron("Bearer x", ["", ""])).toBe(false);
    expect(isAuthorizedCron(null, ["s1"])).toBe(false);
  });
});

describe("period", () => {
  const now = new Date("2026-11-30T15:00:00-03:00");
  it("resolve períodos no fuso de Brasília", () => {
    expect(resolvePeriod("7d", now)).toEqual({ since: "2026-11-24", until: "2026-11-30" });
    expect(resolvePeriod("mes", now)).toEqual({ since: "2026-11-01", until: "2026-11-30" });
    expect(resolvePeriod("mes_anterior", now)).toEqual({ since: "2026-10-01", until: "2026-10-31" });
    expect(resolvePeriod("mes_anterior", new Date("2026-01-15T12:00:00-03:00"))).toEqual({
      since: "2025-12-01",
      until: "2025-12-31",
    });
  });
  it("converte limites de dia para UTC (-03:00)", () => {
    expect(rangeToIsoBounds({ since: "2026-11-01", until: "2026-11-01" })).toEqual({
      fromIso: "2026-11-01T03:00:00.000Z",
      toIso: "2026-11-02T03:00:00.000Z",
    });
    expect(eachDay({ since: "2026-10-30", until: "2026-11-02" })).toHaveLength(4);
  });
  it("valida o período personalizado do calendário", () => {
    expect(parseCustomRange("2026-11-01", "2026-11-15", now)).toEqual({ since: "2026-11-01", until: "2026-11-15" });
    // invertido é trocado
    expect(parseCustomRange("2026-11-15", "2026-11-01", now)).toEqual({ since: "2026-11-01", until: "2026-11-15" });
    // futuro é cortado em hoje
    expect(parseCustomRange("2026-11-20", "2027-02-01", now)).toEqual({ since: "2026-11-20", until: "2026-11-30" });
    // limitado a 400 dias
    expect(parseCustomRange("2020-01-01", "2026-11-30", now)?.since).toBe("2025-10-27");
    // inválidos
    expect(parseCustomRange("2026-02-30", "2026-03-01", now)).toBeNull();
    expect(parseCustomRange("ontem", "2026-03-01", now)).toBeNull();
    expect(parseCustomRange(undefined, undefined, now)).toBeNull();
  });
  it("calcula mês da agenda e navega entre meses", () => {
    expect(monthRange("2026-02-10")).toEqual({ since: "2026-02-01", until: "2026-02-28" });
    expect(monthRange("2026-12-31")).toEqual({ since: "2026-12-01", until: "2026-12-31" });
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftMonth("2026-01-01", -1)).toBe("2025-12-01");
  });
});

describe("aggregate", () => {
  const rows = [
    row({ campaign_id: "a", date: "2026-11-01", spend_cents: 1000, impressions: 1000, clicks: 20, leads: 2 }),
    row({ campaign_id: "a", date: "2026-11-02", spend_cents: 3000, impressions: 1000, clicks: 20, conversations: 2, campaign_name: "Novo nome" }),
    row({ platform: "google", campaign_id: "g", date: "2026-11-02", spend_cents: 6000, impressions: 500, clicks: 10, leads: 1 }),
  ];

  it("soma e deriva sem dividir por zero", () => {
    const t = sumMetrics(rows);
    expect(t).toMatchObject({ spend_cents: 10000, impressions: 2500, clicks: 50, leads: 3, conversations: 2 });
    const d = derive(t);
    expect(d.ctr).toBeCloseTo(0.02);
    expect(d.cpc_cents).toBe(200);
    expect(d.cost_per_result_cents).toBe(2000);
    expect(derive(sumMetrics([])).cpc_cents).toBeNull();
  });

  it("preenche dias sem gasto e separa por plataforma", () => {
    const s = dailySpend(rows, { since: "2026-10-31", until: "2026-11-02" });
    expect(s).toEqual([
      { date: "2026-10-31", meta: 0, google: 0 },
      { date: "2026-11-01", meta: 10, google: 0 },
      { date: "2026-11-02", meta: 30, google: 60 },
    ]);
  });

  it("agrupa por campanha com o nome mais recente, ordenado por gasto", () => {
    const c = byCampaign(rows);
    expect(c.map((x) => x.campaign_id)).toEqual(["g", "a"]);
    expect(c[1]).toMatchObject({ campaign_name: "Novo nome", spend_cents: 4000 });
  });

  it("cruza com o CRM pela tag de origem", () => {
    expect(leadSource(["urgente", "google_ads"])).toBe("google_ads");
    expect(leadSource(null)).toBe("outros");
    // tag genérica de tráfego pago, sem plataforma
    expect(leadSource(["trafego", "multipropriedade"])).toBe("trafego");
    // plataforma marcada vence a tag genérica
    expect(leadSource(["trafego", "google_ads"])).toBe("google_ads");
    // tráfego vence orgânico quando as duas aparecem
    expect(leadSource(["organico", "trafego"])).toBe("trafego");
    const lead = (tags: string[], value = 0) => ({
      tags,
      status: "won",
      value_cents: value,
      created_at: "",
      closed_at: "",
    });
    const crm = crossCrm(
      [lead(["meta_ads"]), lead(["meta_ads"]), lead(["google_ads"]), lead([])],
      [lead(["meta_ads"], 50000)],
    );
    expect(crm.leadsBySource).toMatchObject({ meta_ads: 2, google_ads: 1, outros: 1 });
    const [meta, google] = platformSummaries(rows, crm);
    expect(meta).toMatchObject({ crmLeads: 2, contracts: 1, real_cpl_cents: 2000, cost_per_contract_cents: 4000 });
    expect(meta!.roas).toBeCloseTo(12.5);
    expect(google).toMatchObject({ crmLeads: 1, contracts: 0, cost_per_contract_cents: null });
  });
});

describe("sync window", () => {
  it("divide o histórico em blocos de 90 dias sem buracos nem sobreposição", () => {
    const chunks = chunkRange("2026-01-01", "2026-12-31");
    expect(chunks[0]).toEqual({ since: "2026-01-01", until: "2026-03-31" });
    expect(chunks.at(-1)!.until).toBe("2026-12-31");
    expect(chunks).toHaveLength(5);
    expect(chunkRange("2026-11-01", "2026-11-01")).toEqual([{ since: "2026-11-01", until: "2026-11-01" }]);
  });
  it("aceita até 400 dias", () => {
    const now = new Date("2026-11-30T15:00:00-03:00");
    expect(syncWindow(365, now)).toEqual({ since: "2025-12-01", until: "2026-11-30" });
    expect(syncWindow(9999, now).since).toBe("2025-10-27");
  });
  it("12 meses no filtro do dashboard", () => {
    expect(resolvePeriod("12m", new Date("2026-11-30T15:00:00-03:00"))).toEqual({
      since: "2025-12-01",
      until: "2026-11-30",
    });
  });
});
