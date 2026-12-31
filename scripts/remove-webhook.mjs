import { existsSync, readFileSync } from "node:fs";

function readSecrets() {
  if (existsSync(".secrets.worker.json")) {
    return JSON.parse(readFileSync(".secrets.worker.json", "utf8"));
  }
  const values = {};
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
      values[key] = value;
    }
  }
  return values;
}

const config = { ...readSecrets(), ...process.env };
if (!config.BOT_TOKEN) {
  console.error("BOT_TOKEN is missing. Run npm run prepare:secrets first.");
  process.exit(1);
}

const response = await fetch(`https://api.telegram.org/bot${config.BOT_TOKEN}/deleteWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ drop_pending_updates: process.argv.includes("--drop-pending") }),
});
const body = await response.json();
if (!response.ok || !body.ok) throw new Error(body.description || response.statusText);
console.log("Telegram webhook removed. The bot will receive no updates until polling or a webhook is enabled.");
