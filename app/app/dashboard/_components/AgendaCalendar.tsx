import Link from "next/link";

import { CaretLeft, CaretRight } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

export interface AgendaMeeting {
  leadId: string;
  title: string;
  /** YYYY-MM-DD em Brasília */
  date: string;
  /** HH:mm em Brasília, ou null se só a data foi informada */
  time: string | null;
}

interface Props {
  /** YYYY-MM-01 do mês exibido */
  month: string;
  today: string;
  meetings: AgendaMeeting[];
  createdByDay: Record<string, number>;
  wonByDay: Record<string, number>;
  prevHref: string;
  nextHref: string;
  /** Intervalo filtrado no dashboard, destacado no calendário. */
  highlight: { since: string; until: string };
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function monthLabel(month: string): string {
  const d = new Date(`${month}T12:00:00Z`);
  const s = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function daysOfMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`);
}

/**
 * Agenda mensal: reuniões/consultorias (campo `reuniao_em` do lead), leads
 * novos e contratos fechados por dia. Os dias do período filtrado ficam
 * destacados.
 */
export function AgendaCalendar({
  month,
  today,
  meetings,
  createdByDay,
  wonByDay,
  prevHref,
  nextHref,
  highlight,
}: Props) {
  const days = daysOfMonth(month);
  const lead = new Date(`${month}T12:00:00Z`).getUTCDay();
  const byDay = new Map<string, AgendaMeeting[]>();
  for (const m of meetings) {
    const list = byDay.get(m.date) ?? [];
    list.push(m);
    byDay.set(m.date, list);
  }
  for (const list of byDay.values()) list.sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link
          href={prevHref}
          className="rounded-sm p-1.5 text-muted-foreground hover:text-foreground"
          aria-label="Mês anterior"
        >
          <CaretLeft aria-hidden />
        </Link>
        <p className="text-sm font-semibold">{monthLabel(month)}</p>
        <Link
          href={nextHref}
          className="rounded-sm p-1.5 text-muted-foreground hover:text-foreground"
          aria-label="Próximo mês"
        >
          <CaretRight aria-hidden />
        </Link>
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-border bg-border text-xs">
        {WEEKDAYS.map((w) => (
          <div key={w} className="bg-surface-elevated px-1.5 py-1 text-center font-medium text-muted-foreground">
            {w}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`pad-${i}`} className="bg-bg" />
        ))}
        {days.map((day) => {
          const inRange = day >= highlight.since && day <= highlight.until;
          const list = byDay.get(day) ?? [];
          const created = createdByDay[day] ?? 0;
          const won = wonByDay[day] ?? 0;
          return (
            <div
              key={day}
              className={cn(
                "flex min-h-[5.5rem] min-w-0 flex-col gap-1 bg-bg p-1.5",
                inRange && "bg-surface",
                day === today && "ring-1 ring-inset ring-accent",
              )}
            >
              <span className={cn("tabular-nums", day === today ? "font-bold text-gold" : "text-muted-foreground")}>
                {Number(day.slice(8))}
              </span>
              {list.slice(0, 3).map((m) => (
                <Link
                  key={`${m.leadId}-${m.time}`}
                  href={`/app/leads/${m.leadId}`}
                  title={`${m.time ? `${m.time} · ` : ""}${m.title}`}
                  className="truncate rounded-sm bg-accent/15 px-1 py-0.5 text-[11px] text-foreground hover:bg-accent/25"
                >
                  {m.time ? <span className="font-semibold">{m.time} </span> : null}
                  {m.title}
                </Link>
              ))}
              {list.length > 3 && (
                <span className="text-[11px] text-muted-foreground">+{list.length - 3} reuniões</span>
              )}
              {(created > 0 || won > 0) && (
                <span className="mt-auto text-[11px] text-muted-foreground">
                  {created > 0 && `${created} lead${created > 1 ? "s" : ""}`}
                  {created > 0 && won > 0 && " · "}
                  {won > 0 && <span className="font-semibold text-gold">{won} contrato{won > 1 ? "s" : ""}</span>}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Reuniões vêm do campo &quot;reuniao_em&quot; do lead. Dias com fundo claro são o período filtrado.
      </p>
    </div>
  );
}
