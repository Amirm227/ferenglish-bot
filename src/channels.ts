import { channelId } from "./config";
import { levelKeyboard, paymentReviewKeyboard } from "./keyboards";
import { Database } from "./db";
import { TelegramApi } from "./telegram";
import type { Env, TelegramMessage, UserRecord } from "./types";

function tehranTimestamp(): string {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

export function userBaseCaption(user: UserRecord): string {
  const lines = [
    `👤 نام: ${user.full_name || "-"}`,
    `📞 تلفن: ${user.phone || "-"}`,
    `🔢 شناسه عددی تلگرام: ${user.telegram_id}`,
    `🔗 نام کاربری تلگرام: ${user.username ? `@${user.username}` : "-"}`,
    `📸 اینستاگرام: ${user.instagram_id || "-"}`,
    `📚 نوع دوره: ${user.course_type || "-"}`,
  ];
  if (user.course_type === "آنلاین") {
    lines.push(`🏷 نوع کلاس: ${user.online_course_type || "-"}`);
    lines.push(`🔢 تعداد جلسات: ${user.custom_session_count || user.session_count || "-"}`);
  } else if (user.course_type === "آفلاین") {
    lines.push(`🏷 نوع دوره آفلاین: ${user.online_course_type || "-"}`);
  }
  lines.push(`💰 مبلغ پرداختی: ${user.payment_amount || "-"} تومان`);
  return lines.join("\n");
}

export async function sendPaymentReview(
  api: TelegramApi,
  env: Env,
  user: UserRecord,
  reviewToken: string,
): Promise<TelegramMessage> {
  if (!user.payment_receipt_file_id) throw new Error("Payment receipt file_id is missing");
  const caption = `💳 فیش واریزی جدید\n\n${userBaseCaption(user)}\n🗓 تاریخ ثبت: ${tehranTimestamp()}`;
  return api.sendPhoto(
    channelId(env.PAYMENT_CHANNEL_ID, "PAYMENT_CHANNEL_ID"),
    user.payment_receipt_file_id,
    caption,
    paymentReviewKeyboard(user.id, reviewToken),
  );
}

export function motivationalVoiceCaption(user: UserRecord): string {
  return [
    "🎙 ویس انگیزشی تعیین سطح",
    "",
    `👤 نام: ${user.full_name || "-"}`,
    `🔢 شناسه عددی تلگرام: ${user.telegram_id}`,
    `🔗 نام کاربری تلگرام: ${user.username ? `@${user.username}` : user.telegram_username ? user.telegram_username : "-"}`,
  ].join("\n");
}

export async function sendMotivationalVoiceToAssessmentChannel(
  api: TelegramApi,
  db: Database,
  env: Env,
  user: UserRecord,
  content: string,
  answerType: "voice" | "text" = "voice",
): Promise<void> {
  if (!content) return;

  const alreadyDelivered = await db.hasDeliveryStep(user.id, "channel_motivation_voice");
  if (alreadyDelivered) return;

  const assessmentChannel = channelId(env.ASSESSMENT_CHANNEL_ID, "ASSESSMENT_CHANNEL_ID");
  if (answerType === "text") {
    await api.sendMessage(
      assessmentChannel,
      `✍️ پاسخ متنی انگیزشی تعیین سطح:\n${content}\n\n${motivationalVoiceCaption(user)}`,
    );
  } else {
    await api.sendVoice(
      assessmentChannel,
      content,
      motivationalVoiceCaption(user),
    );
  }

  try {
    await db.markDeliveryStep(user.id, "channel_motivation_voice");
  } catch (error) {
    console.warn("Motivational voice was sent to channel, but failed to record delivery step in database", error);
  }
}


export function assessmentCaption(user: UserRecord, answerCount: number): string {
  return [
    "🎧 تعیین سطح جدید",
    "",
    userBaseCaption(user),
    `🎂 سن: ${user.age_group || "-"}`,
    "",
    `تعداد پاسخ‌های دریافت‌شده: ${answerCount}`,
  ].join("\n");
}

export async function sendAssessmentSummary(
  api: TelegramApi,
  db: Database,
  env: Env,
  user: UserRecord,
): Promise<number> {
  const answers = await db.getAssessmentAnswers(user.id);
  const assessmentChannel = channelId(env.ASSESSMENT_CHANNEL_ID, "ASSESSMENT_CHANNEL_ID");

  let channelMessageId = user.assessment_channel_message_id;
  if (!channelMessageId) {
    const fresh = await db.getUserById(user.id);
    channelMessageId = fresh?.assessment_channel_message_id ?? null;
  }

  if (channelMessageId) {
    try {
      await api.editMessageText(
        assessmentChannel,
        channelMessageId,
        assessmentCaption(user, answers.length),
        levelKeyboard(user.id),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("message to edit not found")) {
        console.warn("Previous assessment summary message not found in channel; sending a new summary message", error);
        const header = await api.sendMessage(
          assessmentChannel,
          assessmentCaption(user, answers.length),
          levelKeyboard(user.id),
        );
        channelMessageId = header.message_id;
        user.assessment_channel_message_id = header.message_id;
        await db.updateUser(user.telegram_id, { assessment_channel_message_id: header.message_id });
      } else if (!message.includes("message is not modified")) {
        console.warn("Could not edit assessment summary header in channel", error);
        throw error;
      }
    }
  } else {
    const header = await api.sendMessage(
      assessmentChannel,
      assessmentCaption(user, answers.length),
      levelKeyboard(user.id),
    );
    channelMessageId = header.message_id;
    user.assessment_channel_message_id = header.message_id;
    await db.updateUser(user.telegram_id, { assessment_channel_message_id: header.message_id });
  }

  if (answers.length > 0) {
    let answersAlreadyDelivered = false;
    try {
      answersAlreadyDelivered = await db.hasDeliveryStep(user.id, "channel_assessment_answers");
    } catch (error) {
      console.warn("Failed to check delivery step for assessment answers", error);
    }

    if (!answersAlreadyDelivered) {
      for (const answer of answers) {
        if (answer.answer_type === "text") {
          await api.sendMessage(
            assessmentChannel,
            `✍️ پاسخ متنی سؤال شماره ${answer.question_number}:\n${answer.voice_file_id}`,
          );
        } else {
          await api.sendVoice(
            assessmentChannel,
            answer.voice_file_id,
            `پاسخ سؤال شماره ${answer.question_number}`,
          );
        }
      }
      try {
        await db.markDeliveryStep(user.id, "channel_assessment_answers");
      } catch (error) {
        console.warn("Failed to record delivery step for assessment answers", error);
      }
    }
  }

  return channelMessageId;
}

export function finalRegistrationText(user: UserRecord): string {
  return [
    "🎉 ثبت‌نام نهایی",
    "",
    userBaseCaption(user),
    `🎂 سن: ${user.age_group || "-"}`,
    `🧩 سطح: ${user.level || "-"}`,
    `🗓 زمان‌های پیشنهادی: ${user.preferred_schedule || "-"}`,
    `👩‍🏫 ترجیح مدرس: ${user.teacher_gender_preference || "-"}`,
    `🎁 کد معرف: ${user.referral_code || "-"}`,
    `🎁 جلسات رایگان: ${user.free_sessions || 0}`,
    `👥 تعداد معرفی موفق: ${user.successful_referrals || 0}`,
  ].join("\n");
}

export async function upsertFinalRegistration(
  api: TelegramApi,
  db: Database,
  env: Env,
  user: UserRecord,
): Promise<void> {
  const channel = channelId(env.FINAL_REGISTRATION_CHANNEL_ID, "FINAL_REGISTRATION_CHANNEL_ID");
  if (user.final_channel_message_id) {
    await api.editMessageText(channel, user.final_channel_message_id, finalRegistrationText(user));
    return;
  }
  const message = await api.sendMessage(channel, finalRegistrationText(user));
  await db.updateUser(user.telegram_id, { final_channel_message_id: message.message_id });
}
