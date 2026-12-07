"use server";
/**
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
import { getInstagramConfigStatus, MAX_IG_DAYS, syncInstagram } from "@/lib/instagram/sync";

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

export type IgSyncNowResult =
  | { ok: true; accounts: string[]; media: number; warnings: string[] }
  | { ok: false; message: string };

/** "Sincronizar Instagram": últimos 30 dias da conta + 50 posts recentes. */
export async function syncInstagramNow(): Promise<IgSyncNowResult> {
  const user = await requireAuth();
  const org = await resolveActiveOrg(user);
  if (!org || ROLE_RANK[org.role] < ROLE_RANK.manager) {
    return { ok: false, message: "Só gestores e admins podem sincronizar." };
  }
  const status = getInstagramConfigStatus();
  if (status.organizationId !== org.orgId) {
    return { ok: false, message: "As credenciais do Instagram não pertencem a esta organização." };
  }
  if (!status.configured) {
    return { ok: false, message: "Instagram ainda não está configurado." };
  }
  const result = await syncInstagram(MAX_IG_DAYS);
  void audit({
    action: "instagram.synced",
    actorUserId: user.id,
    organizationId: org.orgId,
    resourceType: "instagram_account_daily",
    metadata: { trigger: "manual", accounts: result.accounts, days: result.days, media: result.media, errors: result.errors },
  });
  revalidatePath("/app/dashboard");
  const warnings = result.errors.map((e) => `${e.scope}: ${e.message}`);
  if (result.days === 0 && result.media === 0) {
    return { ok: false, message: warnings[0] ?? "Nada foi sincronizado." };
  }
  return {
    ok: true,
    accounts: result.accounts.map((a) => (a.username ? `@${a.username}` : a.id)),
    media: result.media,
    warnings: warnings.slice(0, 3),
  };
}
