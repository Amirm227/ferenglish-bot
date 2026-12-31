import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

const root = new URL("..", import.meta.url);
const wrangler = new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url);
const statePath = new URL("../.wrangler-test", import.meta.url);
const workerUrl = "http://127.0.0.1:8788";
const events = [];
let messageId = 100;
let failChannelVoice = false;

function readDevVars() {
  const values = {};
  const path = new URL("../.dev.vars", import.meta.url);
  if (!existsSync(path)) return values;
  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const separator = line.indexOf("=");
    const key = line.slice(0, separator).trim();
    const rawValue = line.slice(separator + 1).trim();
    try { values[key] = JSON.parse(rawValue); } catch { values[key] = rawValue; }
  }
  return values;
}

const activeConfig = readDevVars();
const webhookSecret = activeConfig.WEBHOOK_SECRET || "integration-test-secret";
const adminId = Number(String(activeConfig.ADMIN_IDS || "9001").split(",")[0]);
const paymentChannelId = Number(activeConfig.PAYMENT_CHANNEL_ID || -1001);
const assessmentChannelId = Number(activeConfig.ASSESSMENT_CHANNEL_ID || -1002);
const finalOver16Voice = String(activeConfig.VOICE_OVER_16_6 || "over-6").split(",")[0].trim();
const under16ClosingVoice = String(activeConfig.VOICE_UNDER_16_20 || "under-20").split(",")[0].trim();
const motivationVoice = String(activeConfig.VOICE_MOTIVATION || "motivation-voice").trim();

rmSync(statePath, { recursive: true, force: true });

function getD1Database() {
  const baseDir = new URL("../.wrangler-test/v3/d1/miniflare-D1DatabaseObject", import.meta.url);
  const files = readdirSync(baseDir);
  const target = files.find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  if (!target) throw new Error("Could not find D1 sqlite database in .wrangler-test");
  const dbPath = new URL(target, baseDir + "/").pathname.replace(/^\/([a-zA-Z]:)/, "$1");
  return new DatabaseSync(dbPath);
}

const mockTelegram = createServer(async (request, response) => {
  const method = request.url?.split("/").at(-1) ?? "unknown";
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const contentType = request.headers["content-type"] ?? "";
  let payload = {};
  if (contentType.includes("application/json")) payload = JSON.parse(raw.toString("utf8"));
  events.push({ method, payload, contentType, byteLength: raw.length });

  if (failChannelVoice && method === "sendVoice" && Number(payload.chat_id) === assessmentChannelId) {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: chat not found" }));
    return;
  }

  let result = true;
  if (method.startsWith("send")) {
    result = {
      message_id: messageId++,
      chat: { id: Number(payload.chat_id ?? 0), type: Number(payload.chat_id) < 0 ? "channel" : "private" },
      ...(method === "sendDocument" ? { document: { file_id: "cached-pdf-file-id" } } : {}),
    };
  }
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify({ ok: true, result }));
});

await new Promise((resolve) => mockTelegram.listen(8790, "127.0.0.1", resolve));

const migration = spawnSync(process.execPath, [
  wrangler.pathname.slice(1), "d1", "migrations", "apply", "ferenglish-bot-test-db",
  "--local", "--config", "wrangler.test.jsonc", "--persist-to", ".wrangler-test",
], { cwd: root, encoding: "utf8", shell: false });
if (migration.status !== 0) throw new Error(`D1 migration failed:\n${migration.stdout}\n${migration.stderr}`);

const worker = spawn(process.execPath, [
  wrangler.pathname.slice(1), "dev", "--config", "wrangler.test.jsonc",
  "--port", "8788", "--persist-to", ".wrangler-test", "--log-level", "error",
], { cwd: root, stdio: ["ignore", "pipe", "pipe"], shell: false });
let workerLog = "";
worker.stdout.on("data", (chunk) => { workerLog += chunk; });
worker.stderr.on("data", (chunk) => { workerLog += chunk; });

