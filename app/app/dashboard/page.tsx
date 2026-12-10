import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  byCampaign,
  crossCrm,
  CRM_SOURCE_LABEL,
  dailySpend,
  derive,
  platformSummaries,
  sumMetrics,
  type CrmLeadLite,
  type CrmSource,
} from "@/lib/ads/aggregate";
import { fmtCount, fmtDateBr, fmtInt, fmtMoneyCents, fmtPct, fmtRoas } from "@/lib/ads/format";
import { buildGoogleAdsScript } from "@/lib/ads/google";
import {
  isPeriodKey,
  monthRange,
  parseCustomRange,
  PERIODS,
  rangeToIsoBounds,
  resolvePeriod,
  shiftMonth,
  ymdInSaoPaulo,
  type DateRange,
  type PeriodKey,
} from "@/lib/ads/period";
import { getAdsConfigStatus } from "@/lib/ads/sync";
import {
  AD_PLATFORM_LABEL,
  AD_PLATFORMS,
  type AdMetricRow,
  type AdPlatform,
} from "@/lib/ads/types";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { CalendarDots } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

import { AgendaCalendar, type AgendaMeeting } from "./_components/AgendaCalendar";
import { AgendaRefreshButton } from "./_components/AgendaRefreshButton";
import { CustomRangePicker } from "./_components/CustomRangePicker";
import { GoogleRefreshButton, GoogleScriptsLink } from "./_components/GoogleRefreshButton";
import { SpendChart } from "./_components/SpendChart";
import { SetupPanel } from "./_components/SetupPanel";
import { SyncButton } from "./_components/SyncButton";

export const dynamic = "force-dynamic";
// O "Sincronizar Meta agora" (server action desta página) puxa 12 meses em blocos.
export const maxDuration = 120;
export const metadata = { title: "Dashboard" };

type PlatformFilter = "todas" | AdPlatform;

function isPlatformFilter(v: unknown): v is PlatformFilter {
  return v === "todas" || v === "meta" || v === "google";
}

interface HrefState {
  periodo: PeriodKey;
  plataforma: PlatformFilter;
  range: DateRange;
  agenda: string;
}

function hrefWith(st: HrefState, patch: Partial<HrefState> = {}): string {
  const next = { ...st, ...patch };
  const q = new URLSearchParams({ periodo: next.periodo, plataforma: next.plataforma });
  if (next.periodo === "personalizado") {
    q.set("de", next.range.since);
    q.set("ate", next.range.until);
  }
  q.set("agenda", next.agenda.slice(0, 7));
  return `/app/dashboard?${q.toString()}`;
}

/** "2026-12" → "2026-12-01"; qualquer outra coisa → null. */
function parseAgendaMonth(v: unknown): string | null {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? `${v}-01` : null;
}

/** ISO → { date, time } no fuso de Brasília; aceita também "YYYY-MM-DD". */
function splitSaoPaulo(raw: string): { date: string; time: string | null } | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { date: raw, time: null };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return { date: ymdInSaoPaulo(d), time };
}

