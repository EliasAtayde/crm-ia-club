-- 0088 — métricas orgânicas do Instagram (conta por dia + posts)
--
-- DUAS TABELAS, DOIS GRÃOS:
--  * instagram_account_daily: uma linha por conta/dia (alcance, visualizações,
--    visitas ao perfil, cliques no link, interações, seguidores). Mesmo motivo
--    da 0087: o grão diário deixa o dashboard somar qualquer período sem voltar
--    à Meta — e a Meta guarda pouco histórico de conta, então o que não for
--    gravado todo dia se perde.
--  * instagram_media: uma linha por post/reel, com as métricas atuais dele
--    (regravadas a cada sync, porque post antigo continua acumulando alcance).
--
-- MULTI-CONTA desde o início (ig_user_id na chave): a plataforma vai gerenciar
-- vários perfis por organização.
--
-- `media_type` / `media_product_type` ficam SEM check: vocabulário da Meta é
-- aberto (já mudou de IGTV para REELS) e um CHECK quebraria o update.sh de
-- clone quando a Meta criar um tipo novo.

create table if not exists instagram_account_daily (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  ig_user_id text not null,
  username text not null default '',
  date date not null,
  followers_count bigint,
  reach bigint not null default 0,
  views bigint not null default 0,
  profile_views bigint not null default 0,
  website_clicks bigint not null default 0,
  accounts_engaged bigint not null default 0,
  total_interactions bigint not null default 0,
  synced_at timestamptz not null default now(),
  constraint instagram_account_daily_unique unique (organization_id, ig_user_id, date)
);

create index if not exists idx_instagram_account_daily_org_date
  on instagram_account_daily (organization_id, date desc);

create table if not exists instagram_media (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  ig_user_id text not null,
  media_id text not null,
  media_type text not null default '',
  media_product_type text not null default '',
  caption text not null default '',
  permalink text not null default '',
  thumbnail_url text,
  posted_at timestamptz not null,
  like_count bigint not null default 0,
  comments_count bigint not null default 0,
  reach bigint not null default 0,
  views bigint not null default 0,
  saved bigint not null default 0,
  shares bigint not null default 0,
  total_interactions bigint not null default 0,
  synced_at timestamptz not null default now(),
  constraint instagram_media_unique unique (organization_id, media_id)
);

create index if not exists idx_instagram_media_org_posted
  on instagram_media (organization_id, posted_at desc);

alter table instagram_account_daily enable row level security;
alter table instagram_media enable row level security;

drop policy if exists tenant_isolation_instagram_account_daily_all on instagram_account_daily;
create policy tenant_isolation_instagram_account_daily_all on instagram_account_daily
  for all
  using (organization_id in (select fn_user_org_ids()))
  with check (organization_id in (select fn_user_org_ids()));

drop policy if exists tenant_isolation_instagram_media_all on instagram_media;
create policy tenant_isolation_instagram_media_all on instagram_media
  for all
  using (organization_id in (select fn_user_org_ids()))
  with check (organization_id in (select fn_user_org_ids()));

revoke all on public.instagram_account_daily from anon;
revoke all on public.instagram_media from anon;
