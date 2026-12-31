export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  TELEGRAM_API_BASE_URL?: string;
  ADMIN_IDS?: string;
  PAYMENT_CHANNEL_ID?: string;
  ASSESSMENT_CHANNEL_ID?: string;
  FINAL_REGISTRATION_CHANNEL_ID?: string;
  FREE_SESSIONS_PER_REFERRAL?: string;
  VOICE_MOTIVATION?: string;
  VOICE_AGE_TEST?: string;
  VOICE_OVER_16_1?: string;
  VOICE_OVER_16_2?: string;
  VOICE_OVER_16_3?: string;
  VOICE_OVER_16_4?: string;
  VOICE_OVER_16_5?: string;
  VOICE_OVER_16_6?: string;
  VOICE_UNDER_16_1?: string;
  VOICE_UNDER_16_2?: string;
  VOICE_UNDER_16_3?: string;
  VOICE_UNDER_16_4?: string;
  VOICE_UNDER_16_5?: string;
  VOICE_UNDER_16_6?: string;
  VOICE_UNDER_16_7?: string;
  VOICE_UNDER_16_8?: string;
  VOICE_UNDER_16_9?: string;
  VOICE_UNDER_16_10?: string;
  VOICE_UNDER_16_11?: string;
  VOICE_UNDER_16_12?: string;
  VOICE_UNDER_16_13?: string;
  VOICE_UNDER_16_14?: string;
  VOICE_UNDER_16_15?: string;
  VOICE_UNDER_16_16?: string;
  VOICE_UNDER_16_17?: string;
  VOICE_UNDER_16_18?: string;
  VOICE_UNDER_16_19?: string;
  VOICE_UNDER_16_20?: string;
}

export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: string;
}

export interface TelegramFile {
  file_id: string;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  caption?: string;
  contact?: { phone_number: string; user_id?: number };
  photo?: TelegramFile[];
  document?: TelegramFile;
  voice?: TelegramFile;
  audio?: TelegramFile;
}

export interface CallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: CallbackQuery;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface UserRecord {
  id: number;
  telegram_id: number;
  username: string | null;
  full_name: string | null;
  phone: string | null;
  telegram_username: string | null;
  instagram_id: string | null;
  discovery_source: string | null;
  course_type: string | null;
  online_course_type: string | null;
  session_count: string | null;
  custom_session_count: number | null;
  payment_amount: number | null;
  payment_receipt_file_id: string | null;
  payment_status: string | null;
  payment_review_token: string | null;
  age_group: string | null;
  level: string | null;
  level_status: string | null;
  preferred_schedule: string | null;
  teacher_gender_preference: string | null;
  referral_code: string | null;
  referred_by: number | null;
  pending_referral_code: string | null;
  free_sessions: number;
  successful_referrals: number;
  registration_status: string;
  payment_channel_message_id: number | null;
  assessment_channel_message_id: number | null;
  final_channel_message_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface AssessmentAnswer {
  id: number;
  user_id: number;
  question_number: number;
  voice_file_id: string;
  answer_type: "voice" | "text";
  created_at: string;
}
