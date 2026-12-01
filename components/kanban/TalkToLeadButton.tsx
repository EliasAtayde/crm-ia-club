"use client";
import { ChatCircle } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

/**
 * "Falar com o lead": abre a conversa (Inbox do CRM ou WhatsApp) numa aba nova.
 * A rota /app/leads/[id]/conversa decide o destino no servidor.
 */
export function TalkToLeadButton({
  leadId,
  variant = "icon",
  className,
}: {
  leadId: string;
  variant?: "icon" | "full";
  className?: string;
}) {
  const href = `/app/leads/${leadId}/conversa`;
  if (variant === "full") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90",
          className,
        )}
      >
        <ChatCircle size={16} weight="bold" /> Falar com o lead
      </a>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      aria-label="Falar com o lead"
      title="Falar com o lead"
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-accent transition-colors hover:bg-surface-elevated",
        className,
      )}
    >
      <ChatCircle size={16} weight="bold" />
    </a>
  );
}
