# Dashboard de tráfego (Meta Ads + Google Ads)

Primeiro ícone do CRM (`/app/dashboard`). Junta o gasto das duas plataformas com os leads do CRM
e calcula CPL real, custo por contrato e ROAS. Custo zero de integração.

## Fluxo

| Fonte | Como chega | Frequência |
|---|---|---|
| Meta Ads | `GET /api/v1/cron/ads-sync` chama a Marketing API (`/act_X/insights`, nível campanha, 1 linha/dia) | Cron diário 06h BRT (últimos 7 dias) + botão "Sincronizar Meta agora" (30 dias) |
| Google Ads | Google Ads Script na conta → `POST /api/v1/integrations/google-ads/ingest` | Agendamento do próprio script (diário ou de hora em hora, últimos 30 dias) |
| CRM | `crm_leads` criados no período, com a tag de origem (`meta_ads`, `google_ads`, `organico`, `indicacao`) e os ganhos (`status = won`) fechados no período | Ao abrir a página |

Tudo cai em `ad_campaign_daily_metrics` (migration 0087), com upsert idempotente por
`(organization_id, platform, campaign_id, date)`.

## Variáveis de ambiente (Vercel)

| Var | O quê |
|---|---|
| `ADS_ORGANIZATION_ID` | UUID da organização que recebe as métricas |
| `META_ADS_ACCESS_TOKEN` | Token de **System User** do Business Manager com `ads_read`, sem expiração |
| `META_AD_ACCOUNT_IDS` | Contas de anúncio separadas por vírgula (`act_123,act_456`) |
| `GOOGLE_ADS_INGEST_SECRET` | Segredo de 32+ caracteres, igual ao colado no script |
| `CRON_SECRET` | A Vercel envia como `Authorization: Bearer` nos crons |

Sem as vars, o dashboard mostra o passo a passo de conexão. O script do Google pode ser copiado
pela própria tela.

## Por que o Google entra por script

A Google Ads API oficial exige developer token aprovado (e "Basic access" para contas reais).
O Google Ads Script roda dentro da conta, é gratuito e não precisa de aprovação.
Se um dia o developer token sair, basta trocar o emissor: o endpoint de ingest e a tabela continuam.

## Métricas

- **Resultados (plataforma)**: leads da Meta (`lead`) + conversas iniciadas (`messaging_conversation_started_7d`) + conversões do Google.
- **CPL real**: gasto ÷ leads do CRM com a tag da plataforma.
- **Custo por contrato**: gasto ÷ negócios ganhos com a tag da plataforma, fechados no período.
- **ROAS**: soma de `value_cents` dos ganhos ÷ gasto.