async function waitForWorker() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${workerUrl}/health`);
      if (response.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error(`Worker did not start:\n${workerLog}`);
}

let updateId = 10_000;
const user = (id, username) => ({ id, is_bot: false, first_name: "Test", username });
const privateMessage = (from, fields) => ({
  message_id: messageId++, from, chat: { id: from.id, type: "private" }, ...fields,
});
const callbackMessage = (chatId, type = "private", extra = {}) => ({
  message_id: messageId++, chat: { id: chatId, type }, ...extra,
});

async function webhook(update) {
  const response = await fetch(`${workerUrl}/telegram/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": webhookSecret,
    },
    body: JSON.stringify({ update_id: updateId++, ...update }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  return body;
}

async function sendText(from, text) {
  return webhook({ message: privateMessage(from, { text }) });
}

async function click(from, data, message = callbackMessage(from.id)) {
  return webhook({ callback_query: { id: `cb-${updateId}`, from, data, message } });
}

function latestEvent(method, predicate = () => true) {
  const event = events.findLast((candidate) => candidate.method === method && predicate(candidate));
  assert.ok(event, `No ${method} event matched`);
  return event;
}

async function fillCommonRegistration(registrant, courseCallback) {
  await sendText(registrant, "/start");
  await click(registrant, "start_registration");
  await sendText(registrant, "اینستاگرام");
  await sendText(registrant, `Test User ${registrant.id}`);
  await webhook({ message: privateMessage(registrant, { contact: { phone_number: "+989121234567", user_id: registrant.id } }) });
  await sendText(registrant, `instagram_${registrant.id}`);
  await click(registrant, courseCallback);
}

