"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ArrowsClockwise, ArrowSquareOut } from "@/lib/ui/icons";

import { refreshGoogleAds } from "../_actions";

// /aw/bulk/scripts dá 404 depois de escolher a conta; /management abre a lista.
const SCRIPTS_URL = "https://ads.google.com/aw/bulk/scripts/management";

/**
 * Atualiza o tráfego do Google no dashboard. Os dados chegam pelo Google Ads
 * Script; se o último envio estiver velho, o aviso traz o atalho para rodar o
 * script direto na conta.
 */
export function GoogleRefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await refreshGoogleAds();
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          router.refresh();
          const when = r.lastSyncIso
            ? new Date(r.lastSyncIso).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
                dateStyle: "short",
                timeStyle: "short",
              })
            : null;
          if (r.stale) {
            toast.warning(
              when
                ? `Google Ads: último envio em ${when}. Rode o script na conta para trazer os dados de hoje.`
                : "Google Ads ainda não enviou dados. Rode o script na conta.",
              { action: { label: "Abrir scripts", onClick: () => window.open(SCRIPTS_URL, "_blank", "noopener") } },
            );
          } else {
            toast.success(`Google Ads atualizado (último envio ${when}).`);
          }
        })
      }
    >
      <ArrowsClockwise className={pending ? "animate-spin" : undefined} aria-hidden />
      {pending ? "Atualizando…" : "Atualizar Google"}
    </Button>
  );
}

/** Atalho para a página de scripts do Google Ads (rodar o envio na hora). */
export function GoogleScriptsLink() {
  return (
    <Button asChild variant="ghost" size="sm">
      <a href={SCRIPTS_URL} target="_blank" rel="noopener noreferrer">
        <ArrowSquareOut aria-hidden />
        Scripts do Google Ads
      </a>
    </Button>
  );
}
