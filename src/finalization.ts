import {
  freeSessionsPerReferral,
  LEVEL_BOOKS,
  OFFLINE_FINAL_MSG_1,
  OFFLINE_FINAL_MSG_2,
  OFFLINE_FINAL_MSG_3,
  ONLINE_FINAL_MSG_1,
  ONLINE_FINAL_MSG_2,
  ONLINE_FINAL_MSG_4,
  onlineBookMessage,
  STATUS,
  TEXT,
} from "./config";
import { upsertFinalRegistration } from "./channels";
import { Database } from "./db";
import { TelegramApi, TelegramApiError } from "./telegram";
import type { Env, UserRecord } from "./types";

async function sendOnce(
  db: Database,
  userId: number,
  step: string,
  operation: () => Promise<unknown>,
): Promise<void> {
  if (await db.hasDeliveryStep(userId, step)) return;
  await operation();
  await db.markDeliveryStep(userId, step);
}

async function sendPdf(
  api: TelegramApi,
  db: Database,
  chatId: number,
  cacheKey: string,
  assetPath: string,
  filename: string,
): Promise<void> {
  const cached = await db.getSetting(cacheKey);
  if (cached) {
    try {
      await api.sendDocumentFileId(chatId, cached);
      return;
    } catch (error) {
      if (!(error instanceof TelegramApiError) || error.errorCode !== 400) throw error;
      await db.deleteSetting(cacheKey);
    }
  }
  const message = await api.sendDocumentAsset(chatId, assetPath, filename);
  if (message.document?.file_id) await db.setSetting(cacheKey, message.document.file_id);
}

export async function finalizeRegistration(
  api: TelegramApi,
  db: Database,
  env: Env,
  telegramId: number,
): Promise<void> {
  let user = await db.getUserByTelegramId(telegramId);
  if (!user) throw new Error("Cannot finalize missing user");

  const referralCode = await db.generateReferralCode(user);
  user = (await db.getUserById(user.id))!;

  await sendOnce(db, user.id, "registration_confirmed", () =>
    api.sendMessage(telegramId, TEXT.REGISTRATION_CONFIRMED));
  await sendOnce(db, user.id, "referral_code", () => api.sendMessage(
    telegramId,
    `🎁 کد معرف اختصاصی شما:\n<code>${referralCode}</code>\n\nبه ازای هر دوستی که با این کد ثبت‌نام کنه، هم شما هم اون یک جلسه رایگان می‌گیرید. هر وقت خواستید با دستور /myreferral وضعیتش رو ببینید.`,
    undefined,
    "HTML",
  ));

  const referral = await db.finalizeReferral(user, freeSessionsPerReferral(env));
  user = (await db.getUserById(user.id))!;
  await upsertFinalRegistration(api, db, env, user);

  if (user.referred_by) {
    const referrer = referral.referrer ?? await db.getUserById(user.referred_by);
    if (referrer?.final_channel_message_id) {
      await upsertFinalRegistration(api, db, env, referrer);
    }
    await sendOnce(db, user.id, "referral_reward_notice", () => api.sendMessage(
      telegramId,
      `🎉 یک جلسه رایگان برای شما و ${referrer?.full_name || "دوست شما"} فعال شد!\n\nلطفاً این پیام را برای ادمین به آیدی زیر ارسال کنید:\n@ferenglishh`,
    ));
  }

  if (user.course_type === "آنلاین") {
    await sendOnce(db, user.id, "online_pdf", () =>
      sendPdf(api, db, telegramId, "online_pdf_file_id", "online-guide.pdf", "Ferenglish-online-guide.pdf"));
    await sendOnce(db, user.id, "online_message_1", () => api.sendMessage(telegramId, ONLINE_FINAL_MSG_1));
    await sendOnce(db, user.id, "online_message_2", () => api.sendMessage(telegramId, ONLINE_FINAL_MSG_2));
    await sendOnce(db, user.id, "online_book", () => api.sendMessage(
      telegramId,
      onlineBookMessage(LEVEL_BOOKS[user.level ?? ""] ?? "-"),
    ));
    await sendOnce(db, user.id, "online_message_4", () => api.sendMessage(telegramId, ONLINE_FINAL_MSG_4));
  } else {
    await sendOnce(db, user.id, "offline_message_1", () => api.sendMessage(telegramId, OFFLINE_FINAL_MSG_1));
    await sendOnce(db, user.id, "offline_pdf", () =>
      sendPdf(api, db, telegramId, "offline_pdf_file_id", "offline-guide.pdf", "Ferenglish-offline-guide.pdf"));
    await sendOnce(db, user.id, "offline_message_3", () => api.sendMessage(telegramId, OFFLINE_FINAL_MSG_3));
    await sendOnce(db, user.id, "offline_message_2", () => api.sendMessage(telegramId, OFFLINE_FINAL_MSG_2));
  }

  await db.setStatus(telegramId, STATUS.COMPLETED);
}

export function genderPreference(text: string): string {
  const normalized = text.replaceAll("‌", " ");
  if (normalized.includes("خانم")) return "خانم";
  if (normalized.includes("آقا") || normalized.includes("اقا")) return "آقا";
  return text;
}
