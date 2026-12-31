import { existsSync, readFileSync } from "node:fs";

function readConfig() {
  if (existsSync(".secrets.worker.json")) {
    return JSON.parse(readFileSync(".secrets.worker.json", "utf8"));
  }
  const result = {};
  for (const path of [".dev.vars", ".env"]) {
    if (!existsSync(path)) continue;
    for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const separator = line.indexOf("=");
      const key = line.slice(0, separator).trim();
      let value = line.slice(separator + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      result[key] = value;
    }
  }
  return result;
}

const config = { ...readConfig(), ...process.env };
const workerUrl = (process.argv[2] || config.WORKER_URL || "").replace(/\/$/, "");
if (!/^https:\/\//.test(workerUrl)) {
  console.error("Usage: npm run webhook -- https://your-worker.workers.dev");
  process.exit(1);
}
if (!config.BOT_TOKEN || !config.WEBHOOK_SECRET) {
  console.error("BOT_TOKEN or WEBHOOK_SECRET is missing. Run npm run prepare:secrets first.");
  process.exit(1);
}

const api = async (method, payload) => {
  const response = await fetch(`https://api.telegram.org/bot${config.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json();
  if (!response.ok || !body.ok) throw new Error(`${method}: ${body.description || response.statusText}`);
  return body.result;
};

await api("setWebhook", {
  url: `${workerUrl}/telegram/webhook`,
  secret_token: config.WEBHOOK_SECRET,
  allowed_updates: ["message", "callback_query"],
  max_connections: 1,
  drop_pending_updates: process.argv.includes("--drop-pending"),
});
await api("setMyCommands", {
  commands: [
    { command: "start", description: "شروع / وضعیت ثبت‌نام" },
    { command: "myreferral", description: "🎁 مشاهده کد معرف من" },
    { command: "referral", description: "🎁 وارد کردن کد معرف یک دوست" },
  ],
});
const info = await api("getWebhookInfo", {});
console.log(`Webhook active: ${info.url}`);
console.log(`Pending updates: ${info.pending_update_count}`);
