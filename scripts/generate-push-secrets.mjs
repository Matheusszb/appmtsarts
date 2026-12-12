import { createECDH, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const subject = process.argv[2];
if (!subject || !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject))
  throw new Error(
    "Use: node scripts/generate-push-secrets.mjs mailto:seu-email@dominio.com",
  );
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
mkdirSync(".secrets", { recursive: true });
const path = resolve(".secrets/billing-push.env");
writeFileSync(
  path,
  `VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString("base64url")}\nVAPID_PRIVATE_KEY=${ecdh.getPrivateKey().toString("base64url")}\nVAPID_SUBJECT=${subject}\nMTS_CRON_SECRET=${randomBytes(32).toString("hex")}\n`,
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Secrets gerados em " + path + ". O arquivo está ignorado pelo Git.",
);
