export type Subscription = {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
};
export function validateSubscription(value: unknown): Subscription {
  if (!value || typeof value !== "object")
    throw new Error("Assinatura inválida");
  const input = value as Subscription;
  const url = new URL(input.endpoint);
  const provider =
    /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|updates-autopush\.stage\.mozaws\.net|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
  if (
    url.protocol !== "https:" ||
    (url.port && url.port !== "443") ||
    url.username ||
    url.password ||
    !provider.test(url.hostname) ||
    input.endpoint.length > 2047
  )
    throw new Error("Provedor Push inválido");
  if (
    !input.keys ||
    !/^[A-Za-z0-9_-]{87}$/.test(input.keys.p256dh) ||
    !/^[A-Za-z0-9_-]{22}$/.test(input.keys.auth)
  )
    throw new Error("Chaves Push inválidas");
  return {
    endpoint: url.href,
    expirationTime: null,
    keys: { p256dh: input.keys.p256dh, auth: input.keys.auth },
  };
}
export function safePushUrl(value: unknown) {
  const path = String(value || "");
  return /^\/(cobrancas-mensais|cobrancas-avulsas)\?cobranca=[a-f0-9-]{36}$/.test(
    path,
  )
    ? path
    : "/notificacoes";
}
export function equalSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let different = 0;
  for (let i = 0; i < a.length; i++)
    different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}
