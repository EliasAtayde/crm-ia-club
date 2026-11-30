"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { DailyPoint } from "@/lib/ads/aggregate";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlShort = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

function tick(ymd: string): string {
  const [, m, d] = ymd.split("-");
  return `${d}/${m}`;
}

// Meta = dourado do tema; Google = azul de informação (contraste no preto).
const META_COLOR = "var(--color-accent)";
const GOOGLE_COLOR = "var(--color-info)";

export function SpendChart({
  data,
  showMeta,
  showGoogle,
}: {
  data: DailyPoint[];
  showMeta: boolean;
  showGoogle: boolean;
}) {
  const empty = data.every((p) => p.meta === 0 && p.google === 0);
  if (empty) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-muted-foreground">
        Sem investimento registrado no período.
      </div>
    );
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--color-border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={tick}
            tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
            axisLine={{ stroke: "var(--color-border)" }}
            tickLine={false}
            minTickGap={16}
          />
          <YAxis
            tickFormatter={(v: number) => brlShort.format(v)}
            tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={64}
          />
          <Tooltip
            cursor={{ fill: "var(--color-accent-soft)" }}
            contentStyle={{
              background: "var(--color-surface-elevated)",
              border: "1px solid var(--color-border-strong)",
              borderRadius: 8,
              color: "var(--color-text)",
              fontSize: 12,
            }}
            labelFormatter={(l) => tick(String(l))}
            formatter={(v) => brl.format(Number(v))}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--color-text-muted)" }} />
          {showMeta && (
            <Bar dataKey="meta" name="Meta Ads" stackId="s" fill={META_COLOR} radius={[0, 0, 0, 0]} />
          )}
          {showGoogle && (
            <Bar dataKey="google" name="Google Ads" stackId="s" fill={GOOGLE_COLOR} radius={[2, 2, 0, 0]} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
