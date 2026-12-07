/**
 * Sync do Instagram orgânico: descobre as contas pelo token, grava as métricas
 * diárias da conta e os posts recentes. Chamado pelo cron diário (junto com o
 * sync de anúncios) e pelo botão do dashboard.
 */
import { z } from "zod";

import { ymdInSaoPaulo } from "@/lib/ads/period";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  discoverIgAccounts,
  fetchAccountDay,
  fetchRecentMedia,
  InstagramApiError,
  type IgAccount,
} from "./graph";

const uuid = z.string().uuid();
/** A Meta guarda pouco histórico de conta; 30 dias por sync cobre buracos de cron. */
export const MAX_IG_DAYS = 30;

export function instagramToken(): string {
  return env.INSTAGRAM_ACCESS_TOKEN || env.META_ADS_ACCESS_TOKEN;
}

export function parseIgIds(csv: string): string[] {
  return csv.split(/[,\s]+/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
}

export function getInstagramConfigStatus(): { organizationId: string | null; configured: boolean } {
  const org = uuid.safeParse(env.ADS_ORGANIZATION_ID);
  return { organizationId: org.success ? org.data : null, configured: !!instagramToken() };
}

export interface InstagramSyncResult {
  ok: boolean;
  accounts: { id: string; username: string }[];
  days: number;
  media: number;
  errors: { scope: string; message: string }[];
  skipped?: "not_configured";
}

function lastDays(days: number, now = new Date()): string[] {
  const out: string[] = [];
  // Dia de hoje ainda está incompleto: começa por ontem.
  for (let i = 1; i <= days; i++) out.push(ymdInSaoPaulo(new Date(now.getTime() - i * 86_400_000)));
  return out;
}

export async function syncInstagram(days = 3): Promise<InstagramSyncResult> {
  const status = getInstagramConfigStatus();
  const safeDays = Math.min(Math.max(Math.trunc(days) || 1, 1), MAX_IG_DAYS);
  const empty = { accounts: [], days: 0, media: 0 };
  if (!status.organizationId || !status.configured) {
    return { ok: false, ...empty, errors: [], skipped: "not_configured" };
  }
  const token = instagramToken();
  const errors: InstagramSyncResult["errors"] = [];

  let accounts: IgAccount[] = [];
  try {
    accounts = await discoverIgAccounts(token, parseIgIds(env.INSTAGRAM_ACCOUNT_IDS));
  } catch (e) {
    const message = e instanceof InstagramApiError || e instanceof Error ? e.message : String(e);
    return { ok: false, ...empty, errors: [{ scope: "discover", message }] };
  }
  if (accounts.length === 0) {
    return {
      ok: false,
      ...empty,
      errors: [{ scope: "discover", message: "O token não enxerga nenhuma conta de Instagram profissional ligada a uma Página." }],
    };
  }

  const admin = createAdminClient();
  const orgId = status.organizationId;
  let dayRows = 0;
  let mediaRows = 0;

  for (const account of accounts) {
    const today = ymdInSaoPaulo(new Date());
    for (const ymd of lastDays(safeDays)) {
      try {
        const row = await fetchAccountDay(token, account, ymd, null);
        const { error } = await admin
          .from("instagram_account_daily")
          .upsert(
            { organization_id: orgId, ...row, followers_count: undefined, synced_at: new Date().toISOString() },
            { onConflict: "organization_id,ig_user_id,date" },
          );
        if (error) throw new Error(error.message);
        dayRows++;
      } catch (e) {
        errors.push({ scope: `${account.username || account.id} ${ymd}`, message: e instanceof Error ? e.message : String(e) });
      }
    }
    // Seguidores: a Meta só dá o número atual — grava como foto do dia.
    if (account.followers_count != null) {
      const { error } = await admin.from("instagram_account_daily").upsert(
        {
          organization_id: orgId,
          ig_user_id: account.id,
          username: account.username,
          date: today,
          followers_count: account.followers_count,
          synced_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,ig_user_id,date" },
      );
      if (error) errors.push({ scope: `${account.username} seguidores`, message: error.message });
    }
    try {
      const media = await fetchRecentMedia(token, account, 50);
      if (media.length > 0) {
        const now = new Date().toISOString();
        const { error } = await admin
          .from("instagram_media")
          .upsert(media.map((m) => ({ organization_id: orgId, ...m, synced_at: now })), {
            onConflict: "organization_id,media_id",
          });
        if (error) throw new Error(error.message);
        mediaRows += media.length;
      }
    } catch (e) {
      errors.push({ scope: `${account.username || account.id} posts`, message: e instanceof Error ? e.message : String(e) });
    }
  }

  return {
    ok: errors.length === 0,
    accounts: accounts.map((a) => ({ id: a.id, username: a.username })),
    days: dayRows,
    media: mediaRows,
    errors: errors.slice(0, 20),
  };
}
