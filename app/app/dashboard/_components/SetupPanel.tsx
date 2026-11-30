"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/lib/clipboard";
import { CheckCircle, Copy, Info } from "@/lib/ui/icons";

function Step({ done, title, children }: { done: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="mb-2 flex items-center gap-2">
        {done ? (
          <CheckCircle size={18} weight="fill" className="text-success" aria-hidden />
        ) : (
          <Info size={18} className="text-accent" aria-hidden />
        )}
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="ml-auto text-xs text-muted-foreground">{done ? "Conectado" : "Pendente"}</span>
      </div>
      <div className="space-y-2 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-surface-elevated px-1.5 py-0.5 text-xs text-text">{children}</code>;
}

export function SetupPanel({
  metaConfigured,
  googleConfigured,
  orgConfigured,
  orgId,
  googleScript,
  googleHasData,
}: {
  metaConfigured: boolean;
  googleConfigured: boolean;
  orgConfigured: boolean;
  orgId: string;
  googleScript: string;
  googleHasData: boolean;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    if (await copyToClipboard(text)) {
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    }
  };

  return (
    <section className="rounded-lg border border-accent/30 bg-accent-soft/40 p-4" aria-label="Conectar fontes">
      <h2 className="text-sm font-semibold">Conectar as fontes de tráfego (sem custo)</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        As chaves ficam só nas variáveis de ambiente da Vercel. Depois de salvar, faça um novo deploy.
      </p>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <Step done={orgConfigured && metaConfigured} title="Meta Ads — Marketing API">
          <p>
            No Business Manager: Configurações → Usuários do sistema → crie um usuário (Admin), atribua
            as contas de anúncio e gere um token com a permissão <Code>ads_read</Code>, sem expiração.
          </p>
          <p>Na Vercel, adicione:</p>
          <ul className="list-inside list-disc space-y-1">
            <li>
              <Code>META_ADS_ACCESS_TOKEN</Code> = o token gerado
            </li>
            <li>
              <Code>META_AD_ACCOUNT_IDS</Code> = <Code>act_123,act_456</Code>
            </li>
            <li>
              <Code>ADS_ORGANIZATION_ID</Code> = <Code>{orgId}</Code>{" "}
              <button
                type="button"
                className="text-accent underline underline-offset-2"
                onClick={() => copy("org", orgId)}
              >
                {copied === "org" ? "copiado" : "copiar"}
              </button>
            </li>
            <li>
              <Code>CRON_SECRET</Code> = um texto aleatório (o cron diário usa)
            </li>
          </ul>
        </Step>

        <Step done={orgConfigured && googleConfigured && googleHasData} title="Google Ads — Script gratuito">
          <p>
            Sem developer token: um script roda dentro da sua conta Google Ads e envia os números para cá.
          </p>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              Na Vercel, crie <Code>GOOGLE_ADS_INGEST_SECRET</Code> com 32+ caracteres aleatórios (e o{" "}
              <Code>ADS_ORGANIZATION_ID</Code> acima).
            </li>
            <li>Google Ads → Ferramentas → Ações em massa → Scripts → botão +.</li>
            <li>Cole o script, troque o texto do SECRET pelo mesmo valor, autorize e rode.</li>
            <li>Programe a execução para &quot;Diariamente&quot;.</li>
          </ol>
          <Button variant="outline" size="sm" onClick={() => copy("script", googleScript)}>
            <Copy aria-hidden />
            {copied === "script" ? "Script copiado" : "Copiar script do Google Ads"}
          </Button>
        </Step>
      </div>
    </section>
  );
}
