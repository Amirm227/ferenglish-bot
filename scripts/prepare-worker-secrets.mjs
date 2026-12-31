import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const sourcePath = process.argv[2] || ".env";
if (!existsSync(sourcePath)) {
  console.error(`Cannot find ${sourcePath}. Pass the legacy env path as the first argument.`);
  process.exit(1);
}

const parsed = {};
for (const rawLine of readFileSync(sourcePath, "utf8").split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line.startsWith("#") || !line.includes("=")) continue;
  const separator = line.indexOf("=");
  const key = line.slice(0, separator).trim();
  let value = line.slice(separator + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  parsed[key] = value;
}

const allowed = [
  "BOT_TOKEN", "ADMIN_IDS", "PAYMENT_CHANNEL_ID", "ASSESSMENT_CHANNEL_ID",
  "FINAL_REGISTRATION_CHANNEL_ID", "FREE_SESSIONS_PER_REFERRAL", "VOICE_MOTIVATION",
  "VOICE_AGE_TEST",
  ...Array.from({ length: 6 }, (_, index) => `VOICE_OVER_16_${index + 1}`),
  ...Array.from({ length: 20 }, (_, index) => `VOICE_UNDER_16_${index + 1}`),
];

const secrets = Object.fromEntries(allowed.map((key) => [key, parsed[key] ?? ""]));
let existingWebhookSecret = "";
if (existsSync(".secrets.worker.json")) {
  try {
    existingWebhookSecret = JSON.parse(readFileSync(".secrets.worker.json", "utf8")).WEBHOOK_SECRET || "";
  } catch {
    // A malformed previous output is replaced with a fresh, valid secret.
  }
}
secrets.WEBHOOK_SECRET = parsed.WEBHOOK_SECRET || existingWebhookSecret || randomBytes(32).toString("base64url");

if (!secrets.BOT_TOKEN) {
  console.error("BOT_TOKEN is missing in the source env file.");
  process.exit(1);
}

writeFileSync(".secrets.worker.json", `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
const devVars = Object.entries(secrets)
  .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
  .join("\n");
writeFileSync(".dev.vars", `${devVars}\n`, { mode: 0o600 });

console.log("Created .secrets.worker.json and .dev.vars (both are ignored by Git).");
console.log("Do not commit or share either file.");
