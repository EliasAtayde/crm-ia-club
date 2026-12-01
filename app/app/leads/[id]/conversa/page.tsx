import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { isMobileUserAgent, resolveChatTarget } from "@/lib/leads/chat-target";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Atalho "Falar com o lead": resolve a conversa do lead e redireciona.
 * Só leitura — não cria conversa nem envia mensagem.
 */
export default async function FalarComLeadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const parsed = z.string().uuid().safeParse(id);
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);

  let title = "Lead";
  if (parsed.success && org) {
    const supabase = await createClient();
    const { data: lead } = await supabase
      .from("crm_leads")
      .select("title, contact_id, contacts(phone_number)")
      .eq("organization_id", org.orgId)
      .eq("id", parsed.data)
      .maybeSingle();

    if (lead) {
      title = lead.title;
      const contact = (Array.isArray(lead.contacts) ? lead.contacts[0] : lead.contacts) as
        | { phone_number: string | null }
        | null;

      let conversationId: string | null = null;
      if (lead.contact_id) {
        const { data: conv } = await supabase
          .from("conversations")
          .select("id")
          .eq("organization_id", org.orgId)
          .eq("contact_id", lead.contact_id)
          .eq("is_group", false)
          .order("last_message_at", { ascending: false, nullsFirst: false })
          .limit(1)
          .maybeSingle();
        conversationId = conv?.id ?? null;
      }

      const target = resolveChatTarget({
        conversationId,
        phone: contact?.phone_number ?? null,
        mobile: isMobileUserAgent((await headers()).get("user-agent")),
      });
      if (target.kind !== "none") redirect(target.href);
    }
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-sm rounded-lg border border-border bg-surface p-6 text-center">
        <h1 className="text-base font-semibold">Sem telefone para conversar</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {title} não tem um telefone de WhatsApp cadastrado nem conversa no Inbox. Adicione o
          telefone no contato para usar o botão &quot;Falar com o lead&quot;.
        </p>
        <Link href="/app/contacts" className="mt-4 inline-block text-sm text-accent underline">
          Ir para Contatos
        </Link>
      </div>
    </div>
  );
}
