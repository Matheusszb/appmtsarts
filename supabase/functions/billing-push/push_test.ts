import * as webpush from "npm:web-push@4.0.0";
import { createECDH, randomBytes } from "node:crypto";
import { validateSubscription } from "./validation.ts";
Deno.test(
  "constrói uma requisição Web Push criptografada com VAPID real, sem envio externo",
  () => {
    const device = createECDH("prime256v1");
    device.generateKeys();
    const subscription = validateSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/TEST-ONLY",
      keys: {
        p256dh: device.getPublicKey().toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    });
    const vapid = webpush.generateVAPIDKeys();
    webpush.setVapidDetails(
      "mailto:test@example.com",
      vapid.publicKey,
      vapid.privateKey,
    );
    const payload = JSON.stringify({
      title: "Teste local",
      url: "/notificacoes",
    });
    const request = webpush.generateRequestDetails(subscription, payload, {
      TTL: 3600,
    });
    if (
      request.headers["Content-Encoding"] !== "aes128gcm" ||
      !request.headers.Authorization ||
      !request.body ||
      request.body.toString() === payload
    )
      throw new Error("Payload não criptografado");
  },
);
