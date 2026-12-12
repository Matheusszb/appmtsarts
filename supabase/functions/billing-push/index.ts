import * as webpush from "npm:web-push@4.0.0";
import { admin, json, preflight, requireMember } from "../_shared/http.ts";
import {
  validateSubscription,
  safePushUrl,
  equalSecret,
} from "./validation.ts";
function configure() {
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY"),
    privateKey = Deno.env.get("VAPID_PRIVATE_KEY"),
    subject = Deno.env.get("VAPID_SUBJECT");
  if (!publicKey || !privateKey || !subject)
    throw new Error(
      "Configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT nos secrets.",
    );
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return publicKey;
}
async function send(subscription: unknown, payload: Record<string, string>) {
  return webpush.sendNotification(
    validateSubscription(subscription),
    JSON.stringify(payload),
    { TTL: 3600, urgency: "normal", timeout: 8000 },
  );
}
Deno.serve(async (req: Request) => {
  const blocked = preflight(req);
  if (blocked) return blocked;
  try {
    if (Number(req.headers.get("content-length") || 0) > 16000)
      return json({ error: "Requisição muito grande" }, 413);
    const raw = await req.text();
    if (raw.length > 16000)
      return json({ error: "Requisição muito grande" }, 413);
    const body = JSON.parse(raw);
    if (body.action === "dispatch") {
      if (
        !equalSecret(
          req.headers.get("x-mts-cron-secret") || "",
          Deno.env.get("MTS_CRON_SECRET") || "",
        )
      )
        return json({ error: "Acesso negado" }, 403);
      configure();
      const service = admin(),
        claimed = await service.rpc("claim_billing_push", { p_limit: 25 });
      if (claimed.error) throw claimed.error;
      let accepted = 0,
        failed = 0;
      await Promise.all(
        (claimed.data || []).map(
          async (delivery: {
            delivery_id: string;
            organization_id: string;
            notification_id: string;
            subscription_id: string;
            subscription: unknown;
            title: string;
            body: string;
            url: string;
          }) => {
            try {
              // Recheck immediately before sending: paying or pausing invalidates a queued reminder.
              const notification = await service
                .from("notifications")
                .select("source_id,deleted_at")
                .eq("id", delivery.notification_id)
                .eq("organization_id", delivery.organization_id)
                .single();
              if (notification.error) throw notification.error;
              const account = await service
                .from("accounts_receivable")
                .select("amount_cents,paid_cents,status,deleted_at,source_id")
                .eq("id", notification.data.source_id)
                .eq("organization_id", delivery.organization_id)
                .single();
              if (account.error) throw account.error;
              const a = account.data;
              let cancelled =
                notification.data.deleted_at ||
                a.deleted_at ||
                a.status === "Cancelado" ||
                a.paid_cents >= a.amount_cents;
              if (a.source_id) {
                const subscription = await service
                  .from("subscriptions")
                  .select("status,deleted_at")
                  .eq("id", a.source_id)
                  .eq("organization_id", delivery.organization_id)
                  .maybeSingle();
                if (subscription.error) throw subscription.error;
                if (
                  subscription.data &&
                  (subscription.data.deleted_at ||
                    !["Ativa", "Atrasada"].includes(subscription.data.status))
                )
                  cancelled = true;
              }
              const settings = await service
                .from("billing_notification_settings")
                .select("enabled,push_enabled")
                .eq("organization_id", delivery.organization_id)
                .single();
              if (settings.error) throw settings.error;
              if (
                cancelled ||
                !settings.data.enabled ||
                !settings.data.push_enabled
              ) {
                await service
                  .from("notification_deliveries")
                  .update({
                    status: "cancelled",
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", delivery.delivery_id);
                return;
              }
              await send(delivery.subscription, {
                title: delivery.title,
                body: delivery.body,
                url: safePushUrl(delivery.url),
                tag: "mts-" + delivery.notification_id,
              });
              const updated = await service
                .from("notification_deliveries")
                .update({
                  status: "sent",
                  updated_at: new Date().toISOString(),
                })
                .eq("id", delivery.delivery_id);
              if (updated.error) throw updated.error;
              accepted++;
            } catch (error) {
              failed++;
              const status = (error as { statusCode?: number }).statusCode;
              if (status === 404 || status === 410)
                await service
                  .from("web_push_subscriptions")
                  .update({ enabled: false })
                  .eq("id", delivery.subscription_id);
              await service
                .from("notification_deliveries")
                .update({
                  status:
                    status === 404 || status === 410 ? "cancelled" : "failed",
                  next_attempt_at: new Date(
                    Date.now() + 15 * 60_000,
                  ).toISOString(),
                  updated_at: new Date().toISOString(),
                })
                .eq("id", delivery.delivery_id);
            }
          },
        ),
      );
      return json({ accepted, failed });
    }
    const org = String(body.organization_id || "");
    const { user, db: caller } = await requireMember(req, org, [
      "admin",
      "finance",
    ]);
    const access = await caller.rpc("can_manage_billing", { p_org: org });
    if (access.error || !access.data)
      return json({ error: "Acesso negado" }, 403);
    const publicKey = body.action === "unsubscribe" ? null : configure(),
      service = admin();
    if (body.action === "config") return json({ publicKey });
    if (body.action === "subscribe") {
      const subscription = validateSubscription(body.subscription);
      const { error } = await service.from("web_push_subscriptions").upsert(
        {
          organization_id: org,
          user_id: user.id,
          endpoint: subscription.endpoint,
          subscription,
          enabled: true,
        },
        { onConflict: "user_id,endpoint" },
      );
      if (error) throw error;
      return json({ registered: true });
    }
    if (body.action === "unsubscribe") {
      const { error } = await service
        .from("web_push_subscriptions")
        .update({ enabled: false })
        .eq("organization_id", org)
        .eq("user_id", user.id)
        .eq("endpoint", String(body.endpoint));
      if (error) throw error;
      return json({ disabled: true });
    }
    if (body.action === "test") {
      const { data, error } = await service
        .from("web_push_subscriptions")
        .select("subscription")
        .eq("organization_id", org)
        .eq("user_id", user.id)
        .eq("endpoint", String(body.endpoint))
        .eq("enabled", true)
        .single();
      if (error || !data)
        throw new Error("Ative este aparelho antes de testar.");
      // Bound authenticated test traffic, even if the UI is bypassed.
      const { data: allowed, error: rate } = await service.rpc(
        "consume_billing_push_quota",
        { p_org: org, p_user: user.id },
      );
      if (rate) throw rate;
      if (!allowed) throw new Error("Limite de 5 testes por hora atingido.");
      await send(data.subscription, {
        title: "MTS Control · teste",
        body: "As notificações estão prontas neste aparelho.",
        url: "/notificacoes",
        tag: "mts-test",
      });
      return json({ accepted: true });
    }
    return json({ error: "Ação inválida" }, 400);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível processar Web Push";
    return json(
      { error: message },
      message === "Não autenticado"
        ? 401
        : message === "Acesso negado"
          ? 403
          : 400,
    );
  }
});
