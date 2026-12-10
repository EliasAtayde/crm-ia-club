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

/** "personalizado" = intervalo livre escolhido no calendário (?de=&ate=). */
export type PeriodKey = (typeof PERIODS)[number]["key"] | "personalizado";

export function isPeriodKey(v: unknown): v is PeriodKey {
  return typeof v === "string" && (v === "personalizado" || PERIODS.some((p) => p.key === v));
}

/** Limite do intervalo personalizado (mesmo teto do sync). */
export const MAX_CUSTOM_DAYS = 400;

function isValidYmd(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * Valida o intervalo do calendário personalizado. Datas inválidas → null
 * (o dashboard cai nos 30 dias). Datas invertidas são trocadas, o futuro é
 * cortado em hoje e o intervalo é limitado a MAX_CUSTOM_DAYS.
 */
export function parseCustomRange(de: unknown, ate: unknown, now = new Date()): DateRange | null {
  if (!isValidYmd(de) || !isValidYmd(ate)) return null;
  const today = ymdInSaoPaulo(now);
  let since = de <= ate ? de : ate;
  let until = de <= ate ? ate : de;
  if (until > today) until = today;
  if (since > until) since = until;
  const minSince = addDays(until, -(MAX_CUSTOM_DAYS - 1));
  if (since < minSince) since = minSince;
  return { since, until };
}

/** Primeiro e último dia do mês de `ymd` (para a agenda mensal). */
export function monthRange(ymd: string): DateRange {
  const first = `${ymd.slice(0, 7)}-01`;
  const [y, m] = first.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { since: first, until: addDays(next, -1) };
}

/** Desloca um YYYY-MM-DD em meses (dia fixado em 01). */
export function shiftMonth(ymd: string, delta: number): string {
  const [y, m] = ymd.split("-").map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}-01`;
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

export function resolvePeriod(
  key: Exclude<PeriodKey, "personalizado">,
  now = new Date(),
): DateRange {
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
