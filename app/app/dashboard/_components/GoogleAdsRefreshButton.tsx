import { ArrowSquareOut } from "@/lib/ui/icons";

/** Só aceita link do próprio Google Ads; qualquer outra coisa cai na página padrão. */
export function googleScriptsUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" && u.hostname === "ads.google.com") return u.toString();
  } catch {
    // vazio ou inválido
  }
  return "https://ads.google.com/aw/bulk/scripts";
}

/**
 * "Atualizar Google Ads": o Google não permite disparar o script de fora, então
 * o botão abre a tela de scripts da conta numa aba nova — lá é só clicar em
 * Executar no script do CRM. Os dados chegam pelo endpoint de ingest.
 */
export function GoogleAdsRefreshButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title="Abre o script do CRM no Google Ads: clique em Executar e recarregue o dashboard"
      className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:bg-surface-elevated"
    >
      <ArrowSquareOut size={14} aria-hidden /> Atualizar Google Ads
    </a>
  );
}
