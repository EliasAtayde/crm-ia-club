"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ArrowsClockwise } from "@/lib/ui/icons";

import { syncInstagramNow } from "../_actions";

export function InstagramSyncButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await syncInstagramNow();
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          toast.success(`Instagram atualizado (${r.accounts.join(", ")}): 30 dias e ${r.media} posts.`);
          for (const w of r.warnings) toast.warning(w);
        })
      }
    >
      <ArrowsClockwise className={pending ? "animate-spin" : undefined} aria-hidden />
      {pending ? "Sincronizando…" : "Sincronizar Instagram"}
    </Button>
  );
}
