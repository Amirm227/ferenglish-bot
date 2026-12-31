import {
  adminIds,
  LEVELS,
  OFFLINE_COURSE_TYPES,
  ONLINE_COURSE_TYPES,
  SESSION_COUNT_OPTIONS,
  STATUS,
  TEXT,
  levelAssignedMessage,
} from "./config";
import { acceptAssessmentAnswer, assessmentAnswerFromMessage, sendQuestion, startAssessment } from "./assessment";
import { assessmentCaption, sendAssessmentSummary, sendMotivationalVoiceToAssessmentChannel, sendPaymentReview } from "./channels";
import { Database } from "./db";
import { finalizeRegistration, genderPreference } from "./finalization";
import {
  ageGroupKeyboard,
  backKeyboard,
  completedKeyboard,
  courseTypeKeyboard,
  offlineTypeKeyboard,
  onlineCourseKeyboard,
  phoneKeyboard,
  removeKeyboard,
  restartKeyboard,
  sessionCountKeyboard,
  skipReferralKeyboard,
  startKeyboard,
  withBack,
} from "./keyboards";
import { escapeHtml, TelegramApi } from "./telegram";
import type { CallbackQuery, Env, InlineKeyboardMarkup, TelegramMessage, TelegramUpdate, UserRecord } from "./types";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return Response.json({ ok: true, service: "ferenglish-bot", mode: "telegram-webhook" });
    }
    if (request.method !== "POST" || url.pathname !== "/telegram/webhook") {
      return new Response("Not found", { status: 404 });
    }
    if (!env.WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }

    let update: TelegramUpdate;
    try {
      update = await request.json<TelegramUpdate>();
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }

    const db = new Database(env);
    if (!(await db.claimUpdate(update.update_id))) return Response.json({ ok: true, duplicate: true });

    try {
      const api = new TelegramApi(env);
      if (update.message) await handleMessage(api, db, env, update.message);
      else if (update.callback_query) await handleCallback(api, db, env, update.callback_query);
      return Response.json({ ok: true });
    } catch (error) {
      console.error("Update failed", update.update_id, error);
      await db.releaseUpdate(update.update_id);
      return Response.json({ ok: false }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;

async function handleMessage(api: TelegramApi, db: Database, env: Env, message: TelegramMessage): Promise<void> {
  if (!message.from || message.chat.type !== "private") return;
  let user = await db.getOrCreateUser(message.from.id, message.from.username);
  const command = parseCommand(message.text);

  if (command?.name === "start") {
    await handleStart(api, db, env, message, user, command.args);
    return;
  }
  if (command?.name === "myreferral") {
    await sendReferralInfo(api, user);
    return;
  }
  if (command?.name === "referral") {
    await applyReferralCommand(api, db, user, command.args);
    return;
  }

  if (user.registration_status === STATUS.REJECTED_PAYMENT) {
    await db.resetRegistration(user);
    await beginRegistration(api, db, user.telegram_id);
    return;
  }
  if (user.registration_status === STATUS.WAITING_FINAL_CONFIRMATION) {
    await finalizeRegistration(api, db, env, user.telegram_id);
    return;
  }

  switch (user.registration_status) {
    case STATUS.NEW:
      await api.sendMessage(user.telegram_id, TEXT.WELCOME, startKeyboard());
      return;
    case STATUS.WAITING_DISCOVERY_SOURCE:
      if (!message.text?.trim()) {
        await api.sendMessage(user.telegram_id, TEXT.ASK_DISCOVERY_SOURCE);
        return;
      }
      await db.updateUser(user.telegram_id, { discovery_source: message.text.trim() });
      await beginRegistration(api, db, user.telegram_id);
      return;
    case STATUS.WAITING_REFERRAL_ENTRY:
      await acceptReferralEntry(api, db, user, message.text);
      return;
    case STATUS.WAITING_NAME:
      if (!message.text || message.text.trim().length < 2) {
        await api.sendMessage(user.telegram_id, TEXT.INVALID_NAME, backKeyboard());
        return;
      }
      await db.updateUser(user.telegram_id, {
        full_name: message.text.trim(),
        registration_status: STATUS.WAITING_PHONE,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_PHONE, phoneKeyboard);
      return;
    case STATUS.WAITING_PHONE: {
      const phone = normalizePhone(message.contact?.phone_number ?? message.text ?? "");
      if (!/^\d{7,15}$/.test(phone)) {
        await api.sendMessage(user.telegram_id, TEXT.INVALID_PHONE, phoneKeyboard);
        return;
      }
      const telegramUsername = message.from.username ? `@${message.from.username}` : "-";
      await db.updateUser(user.telegram_id, {
        phone,
        telegram_username: telegramUsername,
        registration_status: STATUS.WAITING_INSTAGRAM,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_INSTAGRAM, removeKeyboard);
      await api.sendMessage(user.telegram_id, "برای بازگشت:", backKeyboard());
      return;
    }
    case STATUS.WAITING_INSTAGRAM:
      if (!message.text?.trim()) {
        await api.sendMessage(user.telegram_id, TEXT.ASK_INSTAGRAM, backKeyboard());
        return;
      }
      await db.updateUser(user.telegram_id, {
        instagram_id: message.text.trim(),
        registration_status: STATUS.WAITING_COURSE_TYPE,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_COURSE_TYPE, withBack(courseTypeKeyboard()));
      return;
    case STATUS.WAITING_CUSTOM_SESSION_COUNT: {
      const value = normalizeDigits(message.text ?? "").trim();
      if (!/^\d+$/.test(value) || Number(value) < 1) {
        await api.sendMessage(user.telegram_id, "لطفاً تعداد جلسات را فقط به صورت عدد وارد کنید.", backKeyboard());
        return;
      }
      await db.updateUser(user.telegram_id, {
        custom_session_count: Number(value),
        registration_status: STATUS.WAITING_PAYMENT_AMOUNT,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_PAYMENT_AMOUNT, backKeyboard());
      return;
    }
    case STATUS.WAITING_PAYMENT_AMOUNT: {
      const digits = normalizeDigits(message.text ?? "").replace(/\D/g, "");
      if (!digits || Number(digits) <= 0) {
        await api.sendMessage(user.telegram_id, "لطفاً مبلغ را فقط به صورت عدد وارد کنید.", backKeyboard());
        return;
      }
      await db.updateUser(user.telegram_id, {
        payment_amount: Number(digits),
        registration_status: STATUS.WAITING_RECEIPT,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_RECEIPT, backKeyboard());
      return;
    }
    case STATUS.WAITING_RECEIPT:
      await acceptReceipt(api, db, env, user, message);
      return;
    case STATUS.WAITING_PAYMENT_APPROVAL:
      await api.sendMessage(user.telegram_id, TEXT.WAITING_PAYMENT_APPROVAL_NOTICE);
      return;
    case STATUS.WAITING_MOTIVATION_VOICE: {
      const voiceFileId = message.voice?.file_id ?? message.audio?.file_id;
      const textContent = message.text?.trim();
      if (!voiceFileId && !textContent) {
        await api.sendMessage(user.telegram_id, TEXT.WAIT_FOR_VOICE_OR_TEXT);
        return;
      }
      try {
        const summaryMessageId = await sendAssessmentSummary(api, db, env, user);
        if (!summaryMessageId) {
          throw new Error("Assessment summary was not confirmed");
        }
        const refreshedUser = (await db.getUserById(user.id)) ?? user;
        if (voiceFileId) {
          await sendMotivationalVoiceToAssessmentChannel(api, db, env, refreshedUser, voiceFileId, "voice");
        } else if (textContent) {
          await sendMotivationalVoiceToAssessmentChannel(api, db, env, refreshedUser, textContent, "text");
        }
      } catch (error) {
        console.error("Could not forward assessment summary or motivational voice to channel", error);
        await api.sendMessage(
          user.telegram_id,
          "متأسفانه در ثبت پاسخ شما خطایی رخ داد. لطفاً مجدداً پیام خود را ارسال کنید.",
        );
        return;
      }
      await api.sendMessage(user.telegram_id, TEXT.MOTIVATION_RECEIVED);
      user = (await db.getUserById(user.id))!;
      await startAssessment(api, db, env, user);
      return;
    }
    case STATUS.WAITING_ASSESSMENT: {
      const answer = assessmentAnswerFromMessage(message);
      if (!answer) {
        await api.sendMessage(user.telegram_id, TEXT.WAIT_FOR_VOICE_OR_TEXT);
        return;
      }
      await acceptAssessmentAnswer(api, db, env, user, answer.content, answer.type);
      return;
    }
    case STATUS.WAITING_LEVEL:
      await api.sendMessage(user.telegram_id, TEXT.ASSESSMENT_FINISHED);
      return;
    case STATUS.WAITING_SCHEDULE:
      if (!message.text?.trim()) {
        await api.sendMessage(user.telegram_id, TEXT.ASK_SCHEDULE);
        return;
      }
      await db.updateUser(user.telegram_id, {
        preferred_schedule: message.text.trim(),
        teacher_gender_preference: genderPreference(message.text.trim()),
        registration_status: STATUS.WAITING_FINAL_CONFIRMATION,
      });
      await finalizeRegistration(api, db, env, user.telegram_id);
      return;
    case STATUS.COMPLETED:
      if (message.voice && adminIds(env).has(user.telegram_id)) {
        await api.sendMessage(user.telegram_id, `file_id:\n<code>${escapeHtml(message.voice.file_id)}</code>`, undefined, "HTML");
      } else if (message.audio && adminIds(env).has(user.telegram_id)) {
        await api.sendMessage(user.telegram_id, `file_id:\n<code>${escapeHtml(message.audio.file_id)}</code>`, undefined, "HTML");
      } else {
        await api.sendMessage(user.telegram_id, TEXT.WELCOME, completedKeyboard());
      }
      return;
    default:
      await sendResumePrompt(api, db, env, user, true);
  }
}

async function handleStart(
  api: TelegramApi,
  db: Database,
  env: Env,
  message: TelegramMessage,
  user: UserRecord,
  args: string,
): Promise<void> {
  if (args && user.registration_status !== STATUS.COMPLETED) {
    const code = args.trim().toUpperCase();
    const referrer = await db.getUserByReferralCode(code);
    if (referrer && referrer.id !== user.id) await db.updateUser(user.telegram_id, { pending_referral_code: code });
  }
  user = (await db.getUserById(user.id))!;
  if (user.registration_status === STATUS.NEW) {
    await api.sendMessage(user.telegram_id, TEXT.WELCOME, startKeyboard());
    return;
  }
  if (user.registration_status === STATUS.COMPLETED) {
    await api.sendMessage(user.telegram_id, TEXT.WELCOME, completedKeyboard());
    return;
  }
  if (user.registration_status === STATUS.WAITING_FINAL_CONFIRMATION) {
    await finalizeRegistration(api, db, env, user.telegram_id);
    return;
  }

  const canRestart = user.payment_status !== "approved";
  await api.sendMessage(
    user.telegram_id,
    canRestart
      ? "شما در وسط فرآیند ثبت‌نام هستید. می‌توانید همینجا ادامه بدهید، یا با دکمه زیر از اول شروع کنید:"
      : "شما در وسط فرآیند ثبت‌نام هستید. لطفاً همینجا ادامه بدهید:",
    canRestart ? restartKeyboard() : undefined,
  );
  await sendResumePrompt(api, db, env, user, false);
}

async function handleCallback(api: TelegramApi, db: Database, env: Env, callback: CallbackQuery): Promise<void> {
  const data = callback.data ?? "";
  if (data.startsWith("pay_ok:") || data.startsWith("pay_no:")) {
    await handlePaymentAdminCallback(api, db, env, callback);
    return;
  }
  if (data.startsWith("level:")) {
    await handleLevelAdminCallback(api, db, env, callback);
    return;
  }

  const user = await db.getUserByTelegramId(callback.from.id);
  if (!user) {
    await api.answerCallbackQuery(callback.id, "لطفاً ابتدا /start را بزنید.", true);
    return;
  }

  if (data === "start_registration" && user.registration_status === STATUS.NEW) {
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await askDiscoverySource(api, db, user.telegram_id);
    return;
  }
  if (data === "enter_referral" && user.registration_status === STATUS.NEW) {
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.setStatus(user.telegram_id, STATUS.WAITING_REFERRAL_ENTRY);
    await api.sendMessage(user.telegram_id, TEXT.ASK_REFERRAL_CODE_ENTRY, skipReferralKeyboard());
    return;
  }
  if (data === "skip_referral" && user.registration_status === STATUS.WAITING_REFERRAL_ENTRY) {
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.updateUser(user.telegram_id, { pending_referral_code: null });
    await askDiscoverySource(api, db, user.telegram_id);
    return;
  }
  if (data === "restart_registration") {
    if (user.registration_status === STATUS.COMPLETED || user.payment_status === "approved") {
      await api.answerCallbackQuery(callback.id, "در این مرحله امکان شروع مجدد وجود ندارد.", true);
      return;
    }
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.resetRegistration(user);
    await api.sendMessage(user.telegram_id, TEXT.START_REGISTRATION_INTRO);
    await api.sendMessage(user.telegram_id, TEXT.ASK_FULL_NAME, backKeyboard());
    return;
  }
  if (data === "my_referral") {
    await api.answerCallbackQuery(callback.id);
    await sendReferralInfo(api, user);
    return;
  }
  if (data === "go_back") {
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await goBack(api, db, env, user);
    return;
  }

  if (data === "course_online" && user.registration_status === STATUS.WAITING_COURSE_TYPE) {
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.updateUser(user.telegram_id, {
      course_type: "آنلاین",
      online_course_type: null,
      session_count: null,
      custom_session_count: null,
      registration_status: STATUS.WAITING_ONLINE_COURSE,
    });
    await api.sendMessage(user.telegram_id, TEXT.ASK_ONLINE_COURSE_TYPE, withBack(onlineCourseKeyboard()));
    return;
  }
  if (data === "course_offline" && user.registration_status === STATUS.WAITING_COURSE_TYPE) {
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.updateUser(user.telegram_id, {
      course_type: "آفلاین",
      online_course_type: null,
      session_count: null,
      custom_session_count: null,
      registration_status: STATUS.WAITING_OFFLINE_TYPE,
    });
    await api.sendMessage(user.telegram_id, TEXT.ASK_OFFLINE_TYPE, withBack(offlineTypeKeyboard()));
    return;
  }
  if (data.startsWith("offline_type:") && user.registration_status === STATUS.WAITING_OFFLINE_TYPE) {
    const choice = OFFLINE_COURSE_TYPES[Number(data.split(":")[1])];
    if (!choice) return api.answerCallbackQuery(callback.id, "گزینه نامعتبر است.", true).then(() => undefined);
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.updateUser(user.telegram_id, {
      online_course_type: choice,
      registration_status: STATUS.WAITING_PAYMENT_AMOUNT,
    });
    await api.sendMessage(user.telegram_id, TEXT.ASK_PAYMENT_AMOUNT, backKeyboard());
    return;
  }
  if (data.startsWith("online_course:") && user.registration_status === STATUS.WAITING_ONLINE_COURSE) {
    const choice = ONLINE_COURSE_TYPES[Number(data.split(":")[1])];
    if (!choice) return api.answerCallbackQuery(callback.id, "گزینه نامعتبر است.", true).then(() => undefined);
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.updateUser(user.telegram_id, {
      online_course_type: choice,
      registration_status: STATUS.WAITING_SESSION_COUNT,
    });
    await api.sendMessage(user.telegram_id, TEXT.ASK_SESSION_COUNT, withBack(sessionCountKeyboard()));
    return;
  }
  if (data.startsWith("session_count:") && user.registration_status === STATUS.WAITING_SESSION_COUNT) {
    const choice = SESSION_COUNT_OPTIONS[Number(data.split(":")[1])];
    if (!choice) return api.answerCallbackQuery(callback.id, "گزینه نامعتبر است.", true).then(() => undefined);
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    if (choice === "و بیشتر") {
      await db.updateUser(user.telegram_id, {
        session_count: choice,
        custom_session_count: null,
        registration_status: STATUS.WAITING_CUSTOM_SESSION_COUNT,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_CUSTOM_SESSION_COUNT, backKeyboard());
    } else {
      await db.updateUser(user.telegram_id, {
        session_count: choice,
        custom_session_count: null,
        registration_status: STATUS.WAITING_PAYMENT_AMOUNT,
      });
      await api.sendMessage(user.telegram_id, TEXT.ASK_PAYMENT_AMOUNT, backKeyboard());
    }
    return;
  }
  if (data.startsWith("age_group:") && user.registration_status === STATUS.WAITING_AGE_GROUP) {
    const ageGroup = data.split(":")[1];
    if (ageGroup !== "under_16" && ageGroup !== "over_16") {
      await api.answerCallbackQuery(callback.id, "گزینه نامعتبر است.", true);
      return;
    }
    await api.answerCallbackQuery(callback.id);
    await removeCallbackKeyboard(api, callback);
    await db.updateUser(user.telegram_id, { age_group: ageGroup });
    const refreshed = (await db.getUserById(user.id))!;
    if (ageGroup === "over_16") {
      await db.setStatus(user.telegram_id, STATUS.WAITING_MOTIVATION_VOICE);
      if (env.VOICE_MOTIVATION) {
        try {
          await api.sendVoice(user.telegram_id, env.VOICE_MOTIVATION);
        } catch (error) {
          console.warn("VOICE_MOTIVATION could not be sent", error);
        }
      }
      await api.sendMessage(user.telegram_id, TEXT.ASK_MOTIVATION);
    } else {
      await startAssessment(api, db, env, refreshed);
    }
    return;
  }

  await api.answerCallbackQuery(callback.id, "این دکمه دیگر فعال نیست.", true);
}

async function acceptReceipt(api: TelegramApi, db: Database, env: Env, user: UserRecord, message: TelegramMessage) {
  const fileId = message.photo?.at(-1)?.file_id ?? message.document?.file_id;
  if (!fileId) {
    await api.sendMessage(user.telegram_id, TEXT.RECEIPT_INVALID, backKeyboard());
    return;
  }
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  await db.updateUser(user.telegram_id, { payment_receipt_file_id: fileId, payment_review_token: token });
  const refreshed = (await db.getUserById(user.id))!;
  const review = await sendPaymentReview(api, env, refreshed, token);
  await db.updateUser(user.telegram_id, {
    payment_status: "pending",
    payment_channel_message_id: review.message_id,
    registration_status: STATUS.WAITING_PAYMENT_APPROVAL,
  });
  await api.sendMessage(user.telegram_id, TEXT.RECEIPT_RECEIVED);
}

async function handlePaymentAdminCallback(
  api: TelegramApi,
  db: Database,
  env: Env,
  callback: CallbackQuery,
): Promise<void> {
  if (!adminIds(env).has(callback.from.id)) {
    await api.answerCallbackQuery(callback.id, TEXT.NO_PERMISSION, true);
    return;
  }
  const match = callback.data?.match(/^pay_(ok|no):(\d+):([a-zA-Z0-9]+)$/);
  if (!match) {
    await api.answerCallbackQuery(callback.id, "داده نامعتبر است.", true);
    return;
  }
  const [, action, idText, token] = match;
  const userId = Number(idText);
  let user = await db.getUserById(userId);
  if (!user || user.payment_review_token !== token) {
    await api.answerCallbackQuery(callback.id, "این درخواست قدیمی یا نامعتبر است.", true);
    return;
  }

  const desired = action === "ok" ? "approved" : "rejected";
  const updated = await db.approveOrRejectPayment(userId, token, desired);
  if (!updated) {
    if (action === "ok" && user.payment_status === "approved" && user.registration_status !== STATUS.COMPLETED) {
      await api.answerCallbackQuery(callback.id, "پرداخت قبلاً تأیید شده؛ ادامه فرایند انجام می‌شود.");
      if (user.course_type === "آفلاین") await finalizeRegistration(api, db, env, user.telegram_id);
      else {
        await db.setStatus(user.telegram_id, STATUS.WAITING_AGE_GROUP);
        await api.sendMessage(user.telegram_id, TEXT.ASK_AGE_GROUP, ageGroupKeyboard());
      }
      return;
    }
    await api.answerCallbackQuery(callback.id, "قبلاً بررسی شده است.", true);
    return;
  }
  user = updated;
  await api.answerCallbackQuery(callback.id, action === "ok" ? "پرداخت تأیید شد." : "پرداخت رد شد.");

  if (callback.message) {
    const marker = action === "ok" ? "✅ وضعیت: پرداخت تأیید شد" : "❌ وضعیت: پرداخت رد شد";
    await api.editMessageCaption(
      callback.message.chat.id,
      callback.message.message_id,
      `${callback.message.caption ?? ""}\n\n${marker}`,
    );
  }

  if (action === "no") {
    await db.setStatus(user.telegram_id, STATUS.REJECTED_PAYMENT);
    await api.sendMessage(user.telegram_id, TEXT.PAYMENT_REJECTED_USER);
    return;
  }
  if (user.course_type === "آفلاین") {
    await finalizeRegistration(api, db, env, user.telegram_id);
  } else {
    await db.setStatus(user.telegram_id, STATUS.WAITING_AGE_GROUP);
    await api.sendMessage(user.telegram_id, TEXT.ASK_AGE_GROUP, ageGroupKeyboard());
  }
}

async function handleLevelAdminCallback(
  api: TelegramApi,
  db: Database,
  env: Env,
  callback: CallbackQuery,
): Promise<void> {
  if (!adminIds(env).has(callback.from.id)) {
    await api.answerCallbackQuery(callback.id, TEXT.NO_PERMISSION, true);
    return;
  }
  const match = callback.data?.match(/^level:(\d+):(A1|A2|B1|B2|C1|C2)$/);
  if (!match || !LEVELS.includes(match[2] as (typeof LEVELS)[number])) {
    await api.answerCallbackQuery(callback.id, "داده نامعتبر است.", true);
    return;
  }
  const userId = Number(match[1]);
  const level = match[2];
  const updated = await db.assignLevel(userId, level);
  if (!updated) {
    await api.answerCallbackQuery(callback.id, "سطح قبلاً تعیین شده است.", true);
    return;
  }
  await api.answerCallbackQuery(callback.id, `سطح ${level} ثبت شد.`);
  if (callback.message) {
    const count = await db.countAssessmentAnswers(updated.id);
    const text = `${assessmentCaption(updated, count)}\n\n━━━━━━━━━━━━━━\n\n✅ تعیین سطح نهایی: ${level}\n\n━━━━━━━━━━━━━━`;
    await api.editMessageText(callback.message.chat.id, callback.message.message_id, text);
  }
  await api.sendMessage(updated.telegram_id, levelAssignedMessage(level));
}

async function beginRegistration(api: TelegramApi, db: Database, telegramId: number): Promise<void> {
  await db.setStatus(telegramId, STATUS.WAITING_NAME);
  await api.sendMessage(telegramId, TEXT.START_REGISTRATION_INTRO);
  await api.sendMessage(telegramId, TEXT.ASK_FULL_NAME, backKeyboard());
}

async function askDiscoverySource(api: TelegramApi, db: Database, telegramId: number): Promise<void> {
  await db.setStatus(telegramId, STATUS.WAITING_DISCOVERY_SOURCE);
  await api.sendMessage(telegramId, TEXT.ASK_DISCOVERY_SOURCE);
}

async function acceptReferralEntry(
  api: TelegramApi,
  db: Database,
  user: UserRecord,
  rawCode?: string,
): Promise<void> {
  const code = (rawCode ?? "").trim().toUpperCase();
  if (code.length < 4) {
    await api.sendMessage(user.telegram_id, TEXT.REFERRAL_CODE_INVALID_FORMAT, skipReferralKeyboard());
    return;
  }
  const referrer = await db.getUserByReferralCode(code);
  if (!referrer || referrer.id === user.id) {
    await api.sendMessage(user.telegram_id, TEXT.REFERRAL_CODE_NOT_FOUND, skipReferralKeyboard());
    return;
  }
  await db.updateUser(user.telegram_id, { pending_referral_code: code });
  await api.sendMessage(user.telegram_id, TEXT.REFERRAL_CODE_ACCEPTED);
  await beginRegistration(api, db, user.telegram_id);
}

async function applyReferralCommand(api: TelegramApi, db: Database, user: UserRecord, args: string): Promise<void> {
  const code = args.trim().toUpperCase();
  if (!code) {
    await api.sendMessage(user.telegram_id, "برای وارد کردن کد معرف یک دوست، کد رو جلوی دستور بنویسید، مثلاً:\n<code>/referral FER123456</code>", undefined, "HTML");
    return;
  }
  if (user.registration_status === STATUS.COMPLETED) {
    await api.sendMessage(user.telegram_id, "ثبت‌نام شما قبلاً نهایی شده، دیگر نمی‌توانید کد معرف وارد کنید.");
    return;
  }
  const referrer = await db.getUserByReferralCode(code);
  if (!referrer || referrer.id === user.id) {
    await api.sendMessage(user.telegram_id, "این کد معرف پیدا نشد یا متعلق به خودتان است.");
    return;
  }
  await db.updateUser(user.telegram_id, { pending_referral_code: code });
  await api.sendMessage(user.telegram_id, "✅ کد معرف ثبت شد. بعد از تکمیل ثبت‌نام شما، هم شما و هم صاحب کد یک جلسه رایگان می‌گیرید.");
}

async function sendReferralInfo(api: TelegramApi, user: UserRecord): Promise<void> {
  if (!user.referral_code) {
    await api.sendMessage(user.telegram_id, "هنوز ثبت‌نام شما نهایی نشده، بعد از تکمیل ثبت‌نام کد معرف شما فعال می‌شود.");
    return;
  }
  await api.sendMessage(
    user.telegram_id,
    `🎁 کد معرف شما:\n${user.referral_code}\n\n👥 تعداد معرفی موفق: ${user.successful_referrals}\n🎁 جلسات رایگان شما: ${user.free_sessions}`,
  );
}

async function goBack(api: TelegramApi, db: Database, env: Env, user: UserRecord): Promise<void> {
  const previous: Record<string, string | null> = {
    [STATUS.WAITING_NAME]: null,
    [STATUS.WAITING_PHONE]: STATUS.WAITING_NAME,
    [STATUS.WAITING_INSTAGRAM]: STATUS.WAITING_PHONE,
    [STATUS.WAITING_COURSE_TYPE]: STATUS.WAITING_INSTAGRAM,
    [STATUS.WAITING_ONLINE_COURSE]: STATUS.WAITING_COURSE_TYPE,
    [STATUS.WAITING_OFFLINE_TYPE]: STATUS.WAITING_COURSE_TYPE,
    [STATUS.WAITING_SESSION_COUNT]: STATUS.WAITING_ONLINE_COURSE,
    [STATUS.WAITING_CUSTOM_SESSION_COUNT]: STATUS.WAITING_SESSION_COUNT,
    [STATUS.WAITING_RECEIPT]: STATUS.WAITING_PAYMENT_AMOUNT,
  };
  const target = user.registration_status === STATUS.WAITING_PAYMENT_AMOUNT
    ? (user.course_type === "آفلاین" ? STATUS.WAITING_OFFLINE_TYPE : STATUS.WAITING_SESSION_COUNT)
    : previous[user.registration_status];
  if (target === undefined) {
    await api.sendMessage(user.telegram_id, "در این مرحله امکان بازگشت وجود ندارد.");
    return;
  }
  if (target === null) {
    await db.setStatus(user.telegram_id, STATUS.NEW);
    await api.sendMessage(user.telegram_id, TEXT.WELCOME, startKeyboard());
    return;
  }
  await db.setStatus(user.telegram_id, target);
  const refreshed = (await db.getUserById(user.id))!;
  await sendResumePrompt(api, db, env, refreshed, true);
}

async function sendResumePrompt(
  api: TelegramApi,
  db: Database,
  env: Env,
  user: UserRecord,
  includeBack: boolean,
): Promise<void> {
  const plain = async (text: string) => api.sendMessage(user.telegram_id, text, includeBack ? backKeyboard() : undefined);
  switch (user.registration_status) {
    case STATUS.WAITING_REFERRAL_ENTRY:
      await api.sendMessage(user.telegram_id, TEXT.ASK_REFERRAL_CODE_ENTRY, skipReferralKeyboard()); return;
    case STATUS.WAITING_DISCOVERY_SOURCE:
      await api.sendMessage(user.telegram_id, TEXT.ASK_DISCOVERY_SOURCE); return;
    case STATUS.WAITING_NAME: await plain(TEXT.ASK_FULL_NAME); return;
    case STATUS.WAITING_PHONE:
      await api.sendMessage(user.telegram_id, TEXT.ASK_PHONE, phoneKeyboard);
      if (includeBack) await api.sendMessage(user.telegram_id, "برای بازگشت:", backKeyboard());
      return;
    case STATUS.WAITING_INSTAGRAM: await plain(TEXT.ASK_INSTAGRAM); return;
    case STATUS.WAITING_COURSE_TYPE:
      await api.sendMessage(user.telegram_id, TEXT.ASK_COURSE_TYPE, includeBack ? withBack(courseTypeKeyboard()) : courseTypeKeyboard()); return;
    case STATUS.WAITING_OFFLINE_TYPE:
      await api.sendMessage(user.telegram_id, TEXT.ASK_OFFLINE_TYPE, includeBack ? withBack(offlineTypeKeyboard()) : offlineTypeKeyboard()); return;
    case STATUS.WAITING_ONLINE_COURSE:
      await api.sendMessage(user.telegram_id, TEXT.ASK_ONLINE_COURSE_TYPE, includeBack ? withBack(onlineCourseKeyboard()) : onlineCourseKeyboard()); return;
    case STATUS.WAITING_SESSION_COUNT:
      await api.sendMessage(user.telegram_id, TEXT.ASK_SESSION_COUNT, includeBack ? withBack(sessionCountKeyboard()) : sessionCountKeyboard()); return;
    case STATUS.WAITING_CUSTOM_SESSION_COUNT: await plain(TEXT.ASK_CUSTOM_SESSION_COUNT); return;
    case STATUS.WAITING_PAYMENT_AMOUNT: await plain(TEXT.ASK_PAYMENT_AMOUNT); return;
    case STATUS.WAITING_RECEIPT: await plain(TEXT.ASK_RECEIPT); return;
    case STATUS.WAITING_PAYMENT_APPROVAL:
      await api.sendMessage(user.telegram_id, TEXT.WAITING_PAYMENT_APPROVAL_NOTICE); return;
    case STATUS.WAITING_AGE_GROUP:
      await api.sendMessage(user.telegram_id, TEXT.ASK_AGE_GROUP, ageGroupKeyboard()); return;
    case STATUS.WAITING_MOTIVATION_VOICE:
      if (env.VOICE_MOTIVATION) {
        try { await api.sendVoice(user.telegram_id, env.VOICE_MOTIVATION); } catch (error) { console.warn(error); }
      }
      await api.sendMessage(user.telegram_id, TEXT.ASK_MOTIVATION); return;
    case STATUS.WAITING_ASSESSMENT: {
      await api.sendMessage(user.telegram_id, TEXT.WAIT_FOR_VOICE_OR_TEXT);
      const count = await db.countAssessmentAnswers(user.id);
      if (user.age_group) await sendQuestion(api, env, user.telegram_id, user.age_group, count + 1);
      return;
    }
    case STATUS.WAITING_LEVEL:
      await api.sendMessage(user.telegram_id, TEXT.ASSESSMENT_FINISHED); return;
    case STATUS.WAITING_SCHEDULE:
      await api.sendMessage(user.telegram_id, TEXT.ASK_SCHEDULE); return;
    case STATUS.REJECTED_PAYMENT:
      await api.sendMessage(user.telegram_id, TEXT.PAYMENT_REJECTED_USER, restartKeyboard()); return;
    default:
      await api.sendMessage(user.telegram_id, "لطفاً به سؤال قبلی ربات پاسخ دهید.");
  }
}

async function removeCallbackKeyboard(api: TelegramApi, callback: CallbackQuery): Promise<void> {
  if (!callback.message) return;
  try {
    await api.editMessageReplyMarkup(callback.message.chat.id, callback.message.message_id);
  } catch (error) {
    console.warn("Could not remove old callback keyboard", error);
  }
}

function parseCommand(text?: string): { name: string; args: string } | null {
  const match = text?.match(/^\/([a-zA-Z_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  return match ? { name: match[1].toLowerCase(), args: (match[2] ?? "").trim() } : null;
}

function normalizeDigits(value: string): string {
  const source = "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩";
  const target = "01234567890123456789";
  return [...value].map((character) => {
    const index = source.indexOf(character);
    return index >= 0 ? target[index] : character;
  }).join("");
}

function normalizePhone(value: string): string {
  let phone = normalizeDigits(value).replace(/[\s\-()]/g, "");
  if (phone.startsWith("+98")) phone = `0${phone.slice(3)}`;
  else if (phone.startsWith("0098")) phone = `0${phone.slice(4)}`;
  else if (phone.startsWith("98") && phone.length === 12) phone = `0${phone.slice(2)}`;
  else if (phone.startsWith("+")) phone = phone.slice(1);
  return phone;
}
