"use server";
/**
 * Ações do dashboard.
 *
 * "Sincronizar agora" do dashboard: dispara o mesmo sync da Meta que o cron.
 *
 * Gate: sessão válida (getUser), papel manager+, e a org ativa tem de ser a org
 * configurada em ADS_ORGANIZATION_ID — as credenciais da env pertencem a ela.
 */
import { revalidatePath } from "next/cache";

import { getAdsConfigStatus, syncMetaAds } from "@/lib/ads/sync";
import { audit } from "@/lib/audit";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

export type SyncNowResult =
  | { ok: true; rows: number; warnings: string[] }
  | { ok: false; message: string };

export async function syncAdsNow(): Promise<SyncNowResult> {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.manager) {
    return { ok: false, message: "Só gestores e admins podem sincronizar." };
  }
  const status = getAdsConfigStatus();
  if (status.organizationId !== org.orgId) {
    return { ok: false, message: "As credenciais de anúncios não pertencem a esta organização." };
  }
  if (!status.meta.configured) {
    return { ok: false, message: "Meta Ads ainda não está configurada." };
  }

  // Manual = histórico de 12 meses (idempotente: regravar não duplica).
  const result = await syncMetaAds(365);
  void audit({
    action: "ads.meta_synced",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "ad_campaign_daily_metrics",
    metadata: { trigger: "manual", rows: result.rows, errors: result.errors },
  });
  revalidatePath("/app/dashboard");

  if (result.rows === 0 && result.errors.length > 0) {
    return { ok: false, message: result.errors.map((e) => `${e.accountId}: ${e.message}`).join(" · ") };
  }
  return {
    ok: true,
    rows: result.rows,
    warnings: result.errors.map((e) => `${e.accountId}: ${e.message}`),
  };
}

export type RefreshGoogleResult =
  | { ok: true; lastSyncIso: string | null; stale: boolean }
  | { ok: false; message: string };

/**
 * "Atualizar Google Ads": o Google empurra os dados pelo Ads Script (sem
 * developer token não dá para puxar daqui). O botão recarrega o dashboard com
 * o que já chegou e avisa quando o último envio está velho (> 26 h), para o
 * gestor rodar o script na conta.
 */
export async function refreshGoogleAds(): Promise<RefreshGoogleResult> {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org) return { ok: false, message: "Nenhuma organização ativa." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ad_campaign_daily_metrics")
    .select("synced_at")
    .eq("organization_id", org.orgId)
    .eq("platform", "google")
    .order("synced_at", { ascending: false })
    .limit(1);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/app/dashboard");
  const lastSyncIso = (data?.[0]?.synced_at as string | undefined) ?? null;
  const stale = !lastSyncIso || Date.now() - new Date(lastSyncIso).getTime() > 26 * 3_600_000;
  return { ok: true, lastSyncIso, stale };
}

/** "Atualizar agenda": só revalida a página (reuniões vêm do CRM). */
export async function refreshAgenda(): Promise<{ ok: true }> {
  await requireAuth();
  revalidatePath("/app/dashboard");
  return { ok: true };
}
