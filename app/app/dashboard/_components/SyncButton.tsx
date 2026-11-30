"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ArrowsClockwise } from "@/lib/ui/icons";

import { syncAdsNow } from "../_actions";

export function SyncButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await syncAdsNow();
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          toast.success(`Meta Ads atualizada: ${r.rows} linhas (últimos 12 meses).`);
          for (const w of r.warnings) toast.warning(w);
        })
      }
    >
      <ArrowsClockwise className={pending ? "animate-spin" : undefined} aria-hidden />
      {pending ? "Sincronizando…" : "Sincronizar Meta agora"}
    </Button>
  );
}
