/**
 * Vercel project config (canonical TS form).
 *
 * Crons placeholder; lista final virá da Spec 08 (Operações & Workers).
 * Os 7 crons abaixo refletem os jobs derivados das specs herdadas:
 *  - recover-stuck-messages (WAHA)
 *  - sync-sessions (WAHA)
 *  - process-pending-webhooks (event_log)
 *  - dispatch-webhooks (deliveries / outbound webhooks)
 *  - lgpd-data-request-worker (D+7 SLA)
 *  - nuvemshop-sync-incremental
 *  - audit-log-archive (cold storage)
 *
 * Auth de cron: header `Authorization: Bearer ${INTERNAL_SECRET}` validado em cada handler.
 */

import type { VercelConfig } from "@vercel/config/v1";

const config: VercelConfig = {
  crons: [
    { path: "/api/v1/cron/lgpd-sla-watcher", schedule: "0 12 * * *" },
    // NOTA (deploy Vercel Hobby): schedule original era per-minute
    // (*/1 * * * *), mas o plano Hobby só permite 1 execução/dia por cron.
    // Ajustado para diário, em horários escalonados, até migrar pro plano
    // Pro (onde o schedule per-minute original pode ser restaurado).
    { path: "/api/v1/cron/agent-dispatcher", schedule: "5 0 * * *" },
    { path: "/api/v1/cron/routing-worker", schedule: "10 0 * * *" },
    { path: "/api/v1/cron/event-log-drain", schedule: "15 0 * * *" },
    // Dashboard de tráfego: puxa a Meta Ads dos últimos 7 dias (06h BRT).
    { path: "/api/v1/cron/ads-sync", schedule: "0 9 * * *" },
  ],
  functions: {
    // EPIC-13 S-13.08: ToolLoopAgent runtime can issue multiple tool calls per
    // step. 300s max keeps Fluid Compute within bounds; the runtime's own
    // step/token/cost guards usually finish much earlier.
    "app/api/internal/agents/run/route.ts": { maxDuration: 300 },
  },
};

export default config;
