import { splitVoiceIds, over16Voices, STATUS, TEXT, under16Voices } from "./config";
import { Database } from "./db";
import { sendAssessmentSummary } from "./channels";
import { TelegramApi } from "./telegram";
import type { Env, TelegramMessage, UserRecord } from "./types";

export function totalQuestions(ageGroup: string | null): number {
  return ageGroup === "under_16" ? 19 : 6;
}

function questionVoices(env: Env, ageGroup: string, question: number): string[] {
  const voices = ageGroup === "under_16" ? under16Voices(env) : over16Voices(env);
  return splitVoiceIds(voices[question - 1]);
}

function closingVoices(env: Env, ageGroup: string): string[] {
  return ageGroup === "under_16" ? splitVoiceIds(under16Voices(env)[19]) : [];
}

export async function sendQuestion(
  api: TelegramApi,
  env: Env,
  chatId: number,
  ageGroup: string,
  question: number,
): Promise<void> {
  const total = totalQuestions(ageGroup);
  if (question < 1 || question > total) return;
  const voices = questionVoices(env, ageGroup, question);
  if (!voices.length) {
    console.warn(`No voice configured for ${ageGroup} question ${question}`);
    await api.sendMessage(chatId, `🎧 سوال ${question} از ${total}\n\nفایل این سؤال تنظیم نشده است؛ لطفاً با پشتیبانی تماس بگیرید.`);
    return;
  }
  await api.sendMessage(chatId, `🎧 سوال ${question} از ${total}`);
  for (const voice of voices) await api.sendVoice(chatId, voice);
}

export async function startAssessment(
  api: TelegramApi,
  db: Database,
  env: Env,
  user: UserRecord,
): Promise<void> {
  if (!user.age_group) throw new Error("Cannot start assessment without age_group");
  await db.setStatus(user.telegram_id, STATUS.WAITING_ASSESSMENT);
  if (env.VOICE_AGE_TEST) {
    try {
      await api.sendVoice(user.telegram_id, env.VOICE_AGE_TEST);
    } catch (error) {
      console.warn("VOICE_AGE_TEST could not be sent", error);
    }
  }
  await api.sendMessage(user.telegram_id, TEXT.ASSESSMENT_INSTRUCTIONS);
  const answered = await db.countAssessmentAnswers(user.id);
  await sendQuestion(api, env, user.telegram_id, user.age_group, answered + 1);
}

export async function acceptAssessmentAnswer(
  api: TelegramApi,
  db: Database,
  env: Env,
  user: UserRecord,
  content: string,
  answerType: "voice" | "text",
): Promise<void> {
  const total = totalQuestions(user.age_group);
  const answered = await db.countAssessmentAnswers(user.id);
  if (answered >= total) {
    await api.sendMessage(user.telegram_id, TEXT.ASSESSMENT_FINISHED);
    return;
  }

  const question = answered + 1;
  await db.saveAssessmentAnswer(user.id, question, content, answerType);
  if (question < total) {
    await sendQuestion(api, env, user.telegram_id, user.age_group ?? "over_16", question + 1);
    return;
  }

  await db.setStatus(user.telegram_id, STATUS.WAITING_LEVEL);
  for (const voice of closingVoices(env, user.age_group ?? "")) {
    await api.sendVoice(user.telegram_id, voice);
  }
  await api.sendMessage(user.telegram_id, TEXT.ASSESSMENT_FINISHED);
  const refreshed = await db.getUserById(user.id);
  if (!refreshed) throw new Error("Assessment user disappeared");
  await sendAssessmentSummary(api, db, env, refreshed);
}

export function assessmentAnswerFromMessage(
  message: TelegramMessage,
): { content: string; type: "voice" | "text" } | null {
  if (message.voice?.file_id) return { content: message.voice.file_id, type: "voice" };
  if (message.text?.trim()) return { content: message.text.trim(), type: "text" };
  return null;
}
