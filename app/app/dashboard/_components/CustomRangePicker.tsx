"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarBlank } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

interface Props {
  /** Intervalo atualmente aplicado (YYYY-MM-DD). */
  since: string;
  until: string;
  /** Hoje em Brasília, teto do seletor. */
  today: string;
  active: boolean;
  plataforma: string;
}

function fmt(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Calendário personalizado: escolhe data inicial e final e recalcula o
 * dashboard (?periodo=personalizado&de=&ate=). A validação final é no servidor.
 */
export function CustomRangePicker({ since, until, today, active, plataforma }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [de, setDe] = useState(since);
  const [ate, setAte] = useState(until);
  const invalid = !de || !ate;

  function apply() {
    if (invalid) return;
    const [a, b] = de <= ate ? [de, ate] : [ate, de];
    router.push(
      `/app/dashboard?periodo=personalizado&de=${a}&ate=${b}&plataforma=${encodeURIComponent(plataforma)}`,
    );
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-current={active ? "page" : undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors",
            active
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <CalendarBlank aria-hidden />
          {active ? `${fmt(since)} – ${fmt(until)}` : "Personalizado"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <p className="text-sm font-semibold">Período personalizado</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="range-de">De</Label>
              <Input
                id="range-de"
                type="date"
                max={today}
                value={de}
                onChange={(e) => setDe(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="range-ate">Até</Label>
              <Input
                id="range-ate"
                type="date"
                max={today}
                value={ate}
                onChange={(e) => setAte(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Máximo de 400 dias por consulta.</p>
          <Button type="submit" size="sm" disabled={invalid}>
            Aplicar
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
