// Private API responses, documents and sessions are never cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate")
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MTS Control · Sem conexão</title><body style="margin:0;background:#101113;color:#f4f4f5;font-family:system-ui;padding:48px 24px"><h1>Você está sem conexão.</h1><p>Conecte-se à internet para acessar suas cobranças.</p><p>Seus registros continuam protegidos no Supabase.</p><a href="/" style="color:#ff7479">Tentar novamente</a></body></html>',
            {
              headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
              },
            },
          ),
      ),
    );
});
function safePath(value) {
  try {
    const url = new URL(String(value || "/notificacoes"), self.location.origin);
    return url.origin === self.location.origin &&
      /^\/(cobrancas-mensais|cobrancas-avulsas|notificacoes)(\?|$)/.test(
        url.pathname + url.search,
      )
      ? url.pathname + url.search
      : "/notificacoes";
  } catch {
    return "/notificacoes";
  }
}
self.addEventListener("push", (event) => {
  let p = {};
  try {
    p = event.data?.json() || {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(
      String(p.title || "MTS Control").slice(0, 120),
      {
        body: String(
          p.body || "Abra o app para acompanhar seus vencimentos.",
        ).slice(0, 240),
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: String(p.tag || "mts-update").slice(0, 100),
        data: { url: safePath(p.url) },
      },
    ),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(
    safePath(event.notification.data?.url),
    self.location.origin,
  ).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        const current = clients.find(
          (c) => new URL(c.url).origin === self.location.origin,
        );
        if (current) {
          await current.navigate(url);
          return current.focus();
        }
        return self.clients.openWindow(url);
      }),
  );
});