function countByDay(rows: { at: string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (!r.at) continue;
    const day = ymdInSaoPaulo(new Date(r.at));
    out[day] = (out[day] ?? 0) + 1;
  }
  return out;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const custom = sp.periodo === "personalizado" ? parseCustomRange(sp.de, sp.ate) : null;
  const periodo: PeriodKey =
    sp.periodo === "personalizado" ? (custom ? "personalizado" : "30d") : isPeriodKey(sp.periodo) ? sp.periodo : "30d";
  const plataforma: PlatformFilter = isPlatformFilter(sp.plataforma) ? sp.plataforma : "todas";

  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) {
    return <div className="p-6 text-sm text-muted-foreground">Nenhuma organização ativa.</div>;
  }
  const canSync = ROLE_RANK[org.role] >= ROLE_RANK.manager;
  const config = getAdsConfigStatus();
  const isConfiguredOrg = config.organizationId === org.orgId;

  const range: DateRange =
    periodo === "personalizado" && custom ? custom : resolvePeriod(periodo === "personalizado" ? "30d" : periodo);
  const { fromIso, toIso } = rangeToIsoBounds(range);
  const today = ymdInSaoPaulo(new Date());
  const agendaMonth = parseAgendaMonth(sp.agenda) ?? `${range.until.slice(0, 7)}-01`;
  const agendaRange = monthRange(agendaMonth);
  const agendaBounds = rangeToIsoBounds(agendaRange);
  const nav: HrefState = { periodo, plataforma, range, agenda: agendaMonth };
  const supabase = await createClient();

  // RLS já isola o tenant; o filtro explícito por org segue a doutrina e cobre
  // usuário com mais de uma organização.
  const [adsRes, createdRes, wonRes, lastSyncRes, meetingsRes, monthCreatedRes, monthWonRes] = await Promise.all([
    supabase
      .from("ad_campaign_daily_metrics")
      .select(
        "platform,account_id,campaign_id,campaign_name,date,spend_cents,currency,impressions,clicks,leads,conversations",
      )
      .eq("organization_id", org.orgId)
      .gte("date", range.since)
      .lte("date", range.until)
      .range(0, 19_999),
    supabase
      .from("crm_leads")
      .select("tags,status,value_cents,created_at,closed_at")
      .eq("organization_id", org.orgId)
      .gte("created_at", fromIso)
      .lt("created_at", toIso)
      .range(0, 9_999),
    supabase
      .from("crm_leads")
      .select("tags,status,value_cents,created_at,closed_at")
      .eq("organization_id", org.orgId)
      .eq("status", "won")
      .gte("closed_at", fromIso)
      .lt("closed_at", toIso)
      .range(0, 9_999),
    // Último sync por plataforma (consulta separada: um limite global faria a
    // plataforma sincronizada por último esconder a outra como "sem dados").
    Promise.all(
      AD_PLATFORMS.map((platform) =>
        supabase
          .from("ad_campaign_daily_metrics")
          .select("platform,synced_at")
          .eq("organization_id", org.orgId)
          .eq("platform", platform)
          .order("synced_at", { ascending: false })
          .limit(1),
      ),
    ),
    // Agenda do mês: reuniões marcadas no lead (custom_fields.reuniao_em, ISO).
    supabase
      .from("crm_leads")
      .select("id,title,custom_fields")
      .eq("organization_id", org.orgId)
      .not("custom_fields->>reuniao_em", "is", null)
      .gte("custom_fields->>reuniao_em", agendaRange.since)
      .lt("custom_fields->>reuniao_em", `${shiftMonth(agendaMonth, 1)}`)
      .range(0, 999),
    supabase
      .from("crm_leads")
      .select("created_at")
      .eq("organization_id", org.orgId)
      .gte("created_at", agendaBounds.fromIso)
      .lt("created_at", agendaBounds.toIso)
      .range(0, 9_999),
    supabase
      .from("crm_leads")
      .select("closed_at")
      .eq("organization_id", org.orgId)
      .eq("status", "won")
      .gte("closed_at", agendaBounds.fromIso)
      .lt("closed_at", agendaBounds.toIso)
      .range(0, 9_999),
  ]);

  const meetings: AgendaMeeting[] = [];
  for (const l of (meetingsRes.data ?? []) as {
    id: string;
    title: string;
    custom_fields: Record<string, unknown> | null;
  }[]) {
    const raw = l.custom_fields?.reuniao_em;
    if (typeof raw !== "string") continue;
    const at = splitSaoPaulo(raw);
    if (!at || at.date < agendaRange.since || at.date > agendaRange.until) continue;
    meetings.push({ leadId: l.id, title: l.title, date: at.date, time: at.time });
  }
  const createdByDay = countByDay(
    ((monthCreatedRes.data ?? []) as { created_at: string | null }[]).map((r) => ({ at: r.created_at })),
  );
  const wonByDay = countByDay(
    ((monthWonRes.data ?? []) as { closed_at: string | null }[]).map((r) => ({ at: r.closed_at })),
  );

  const allRows = (adsRes.data ?? []) as AdMetricRow[];
  const rows = plataforma === "todas" ? allRows : allRows.filter((r) => r.platform === plataforma);
  const crm = crossCrm(
    (createdRes.data ?? []) as CrmLeadLite[],
    (wonRes.data ?? []) as CrmLeadLite[],
  );

  const totals = sumMetrics(rows);
  const d = derive(totals);
  const platforms = platformSummaries(allRows, crm).filter(
    (p) => plataforma === "todas" || p.platform === plataforma,
  );
  // Leads com a tag genérica "trafego" são pagos mas sem plataforma marcada:
  // entram no total pago só na visão "todas" (não dá para atribuir a Meta/Google).
  const untagged = plataforma === "todas";
  const paidCrmLeads =
    platforms.reduce((s, p) => s + p.crmLeads, 0) + (untagged ? crm.leadsBySource.trafego : 0);
  const paidContracts =
    platforms.reduce((s, p) => s + p.contracts, 0) + (untagged ? crm.contractsBySource.trafego : 0);
  const paidRevenue =
    platforms.reduce((s, p) => s + p.revenue_cents, 0) +
    (untagged ? crm.revenueCentsBySource.trafego : 0);
  const campaigns = byCampaign(rows);
  const series = dailySpend(rows, range);

  const lastSync: Partial<Record<AdPlatform, string>> = {};
  for (const r of lastSyncRes.flatMap((res) => res.data ?? []) as {
    platform: AdPlatform;
    synced_at: string;
  }[]) {
    lastSync[r.platform] ??= r.synced_at;
  }
  const hasAnyData = allRows.length > 0 || Object.keys(lastSync).length > 0;
  const ingestUrl = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/v1/integrations/google-ads/ingest`;
  const loadError = adsRes.error ?? createdRes.error ?? wonRes.error;

  // Contratos: total fechado no período (todas as origens), com a divisão por
  // origem como legenda. "Pagos" = Meta + Google + tráfego sem plataforma.
  const c = crm.contractsBySource;
  const contractLegend = [
    [paidContracts, paidContracts === 1 ? "pago" : "pagos"],
    [c.organico, c.organico === 1 ? "orgânico" : "orgânicos"],
    [c.indicacao, "indicação"],
    [c.outros, "sem origem"],
  ]
    .filter(([n]) => Number(n) > 0)
    .map(([n, label]) => `${fmtInt(Number(n))} ${label}`)
    .join(" · ");
  const roasPaid = totals.spend_cents > 0 ? paidRevenue / totals.spend_cents : null;

  const kpis: { label: string; value: string; hint?: string; accent?: boolean }[] = [
    { label: "Investimento", value: fmtMoneyCents(totals.spend_cents), accent: true },
    {
      label: "Faturamento",
      value: fmtMoneyCents(crm.totalRevenueCents),
      accent: true,
      hint: `${fmtMoneyCents(paidRevenue)} do tráfego · ROAS ${fmtRoas(roasPaid)}`,
    },
    {
      label: "Leads no CRM (pagos)",
      value: fmtInt(paidCrmLeads),
      hint: `CPL real ${fmtMoneyCents(paidCrmLeads > 0 ? totals.spend_cents / paidCrmLeads : null)} · ${fmtMoneyCents(paidContracts > 0 ? totals.spend_cents / paidContracts : null)}/contrato`,
      accent: true,
    },
    {
      label: "Contratos fechados",
      value: fmtInt(crm.totalContracts),
      accent: true,
      hint: contractLegend || "nenhum no período",
    },
    { label: "Impressões", value: fmtInt(totals.impressions) },
    { label: "Cliques", value: fmtInt(totals.clicks), hint: `CTR ${fmtPct(d.ctr)}` },
    { label: "CPC médio", value: fmtMoneyCents(d.cpc_cents) },
    {
      label: "Custo por resultado",
      value: fmtMoneyCents(d.cost_per_result_cents),
      hint: `${fmtCount(d.results)} resultados · ${fmtCount(totals.leads)} leads · ${fmtCount(totals.conversations)} conversas`,
    },
  ];

  return (
    <div className="flex flex-col gap-4 md:gap-6 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Tráfego pago (Meta e Google) cruzado com os leads do CRM · {fmtDateBr(range.since)} a{" "}
            {fmtDateBr(range.until)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canSync && isConfiguredOrg && config.meta.configured && <SyncButton />}
          {isConfiguredOrg && config.google.configured && <GoogleRefreshButton />}
          {canSync && <GoogleScriptsLink />}
        </div>
      </header>

      <nav className="flex flex-wrap items-center gap-2" aria-label="Filtros">
        <div className="flex flex-wrap gap-1 rounded-md border border-border bg-surface p-1">
          {PERIODS.map((p) => (
            <Link
              key={p.key}
              href={hrefWith(nav, { periodo: p.key })}
              aria-current={p.key === periodo ? "page" : undefined}
              className={cn(
                "rounded-sm px-3 py-1.5 text-xs font-medium transition-colors",
                p.key === periodo
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </Link>
          ))}
          <CustomRangePicker
            key={`${range.since}-${range.until}`}
            since={range.since}
            until={range.until}
            today={today}
            active={periodo === "personalizado"}
            plataforma={plataforma}
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-md border border-border bg-surface p-1">
          {(["todas", ...AD_PLATFORMS] as PlatformFilter[]).map((p) => (
            <Link
              key={p}
              href={hrefWith(nav, { plataforma: p })}
              aria-current={p === plataforma ? "page" : undefined}
              className={cn(
                "rounded-sm px-3 py-1.5 text-xs font-medium transition-colors",
                p === plataforma
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p === "todas" ? "Todas" : AD_PLATFORM_LABEL[p]}
            </Link>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted-foreground">
          {AD_PLATFORMS.map((p) => (
            <span key={p} className="ml-3">
              {AD_PLATFORM_LABEL[p]}:{" "}
              {lastSync[p]
                ? `atualizado ${new Date(lastSync[p]!).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`
                : "sem dados"}
            </span>
          ))}
        </span>
      </nav>

      {loadError && (
        <p className="border-error/40 rounded-md border bg-error-bg px-4 py-3 text-sm text-error-fg">
          Não foi possível carregar parte dos dados: {loadError.message}
        </p>
      )}

      {(!config.meta.configured || !config.google.configured || !hasAnyData) && (
        <SetupPanel
          metaConfigured={config.meta.configured && isConfiguredOrg}
          googleConfigured={config.google.configured && isConfiguredOrg}
          orgConfigured={isConfiguredOrg}
          orgId={org.orgId}
          googleScript={buildGoogleAdsScript(ingestUrl)}
          googleHasData={!!lastSync.google}
        />
      )}

      {/* Faixa de indicadores no estilo do relatório Atayde: fio dourado com
          brilho no topo, números condensados em gradiente metálico e selos. */}
      <section className="glow-gold border-gold-line border-t" aria-label="Indicadores">
        <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="min-w-0 bg-bg px-3 pb-5 pt-4 sm:px-4 sm:pb-6 sm:pt-5">
              <p
                className={cn(
                  "font-display text-[1.7rem] font-bold tabular-nums leading-none sm:text-4xl xl:text-5xl",
                  k.accent ? "text-gold" : "text-text",
                )}
              >
                {k.value}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{k.label}</p>
              {k.hint &&
                (k.accent ? (
                  <span className="bg-gold mt-2 inline-block rounded-sm px-2 py-0.5 text-xs font-semibold">
                    {k.hint}
                  </span>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">{k.hint}</p>
                ))}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface p-4 shadow-xs" aria-label="Agenda">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDots aria-hidden />
            Agenda · reuniões, leads e contratos
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href={hrefWith(nav, { agenda: `${today.slice(0, 7)}-01` })}>Hoje</Link>
            </Button>
            <AgendaRefreshButton />
          </div>
        </div>
        {meetingsRes.error && (
          <p className="mb-2 text-xs text-error-fg">Agenda indisponível: {meetingsRes.error.message}</p>
        )}
        <AgendaCalendar
          month={agendaMonth}
          today={today}
          meetings={meetings}
          createdByDay={createdByDay}
          wonByDay={wonByDay}
          prevHref={hrefWith(nav, { agenda: shiftMonth(agendaMonth, -1) })}
          nextHref={hrefWith(nav, { agenda: shiftMonth(agendaMonth, 1) })}
          highlight={range}
        />
      </section>

      <section className="rounded-lg border border-border bg-surface p-4 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold">Investimento por dia</h2>
        <SpendChart
          data={series}
          showMeta={plataforma !== "google"}
          showGoogle={plataforma !== "meta"}
        />
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-xs lg:col-span-2">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Meta x Google</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Plataforma</th>
                <th className="px-4 py-2 text-right font-medium">Investimento</th>
                <th className="px-4 py-2 text-right font-medium">Cliques</th>
                <th className="px-4 py-2 text-right font-medium">Result. plataforma</th>
                <th className="px-4 py-2 text-right font-medium">Leads CRM</th>
                <th className="px-4 py-2 text-right font-medium">CPL real</th>
                <th className="px-4 py-2 text-right font-medium">Contratos</th>
                <th className="px-4 py-2 text-right font-medium">Custo/contrato</th>
                <th className="px-4 py-2 text-right font-medium">ROAS</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {platforms.map((p) => (
                <tr key={p.platform} className="border-t border-border">
                  <td className="px-4 py-2 font-medium">{AD_PLATFORM_LABEL[p.platform]}</td>
                  <td className="px-4 py-2 text-right">{fmtMoneyCents(p.spend_cents)}</td>
                  <td className="px-4 py-2 text-right">{fmtInt(p.clicks)}</td>
                  <td className="px-4 py-2 text-right">{fmtCount(p.results)}</td>
                  <td className="px-4 py-2 text-right">{fmtInt(p.crmLeads)}</td>
                  <td className="px-4 py-2 text-right">{fmtMoneyCents(p.real_cpl_cents)}</td>
                  <td className="px-4 py-2 text-right">{fmtInt(p.contracts)}</td>
                  <td className="px-4 py-2 text-right">
                    {fmtMoneyCents(p.cost_per_contract_cents)}
                  </td>
                  <td className="px-4 py-2 text-right">{fmtRoas(p.roas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-border bg-surface shadow-xs">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
            Leads do CRM por origem
          </h2>
          <ul className="divide-y divide-border text-sm">
            {(Object.keys(CRM_SOURCE_LABEL) as CrmSource[]).map((s) => {
              const n = crm.leadsBySource[s];
              const share = crm.totalLeads > 0 ? n / crm.totalLeads : 0;
              return (
                <li key={s} className="px-4 py-2.5">
                  <div className="flex items-center justify-between">
                    <span>{CRM_SOURCE_LABEL[s]}</span>
                    <span className="tabular-nums">
                      {fmtInt(n)}{" "}
                      <span className="text-xs text-muted-foreground">
                        · {fmtInt(crm.contractsBySource[s])} contratos
                      </span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-surface-elevated">
                    <div
                      className="h-1.5 rounded-full bg-accent"
                      style={{ width: `${Math.round(share * 100)}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
            Origem pela tag do lead (meta_ads, google_ads, trafego, organico, indicacao). "Tráfego" conta como pago no total, mas não entra no CPL de cada plataforma.
          </p>
        </div>
      </section>

      <section className="overflow-x-auto rounded-lg border border-border bg-surface shadow-xs">
        <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
          Campanhas ({campaigns.length})
        </h2>
        {campaigns.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Nenhuma campanha com dados neste período.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Campanha</th>
                <th className="px-4 py-2 font-medium">Plataforma</th>
                <th className="px-4 py-2 text-right font-medium">Investimento</th>
                <th className="px-4 py-2 text-right font-medium">Impressões</th>
                <th className="px-4 py-2 text-right font-medium">Cliques</th>
                <th className="px-4 py-2 text-right font-medium">CTR</th>
                <th className="px-4 py-2 text-right font-medium">CPC</th>
                <th className="px-4 py-2 text-right font-medium">Resultados</th>
                <th className="px-4 py-2 text-right font-medium">Custo/result.</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {campaigns.map((c) => (
                <tr key={`${c.platform}-${c.campaign_id}`} className="border-t border-border">
                  <td className="max-w-[22rem] truncate px-4 py-2" title={c.campaign_name}>
                    {c.campaign_name}
                  </td>
                  <td className="px-4 py-2 text-muted-foreground">
                    {AD_PLATFORM_LABEL[c.platform]}
                  </td>
                  <td className="px-4 py-2 text-right">{fmtMoneyCents(c.spend_cents)}</td>
                  <td className="px-4 py-2 text-right">{fmtInt(c.impressions)}</td>
                  <td className="px-4 py-2 text-right">{fmtInt(c.clicks)}</td>
                  <td className="px-4 py-2 text-right">{fmtPct(c.ctr)}</td>
                  <td className="px-4 py-2 text-right">{fmtMoneyCents(c.cpc_cents)}</td>
                  <td className="px-4 py-2 text-right">{fmtCount(c.results)}</td>
                  <td className="px-4 py-2 text-right">{fmtMoneyCents(c.cost_per_result_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
