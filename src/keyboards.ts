import { LEVELS, OFFLINE_COURSE_TYPES, ONLINE_COURSE_TYPES, SESSION_COUNT_OPTIONS } from "./config";
import type { InlineKeyboardMarkup } from "./types";

const backRow = [{ text: "🔙 بازگشت", callback_data: "go_back" }];

export const startKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "✅ شروع ثبت نام", callback_data: "start_registration" }],
    [{ text: "🎁 کد معرف دارم", callback_data: "enter_referral" }],
  ],
});

export const skipReferralKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [[{ text: "کد معرف ندارم، رد کن ⏭", callback_data: "skip_referral" }]],
});

export const restartKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [[{ text: "🔁 شروع مجدد از اول", callback_data: "restart_registration" }]],
});

export const completedKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [[{ text: "🎁 کد معرف من", callback_data: "my_referral" }]],
});

export const backKeyboard = (): InlineKeyboardMarkup => ({ inline_keyboard: [backRow] });
export const withBack = (keyboard: InlineKeyboardMarkup): InlineKeyboardMarkup => ({
  inline_keyboard: [...keyboard.inline_keyboard, backRow],
});

export const courseTypeKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "🌐 آنلاین", callback_data: "course_online" }],
    [{ text: "🏫 آفلاین", callback_data: "course_offline" }],
  ],
});

export const onlineCourseKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: ONLINE_COURSE_TYPES.map((name, index) => [
    { text: name, callback_data: `online_course:${index}` },
  ]),
});

export const offlineTypeKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: OFFLINE_COURSE_TYPES.map((name, index) => [
    { text: name, callback_data: `offline_type:${index}` },
  ]),
});

export const sessionCountKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: SESSION_COUNT_OPTIONS.map((name, index) => [
    { text: name, callback_data: `session_count:${index}` },
  ]),
});

export const ageGroupKeyboard = (): InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "زیر ۱۶ سال", callback_data: "age_group:under_16" }],
    [{ text: "۱۶ سال و بالاتر", callback_data: "age_group:over_16" }],
  ],
});

export const paymentReviewKeyboard = (userId: number, token: string): InlineKeyboardMarkup => ({
  inline_keyboard: [[
    { text: "✅ تأیید پرداخت", callback_data: `pay_ok:${userId}:${token}` },
    { text: "❌ رد پرداخت", callback_data: `pay_no:${userId}:${token}` },
  ]],
});

export const levelKeyboard = (userId: number): InlineKeyboardMarkup => {
  const buttons = LEVELS.map((level) => ({ text: level, callback_data: `level:${userId}:${level}` }));
  return { inline_keyboard: [buttons.slice(0, 3), buttons.slice(3)] };
};

export const phoneKeyboard = {
  keyboard: [[{ text: "📱 ارسال شماره تلفن", request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
};

export const removeKeyboard = { remove_keyboard: true };
