/**
 * Para onde o botão "Falar com o lead" leva.
 *
 * Prioridade: a conversa do próprio CRM (Inbox) quando ela existe — é lá que o
 * histórico fica registrado. Sem conversa no CRM (WhatsApp ainda não conectado
 * ou contato que nunca escreveu), abre o chat do número direto no WhatsApp:
 * Web no computador, app no celular. Só ABRE a conversa — nada é enviado.
 */
export type ChatTarget =
  | { kind: "inbox"; href: string }
  | { kind: "whatsapp"; href: string }
  | { kind: "none" };

export function phoneDigits(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function isMobileUserAgent(ua: string | null | undefined): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua ?? "");
}

export function resolveChatTarget(input: {
  conversationId: string | null;
  phone: string | null;
  mobile: boolean;
}): ChatTarget {
  if (input.conversationId) {
    return { kind: "inbox", href: `/app/inbox?id=${encodeURIComponent(input.conversationId)}` };
  }
  const digits = phoneDigits(input.phone);
  if (!digits) return { kind: "none" };
  return {
    kind: "whatsapp",
    href: input.mobile
      ? `https://wa.me/${digits}`
      : `https://web.whatsapp.com/send?phone=${digits}`,
  };
}
