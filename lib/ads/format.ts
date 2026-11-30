const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const int = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });

export const DASH = "—";

export function fmtMoneyCents(cents: number | null | undefined): string {
  return cents == null ? DASH : brl.format(cents / 100);
}

export function fmtInt(n: number | null | undefined): string {
  return n == null ? DASH : int.format(n);
}

/** Conversões do Google podem ser fracionadas (atribuição por dados). */
export function fmtCount(n: number | null | undefined): string {
  if (n == null) return DASH;
  return Number.isInteger(n) ? int.format(n) : dec1.format(n);
}

export function fmtPct(r: number | null | undefined): string {
  return r == null ? DASH : pct.format(r);
}

export function fmtRoas(r: number | null | undefined): string {
  return r == null ? DASH : `${dec1.format(r)}x`;
}

export function fmtDateBr(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}
