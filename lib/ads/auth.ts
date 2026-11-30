import { createHash, timingSafeEqual } from "node:crypto";

/** Comparação em tempo constante (hash antes para igualar tamanhos). */
export function secretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export function bearerFrom(header: string | null): string {
  const h = header ?? "";
  return h.startsWith("Bearer ") ? h.slice("Bearer ".length).trim() : "";
}

/** Aceita qualquer um dos segredos de cron configurados (fail-closed). */
export function isAuthorizedCron(header: string | null, secrets: string[]): boolean {
  const provided = bearerFrom(header);
  return secrets.filter(Boolean).some((s) => secretMatches(provided, s));
}