await waitForWorker();
try {
  const health = await (await fetch(`${workerUrl}/health`)).json();
  assert.equal(health.ok, true);
  const unauthorized = await fetch(`${workerUrl}/telegram/webhook`, {
    method: "POST", headers: { "content-type": "application/json" }, body: '{"update_id":1}',
  });
  assert.equal(unauthorized.status, 401);

  const firstUser = user(101, "offline_student");
  await fillCommonRegistration(firstUser, "course_offline");
  await click(firstUser, "offline_type:0");
  await sendText(firstUser, "1200000");
  await webhook({ message: privateMessage(firstUser, { photo: [{ file_id: "receipt-offline" }] }) });
  const offlineReview = latestEvent("sendPhoto", (event) => event.payload.photo === "receipt-offline");
  const offlineApprove = offlineReview.payload.reply_markup.inline_keyboard[0][0].callback_data;
  await click(
    user(adminId, "admin"),
    offlineApprove,
    callbackMessage(paymentChannelId, "channel", { caption: offlineReview.payload.caption }),
  );
  await sendText(firstUser, "/myreferral");
  const referralText = latestEvent("sendMessage", (event) =>
    event.payload.chat_id === firstUser.id && String(event.payload.text).includes("کد معرف شما"),
  ).payload.text;
  const referralCode = String(referralText).match(/FER\d{6}/)?.[0];
  assert.ok(referralCode, "First completed user did not receive a referral code");
  assert.ok(events.some((event) => event.method === "sendDocument" && event.contentType.includes("multipart/form-data")), "Offline PDF was not uploaded");

  const secondUser = user(202, "online_student");
  await sendText(secondUser, "/start");
  await sendText(secondUser, `/referral ${referralCode}`);
  await click(secondUser, "start_registration");
  await sendText(secondUser, "دوست");
  await sendText(secondUser, "Online Student");
  await sendText(secondUser, "09121234567");
  await sendText(secondUser, "online_instagram");
  await click(secondUser, "course_online");
  await click(secondUser, "online_course:0");
  await click(secondUser, "session_count:0");
  await sendText(secondUser, "2000000");
  await webhook({ message: privateMessage(secondUser, { document: { file_id: "receipt-online" } }) });
  const onlineReview = latestEvent("sendPhoto", (event) => event.payload.photo === "receipt-online");
  const onlineApprove = onlineReview.payload.reply_markup.inline_keyboard[0][0].callback_data;
  await click(
    user(adminId, "admin"),
    onlineApprove,
    callbackMessage(paymentChannelId, "channel", { caption: onlineReview.payload.caption }),
  );
  await click(secondUser, "age_group:over_16");
  const userMotivationVoice = latestEvent("sendVoice", (event) =>
    event.payload.chat_id === secondUser.id && event.payload.voice === motivationVoice,
  );
  assert.ok(userMotivationVoice, "User did not receive motivational voice");

  const prematureChannelVoice = events.find((event) =>
    event.method === "sendVoice" &&
    event.payload.chat_id === assessmentChannelId &&
    event.payload.voice === motivationVoice,
  );
  assert.equal(prematureChannelVoice, undefined, "Predefined motivational voice should not be sent to assessment channel");

  // Verify that resuming does not forward motivational voice to assessment channel
  await sendText(secondUser, "/start");
  const resumeChannelVoice = events.find((event) =>
    event.method === "sendVoice" &&
    event.payload.chat_id === assessmentChannelId,
  );
  assert.equal(resumeChannelVoice, undefined, "No voice should be forwarded to channel on resume");

  const userMotivationVoiceFileId = "user-submitted-motivation-voice";
  await webhook({ message: privateMessage(secondUser, { voice: { file_id: userMotivationVoiceFileId } }) });

  const channelMotivationVoice = latestEvent("sendVoice", (event) =>
    event.payload.chat_id === assessmentChannelId &&
    event.payload.voice === userMotivationVoiceFileId &&
    String(event.payload.caption).includes(String(secondUser.id)),
  );
  assert.ok(channelMotivationVoice, "Assessment channel did not receive user's motivational voice reply");

  for (let question = 1; question <= 6; question += 1) {
    await sendText(secondUser, `assessment answer ${question}`);
  }
  const levelHeader = latestEvent("sendMessage", (event) =>
    event.payload.chat_id === assessmentChannelId && event.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data?.startsWith("level:"),
  );
  const levelCallback = levelHeader.payload.reply_markup.inline_keyboard[0][1].callback_data;
  await click(user(adminId, "admin"), levelCallback, callbackMessage(assessmentChannelId, "channel", { text: levelHeader.payload.text }));
  await sendText(secondUser, "شنبه ساعت ۱۸، مدرس خانم");

  assert.ok(events.some((event) => event.method === "sendMessage" &&
    event.payload.chat_id === secondUser.id && String(event.payload.text).includes("یک جلسه رایگان")), "Referral reward notice was not sent");
  assert.ok(events.some((event) => event.method === "sendMessage" &&
    event.payload.chat_id === secondUser.id && String(event.payload.text).includes("ثبت نام شما قطعی شد")), "Online registration did not finalize");
  assert.ok(events.some((event) => event.method === "sendVoice" && event.payload.voice === finalOver16Voice), "All six over-16 questions were not sent");

  const thirdUser = user(303, "under_16_student");
  await fillCommonRegistration(thirdUser, "course_online");
  await click(thirdUser, "online_course:1");
  await click(thirdUser, "session_count:1");
  await sendText(thirdUser, "1500000");
  await webhook({ message: privateMessage(thirdUser, { photo: [{ file_id: "receipt-under-16" }] }) });
  const under16Review = latestEvent("sendPhoto", (event) => event.payload.photo === "receipt-under-16");
  const under16Approve = under16Review.payload.reply_markup.inline_keyboard[0][0].callback_data;
  await click(
    user(adminId, "admin"),
    under16Approve,
    callbackMessage(paymentChannelId, "channel", { caption: under16Review.payload.caption }),
  );
  await click(thirdUser, "age_group:under_16");
  const motivationCallsAfterUnder16 = events.filter((event) =>
    event.method === "sendVoice" &&
    event.payload.chat_id === assessmentChannelId &&
    event.payload.voice === motivationVoice,
  ).length;
  assert.equal(motivationCallsAfterUnder16, 0, "Predefined motivational voice should never be sent to assessment channel");
  for (let question = 1; question <= 19; question += 1) {
    await sendText(thirdUser, `under-16 assessment answer ${question}`);
  }
  assert.ok(events.some((event) => event.method === "sendVoice" && event.payload.voice === under16ClosingVoice), "Under-16 closing voice 20 was not sent");
  const under16Header = latestEvent("sendMessage", (event) =>
    event.payload.chat_id === assessmentChannelId &&
    String(event.payload.text).includes("تعداد پاسخ‌های دریافت‌شده: 19") &&
    event.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data?.startsWith("level:"),
  );
  const under16Level = under16Header.payload.reply_markup.inline_keyboard[1][0].callback_data;
  await click(user(adminId, "admin"), under16Level, callbackMessage(assessmentChannelId, "channel", { text: under16Header.payload.text }));
  await sendText(thirdUser, "یکشنبه ساعت ۱۷، مدرس آقا");
  assert.ok(events.some((event) => event.method === "sendMessage" &&
    event.payload.chat_id === thirdUser.id && String(event.payload.text).includes("ثبت نام شما قطعی شد")), "Under-16 registration did not finalize");

  // 1. Error case: hasDeliveryStep throws in database
  const user404 = user(404, "db_check_fail_student");
  await fillCommonRegistration(user404, "course_online");
  await click(user404, "online_course:0");
  await click(user404, "session_count:0");
  await sendText(user404, "2000000");
  await webhook({ message: privateMessage(user404, { photo: [{ file_id: "receipt-404" }] }) });
  const review404 = latestEvent("sendPhoto", (event) => event.payload.photo === "receipt-404");
  const approve404 = review404.payload.reply_markup.inline_keyboard[0][0].callback_data;
  await click(user(adminId, "admin"), approve404, callbackMessage(paymentChannelId, "channel", { caption: review404.payload.caption }));

  await click(user404, "age_group:over_16");
  assert.ok(events.some((e) => e.method === "sendVoice" && e.payload.chat_id === user404.id && e.payload.voice === motivationVoice), "User 404 did not receive motivational voice");
  assert.ok(events.some((e) => e.method === "sendMessage" && e.payload.chat_id === user404.id && String(e.payload.text).includes("انگیزه‌ی خودتون")), "User 404 did not receive ASK_MOTIVATION");

  const dbSync1 = getD1Database();
  dbSync1.exec("ALTER TABLE delivery_steps RENAME TO delivery_steps_disabled;");
  try {
    const res404 = await webhook({ message: privateMessage(user404, { voice: { file_id: "voice-404" } }) });
    assert.equal(res404.ok, true, "Webhook failed when hasDeliveryStep threw");
    assert.ok(!events.some((e) => e.method === "sendVoice" && e.payload.chat_id === assessmentChannelId && String(e.payload.caption).includes(String(user404.id))), "Channel voice should be safely skipped when delivery step check fails");
  } finally {
    dbSync1.exec("ALTER TABLE delivery_steps_disabled RENAME TO delivery_steps;");
    dbSync1.close();
  }
  assert.ok(events.some((e) => e.method === "sendMessage" && e.payload.chat_id === user404.id && String(e.payload.text).includes("سوال 1 از 6")), "User 404 registration flow did not continue to questions");

  // 2. Error case: Sending voice to assessment channel fails (Telegram error)
  const user505 = user(505, "channel_send_fail_student");
  await fillCommonRegistration(user505, "course_online");
  await click(user505, "online_course:0");
  await click(user505, "session_count:0");
  await sendText(user505, "2000000");
  await webhook({ message: privateMessage(user505, { photo: [{ file_id: "receipt-505" }] }) });
  const review505 = latestEvent("sendPhoto", (event) => event.payload.photo === "receipt-505");
  const approve505 = review505.payload.reply_markup.inline_keyboard[0][0].callback_data;
  await click(user(adminId, "admin"), approve505, callbackMessage(paymentChannelId, "channel", { caption: review505.payload.caption }));
  await click(user505, "age_group:over_16");
  assert.ok(events.some((e) => e.method === "sendVoice" && e.payload.chat_id === user505.id && e.payload.voice === motivationVoice), "User 505 did not receive motivational voice");
  assert.ok(events.some((e) => e.method === "sendMessage" && e.payload.chat_id === user505.id && String(e.payload.text).includes("انگیزه‌ی خودتون")), "User 505 did not receive ASK_MOTIVATION");

  failChannelVoice = true;
  try {
    const res505 = await webhook({ message: privateMessage(user505, { voice: { file_id: "voice-505" } }) });
    assert.equal(res505.ok, true, "Webhook failed when Telegram channel send failed");
  } finally {
    failChannelVoice = false;
  }
  assert.ok(events.some((e) => e.method === "sendMessage" && e.payload.chat_id === user505.id && String(e.payload.text).includes("سوال 1 از 6")), "User 505 registration flow did not continue to questions");

  // 3. Error case: markDeliveryStep throws an error in database after channel send
  const user606 = user(606, "mark_step_fail_student");
  await fillCommonRegistration(user606, "course_online");
  await click(user606, "online_course:0");
  await click(user606, "session_count:0");
  await sendText(user606, "2000000");
  await webhook({ message: privateMessage(user606, { photo: [{ file_id: "receipt-606" }] }) });
  const review606 = latestEvent("sendPhoto", (event) => event.payload.photo === "receipt-606");
  const approve606 = review606.payload.reply_markup.inline_keyboard[0][0].callback_data;
  await click(user(adminId, "admin"), approve606, callbackMessage(paymentChannelId, "channel", { caption: review606.payload.caption }));
  await click(user606, "age_group:over_16");
  assert.ok(events.some((e) => e.method === "sendVoice" && e.payload.chat_id === user606.id && e.payload.voice === motivationVoice), "User 606 did not receive motivational voice");
  assert.ok(events.some((e) => e.method === "sendMessage" && e.payload.chat_id === user606.id && String(e.payload.text).includes("انگیزه‌ی خودتون")), "User 606 did not receive ASK_MOTIVATION");

  const dbSync2 = getD1Database();
  dbSync2.exec("CREATE TRIGGER fail_mark_delivery_step BEFORE INSERT ON delivery_steps BEGIN SELECT RAISE(ABORT, 'Simulated markDeliveryStep failure'); END;");
  try {
    const res606 = await webhook({ message: privateMessage(user606, { voice: { file_id: "voice-606" } }) });
    assert.equal(res606.ok, true, "Webhook failed when markDeliveryStep threw");
    assert.ok(events.some((e) => e.method === "sendVoice" && e.payload.chat_id === assessmentChannelId && e.payload.voice === "voice-606" && String(e.payload.caption).includes(String(user606.id))), "Channel voice was not sent for user 606");
  } finally {
    dbSync2.exec("DROP TRIGGER fail_mark_delivery_step;");
    dbSync2.close();
  }
  assert.ok(events.some((e) => e.method === "sendMessage" && e.payload.chat_id === user606.id && String(e.payload.text).includes("سوال 1 از 6")), "User 606 registration flow did not continue to questions");

  const duplicateId = updateId++;
  const duplicatePayload = { update_id: duplicateId };
  const options = {
    method: "POST",
    headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": webhookSecret },
    body: JSON.stringify(duplicatePayload),
  };
  assert.equal((await (await fetch(`${workerUrl}/telegram/webhook`, options)).json()).ok, true);
  const duplicate = await (await fetch(`${workerUrl}/telegram/webhook`, options)).json();
  assert.equal(duplicate.duplicate, true);

  console.log(`Integration test passed (${events.length} mocked Telegram API calls).`);
  console.log("Covered: security, idempotency, offline/PDF, 16+ and under-16 assessments, admin decisions, finalization, referrals.");
} finally {
  worker.kill("SIGTERM");
  await new Promise((resolve) => mockTelegram.close(resolve));
  await delay(500);
  rmSync(statePath, { recursive: true, force: true });
}
