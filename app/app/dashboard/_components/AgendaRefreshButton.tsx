"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ArrowsClockwise } from "@/lib/ui/icons";

import { refreshAgenda } from "../_actions";

export function AgendaRefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await refreshAgenda();
          router.refresh();
          toast.success("Agenda atualizada.");
        })
      }
    >
      <ArrowsClockwise className={pending ? "animate-spin" : undefined} aria-hidden />
      {pending ? "Atualizando…" : "Atualizar agenda"}
    </Button>
  );
}
