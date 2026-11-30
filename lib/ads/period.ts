/**
 * Períodos do filtro do dashboard, calculados no fuso de Brasília.
 */
/** YYYY-MM-DD no fuso de Brasília (as contas de anúncio usam o fuso local). */
export function ymdInSaoPaulo(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}


export const PERIODS = [
  { key: "7d", label: "7 dias" },
  { key: "30d", label: "30 dias" },
  { key: "mes", label: "Este mês" },
  { key: "mes_anterior", label: "Mês passado" },
  { key: "90d", label: "90 dias" },
  { key: "12m", label: "12 meses" },
] as const;

export type PeriodKey = (typeof PERIODS)[number]["key"];

export function isPeriodKey(v: unknown): v is PeriodKey {
  return typeof v === "string" && PERIODS.some((p) => p.key === v);
}

export interface DateRange {
  /** YYYY-MM-DD inclusivo */
  since: string;
  /** YYYY-MM-DD inclusivo */
  until: string;
}

function addDays(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function resolvePeriod(key: PeriodKey, now = new Date()): DateRange {
  const today = ymdInSaoPaulo(now);
  const [y, m] = today.split("-").map(Number) as [number, number];
  switch (key) {
    case "7d":
      return { since: addDays(today, -6), until: today };
    case "30d":
      return { since: addDays(today, -29), until: today };
    case "90d":
      return { since: addDays(today, -89), until: today };
    case "12m":
      return { since: addDays(today, -364), until: today };
    case "mes":
      return { since: `${today.slice(0, 7)}-01`, until: today };
    case "mes_anterior": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      const first = `${py}-${String(pm).padStart(2, "0")}-01`;
      const last = addDays(`${today.slice(0, 7)}-01`, -1);
      return { since: first, until: last };
    }
  }
}

/** Limites em ISO (UTC) para filtrar timestamptz por dia de Brasília (UTC-3). */
export function rangeToIsoBounds(r: DateRange): { fromIso: string; toIso: string } {
  return {
    fromIso: new Date(`${r.since}T00:00:00-03:00`).toISOString(),
    toIso: new Date(`${addDays(r.until, 1)}T00:00:00-03:00`).toISOString(),
  };
}

export function eachDay(r: DateRange): string[] {
  const out: string[] = [];
  for (let d = r.since; d <= r.until && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}
