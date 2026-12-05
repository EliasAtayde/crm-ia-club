import { fmtInt, fmtPct } from "@/lib/ads/format";
import { engagementRate, mediaLabel, type IgMediaLite, type IgTotals } from "@/lib/instagram/aggregate";

import { InstagramSyncButton } from "./InstagramSyncButton";

interface Props {
  totals: IgTotals | null;
  media: IgMediaLite[];
  crmLeads: number;
  crmContracts: number;
  canSync: boolean;
  configured: boolean;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
}

/** Instagram orgânico: métricas da conta no período + posts recentes. */
export function InstagramSection({ totals, media, crmLeads, crmContracts, canSync, configured }: Props) {
  const hasData = !!totals && (totals.days > 0 || totals.followers != null) || media.length > 0;
  const top = [...media].sort((a, b) => b.reach - a.reach || b.like_count - a.like_count).slice(0, 12);

  const kpis = totals
    ? [
        {
          label: "Seguidores",
          value: totals.followers != null ? fmtInt(totals.followers) : "—",
          hint:
            totals.followersDelta != null
              ? `${totals.followersDelta >= 0 ? "+" : ""}${fmtInt(totals.followersDelta)} no período`
              : undefined,
        },
        { label: "Alcance", value: fmtInt(totals.reach) },
        { label: "Visualizações", value: fmtInt(totals.views) },
        { label: "Visitas ao perfil", value: fmtInt(totals.profile_views) },
        { label: "Cliques no link", value: fmtInt(totals.website_clicks) },
        { label: "Interações", value: fmtInt(totals.total_interactions) },
        { label: "Leads orgânicos no CRM", value: fmtInt(crmLeads), hint: `${fmtInt(crmContracts)} contratos` },
      ]
    : [];

  return (
    <section className="rounded-lg border border-border bg-surface shadow-xs" aria-label="Instagram orgânico">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">
            Instagram orgânico{totals?.username ? ` · @${totals.username}` : ""}
          </h2>
          <p className="text-xs text-muted-foreground">Métricas da conta no período e os posts recentes</p>
        </div>
        {canSync && configured && <InstagramSyncButton />}
      </header>

      {!hasData ? (
        <div className="px-4 py-6 text-sm text-muted-foreground">
          {configured
            ? "Ainda sem dados do Instagram. Clique em “Sincronizar Instagram”. Se der erro de permissão, o token precisa de instagram_basic, instagram_manage_insights, pages_read_engagement e pages_show_list, com a Página do Instagram atribuída ao usuário de sistema."
            : "Instagram não configurado. Defina INSTAGRAM_ACCESS_TOKEN (ou use o token da Meta com as permissões de Instagram) na Vercel."}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 xl:grid-cols-7">
            {kpis.map((k) => (
              <div key={k.label} className="min-w-0 bg-surface px-4 py-3">
                <p className="font-display text-2xl font-bold tabular-nums text-text">{k.value}</p>
                <p className="text-xs text-muted-foreground">{k.label}</p>
                {k.hint && <p className="mt-0.5 text-[11px] text-gold">{k.hint}</p>}
              </div>
            ))}
          </div>

          {top.length > 0 && (
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Post</th>
                    <th className="px-3 py-2 font-medium">Data</th>
                    <th className="px-3 py-2 text-right font-medium">Alcance</th>
                    <th className="px-3 py-2 text-right font-medium">Visualiz.</th>
                    <th className="px-3 py-2 text-right font-medium">Curtidas</th>
                    <th className="px-3 py-2 text-right font-medium">Coment.</th>
                    <th className="px-3 py-2 text-right font-medium">Salvos</th>
                    <th className="px-3 py-2 text-right font-medium">Compart.</th>
                    <th className="px-4 py-2 text-right font-medium">Engaj.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {top.map((m) => (
                    <tr key={m.media_id}>
                      <td className="px-4 py-2">
                        <a
                          href={m.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-w-[14rem] max-w-[22rem] items-center gap-3 hover:underline"
                        >
                          {m.thumbnail_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.thumbnail_url} alt="" className="h-10 w-10 shrink-0 rounded object-cover" loading="lazy" />
                          ) : (
                            <span className="h-10 w-10 shrink-0 rounded bg-surface-elevated" />
                          )}
                          <span className="min-w-0">
                            <span className="block text-[11px] font-medium text-gold">{mediaLabel(m)}</span>
                            <span className="line-clamp-1 text-xs text-text">{m.caption || "(sem legenda)"}</span>
                          </span>
                        </a>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">{fmtDate(m.posted_at)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtInt(m.reach)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtInt(m.views)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtInt(m.like_count)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtInt(m.comments_count)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtInt(m.saved)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtInt(m.shares)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtPct(engagementRate(m))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
