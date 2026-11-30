-- 0087 — métricas diárias de campanhas de anúncios (Meta Ads / Google Ads)
--
-- POR QUE UMA LINHA POR CAMPANHA/DIA: é o menor grão que as duas plataformas
-- entregam de graça (Meta Marketing API com time_increment=1; Google Ads Script
-- com segments.date) e o único que deixa o dashboard somar QUALQUER período sem
-- voltar à plataforma. Agregado mensal perderia o filtro "últimos 7 dias".
--
-- UPSERT IDEMPOTENTE: as plataformas reprocessam os últimos dias (atribuição
-- atrasada), então o sync regrava a janela recente. A chave única
-- (organization_id, platform, campaign_id, date) faz a segunda gravação
-- SUBSTITUIR a primeira em vez de duplicar o gasto.
--
-- DINHEIRO EM _cents + currency (doutrina da API). `leads` é o que a PLATAFORMA
-- atribui (formulário/pixel/conversão); o "CPL real" do dashboard cruza o gasto
-- com os leads do CRM pela tag de origem — os dois números ficam lado a lado de
-- propósito, porque a diferença entre eles é o dado que vira decisão.
--
-- `conversations` existe porque campanha de clique-para-WhatsApp não gera "lead"
-- na Meta: gera conversa iniciada. Sem a coluna, toda campanha de WhatsApp
-- apareceria com CPL infinito.

create table if not exists ad_campaign_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  platform text not null,
  account_id text not null,
  campaign_id text not null,
  campaign_name text not null default '',
  date date not null,
  spend_cents bigint not null default 0,
  currency text not null default 'BRL',
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  leads numeric not null default 0,
  conversations numeric not null default 0,
  synced_at timestamptz not null default now(),
  constraint ad_campaign_daily_metrics_platform_check
    check (platform in ('meta', 'google')),
  constraint ad_campaign_daily_metrics_nonnegative_check
    check (spend_cents >= 0 and impressions >= 0 and clicks >= 0
           and leads >= 0 and conversations >= 0),
  constraint ad_campaign_daily_metrics_unique
    unique (organization_id, platform, campaign_id, date)
);

create index if not exists idx_ad_campaign_daily_metrics_org_date
  on ad_campaign_daily_metrics (organization_id, date desc);

alter table ad_campaign_daily_metrics enable row level security;

drop policy if exists tenant_isolation_ad_campaign_daily_metrics_all on ad_campaign_daily_metrics;
create policy tenant_isolation_ad_campaign_daily_metrics_all on ad_campaign_daily_metrics
  for all
  using (organization_id in (select fn_user_org_ids()))
  with check (organization_id in (select fn_user_org_ids()));

-- Mesmo contrato da 0085/0086: tabela nunca é lida sem sessão.
revoke all on public.ad_campaign_daily_metrics from anon;
