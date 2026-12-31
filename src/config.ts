import type { Env } from "./types";

export const STATUS = {
  NEW: "NEW",
  WAITING_REFERRAL_ENTRY: "WAITING_REFERRAL_ENTRY",
  WAITING_DISCOVERY_SOURCE: "WAITING_DISCOVERY_SOURCE",
  WAITING_NAME: "WAITING_NAME",
  WAITING_PHONE: "WAITING_PHONE",
  WAITING_INSTAGRAM: "WAITING_INSTAGRAM",
  WAITING_COURSE_TYPE: "WAITING_COURSE_TYPE",
  WAITING_OFFLINE_TYPE: "WAITING_OFFLINE_TYPE",
  WAITING_ONLINE_COURSE: "WAITING_ONLINE_COURSE",
  WAITING_SESSION_COUNT: "WAITING_SESSION_COUNT",
  WAITING_CUSTOM_SESSION_COUNT: "WAITING_CUSTOM_SESSION_COUNT",
  WAITING_PAYMENT_AMOUNT: "WAITING_PAYMENT_AMOUNT",
  WAITING_RECEIPT: "WAITING_RECEIPT",
  WAITING_PAYMENT_APPROVAL: "WAITING_PAYMENT_APPROVAL",
  REJECTED_PAYMENT: "rejected_payment",
  WAITING_MOTIVATION_VOICE: "WAITING_MOTIVATION_VOICE",
  WAITING_AGE_GROUP: "WAITING_AGE_GROUP",
  WAITING_ASSESSMENT: "WAITING_ASSESSMENT",
  WAITING_LEVEL: "waiting_for_level",
  WAITING_SCHEDULE: "WAITING_SCHEDULE",
  WAITING_FINAL_CONFIRMATION: "WAITING_FINAL_CONFIRMATION",
  COMPLETED: "COMPLETED",
} as const;

export const ONLINE_COURSE_TYPES = [
  "خصوصی اقتصادی",
  "خصوصی پریمیوم",
  "خصوصی خانم کریمیان",
] as const;

export const OFFLINE_COURSE_TYPES = ["صوتی", "تصویری"] as const;
export const SESSION_COUNT_OPTIONS = ["۸ جلسه", "۱۲ جلسه", "۱۶ جلسه", "و بیشتر"] as const;
export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

export const LEVEL_BOOKS: Record<string, string> = {
  A1: "American English File Starter - Second Edition",
  A2: "American English File 1 - Second Edition",
  B1: "American English File 2 - Second Edition",
  B2: "American English File 3 - Second Edition",
  C1: "American English File 4 - Second Edition",
  C2: "American English File 5 - Second Edition",
};

export const BOOK_CHANNEL_LINK = "https://t.me/FerenglishhBook";
export const OFFLINE_COURSE_CHANNEL_LINK = "https://t.me/+Bu0YTW7A6o8zOTQ0";
export const TEAMS_INVITE_LINK = "https://teams.live.com/l/invite/FEAqetIOtgWHlxSKwI";

export function adminIds(env: Env): Set<number> {
  return new Set(
    (env.ADMIN_IDS ?? "")
      .split(",")
      .map((value) => Number(value.trim()))
      .filter(Number.isSafeInteger),
  );
}

export function channelId(value: string | undefined, name: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed === 0) {
    throw new Error(`${name} is missing or invalid`);
  }
  return parsed;
}

export function freeSessionsPerReferral(env: Env): number {
  const value = Number(env.FREE_SESSIONS_PER_REFERRAL ?? "1");
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

export function splitVoiceIds(value: string | undefined): string[] {
  return (value ?? "").split(",").map((id) => id.trim()).filter(Boolean);
}

export function over16Voices(env: Env): string[] {
  return Array.from({ length: 6 }, (_, index) => env[`VOICE_OVER_16_${index + 1}` as keyof Env] as string ?? "");
}

export function under16Voices(env: Env): string[] {
  return Array.from({ length: 20 }, (_, index) => env[`VOICE_UNDER_16_${index + 1}` as keyof Env] as string ?? "");
}

export const TEXT = {
  WELCOME: "سلام😍\nبه مجموعه‌ی ما خوش‌اومدید❤️",
  START_REGISTRATION_INTRO:
    "لطفا فرم زیر رو پر کنید تا من اطلاعات‌تون رو کامل کنم و بتونم راهنمایی‌تون کنم☘️\n\nیک نکته: امکان عودت وجه در هیچ مرحله‌ای از روند آموزشی‌تون وجود ندارد",
  ASK_REFERRAL_CODE_ENTRY: "لطفاً کد معرف دوستتون رو وارد کنید (مثال: FER123456):",
  ASK_DISCOVERY_SOURCE: "از چه طریقی با مجموعه ما آشنا شدید؟",
  REFERRAL_CODE_INVALID_FORMAT: "کد معرف باید حداقل ۴ کاراکتر باشه. دوباره وارد کنید یا رد کنید.",
  REFERRAL_CODE_NOT_FOUND: "این کد معرف پیدا نشد😕 لطفاً دوباره چک کنید، یا اگه مطمئن نیستید رد کنید.",
  REFERRAL_CODE_ACCEPTED: "✅ کد معرف ثبت شد. بریم سراغ ثبت‌نام.",
  ASK_FULL_NAME: "لطفاً نام و نام خانوادگی خود را وارد کنید:",
  ASK_PHONE: "لطفاً شماره تلفن خود را ارسال کنید:",
  INVALID_PHONE: "شماره تلفن باید فقط عدد باشد. لطفاً دوباره ارسال کنید:",
  ASK_INSTAGRAM: "لطفاً آیدی اینستاگرام خود را وارد کنید:",
  ASK_COURSE_TYPE: "لطفاً نوع دوره را انتخاب کنید:",
  ASK_OFFLINE_TYPE: "لطفاً نوع دوره را انتخاب کنید:",
  ASK_ONLINE_COURSE_TYPE: "لطفاً نوع کلاس آنلاین را انتخاب کنید:",
  ASK_SESSION_COUNT: "لطفاً تعداد جلسات را انتخاب کنید:",
  ASK_CUSTOM_SESSION_COUNT: "لطفاً تعداد جلسات دلخواه خود را وارد کنید:",
  ASK_PAYMENT_AMOUNT: "لطفاً مبلغ دوره را به تومان وارد کنید:",
  ASK_RECEIPT: "لطفاً فیش واریزی خود را ارسال کنید (به صورت عکس):",
  RECEIPT_INVALID: "لطفاً فیش واریزی را به صورت عکس ارسال کنید.",
  RECEIPT_RECEIVED: "الهی پر برکت و پر روزی باشید🙏🏻🥰\n\nاطلاعات شما ثبت شد!\nمنتظر تایید ادمین باشید.",
  WAITING_PAYMENT_APPROVAL_NOTICE: "پرداخت شما در حال بررسی است. لطفاً منتظر تایید ادمین بمانید⌛️",
  PAYMENT_REJECTED_USER: "شما رد شدید. لطفاً دوباره از اول مراحل ثبت نام را طی کنید.",
  ASK_MOTIVATION: "لطفاً به این ویس گوش بدید و انگیزه‌ی خودتون از یادگیری زبان رو برای ما ارسال کنید:",
  MOTIVATION_RECEIVED: "ممنون از پاسخ شما🙏 حالا بریم سراغ تعیین سطح.",
  ASSESSMENT_INSTRUCTIONS: "لطفاً در صورت امکان با یک ویس به انگلیسی و فی‌البداهه به سوالات زیر پاسخ دهید.",
  ASK_AGE_GROUP: "اطلاعات شما تایید شد!\nلطفا سن خود را برای تعیین سطح وارد کنید:",
  WAIT_FOR_VOICE_OR_TEXT: "لطفاً پاسخ خود را به صورت پیام صوتی (Voice) یا متنی ارسال کنید.",
  ASSESSMENT_FINISHED: "ممنونم، نتیجه تعیین سطح شما اطلاع رسانی خواهد شد لطفا منتظر باشید⌛️🔜",
  ASK_SCHEDULE: "لطفاً بازه‌های زمانی مورد نظرتان (روزها و ساعت‌ها) و در صورت تمایل، ترجیح جنسیت مدرس را ارسال کنید:",
  NO_PERMISSION: "شما دسترسی لازم را ندارید.",
  REGISTRATION_CONFIRMED: "ثبت نام شما قطعی شد 🎉",
  INVALID_NAME: "لطفاً یک نام معتبر وارد کنید.",
} as const;

export function levelAssignedMessage(level: string): string {
  return `سلام سلام 👋\n\nسطح شما ${level} تعیین شد💥\n\nلطفاً برای نهایی شدن برنامه کلاس‌ها، بازه‌های زمانی مورد نظرتان (در روزها و ساعت‌های مختلف) را با ما به اشتراک بگذارید.\n\nدر صورت داشتن ترجیح نسبت به جنسیت مدرس (خانم یا آقا)، خوشحال می‌شویم ما را در جریان بگذارید تا در برنامه‌ریزی‌ها در نظر گرفته شود.\n\nبا سپاس از همراهی شما 🍀`;
}

export const ONLINE_FINAL_MSG_1 = "این رو مطالعه کنید لطفا\n\nراهنمای نصب teams هم توی این pdf هست\n\nتیمز یکم ممکنه اذیت کنه توی نصبش، لطفا سریعتر شروع به نصب کنید🩷";
export const ONLINE_FINAL_MSG_2 = `دسترسی رایگان به فایل‌های صوتی، ویدئویی و PDF کتاب‌ها در فرانگلیش📚\n\nدر مجموعه آموزشی فرانگلیش، تمامی فایل‌های صوتی (ویس‌ها) و ویدئویی مربوط به کتاب اصلی و کتاب کار، به‌همراه نسخه PDF کتاب، به‌صورت کاملاً رایگان در کانال اختصاصی زبان‌آموزان قرار گرفته است. برای دریافت این منابع، می‌توانید از لینک زیر استفاده کنید:\n\n🔗 ${BOOK_CHANNEL_LINK}`;
export const ONLINE_FINAL_MSG_4 = "لطفاً بعد از نصب داخل Teams پیام بدید. در ادامه پشتیبانی با شما برای هماهنگی بیشتر کلاس‌ها ارتباط می‌گیرن.";

export function onlineBookMessage(bookName: string): string {
  return `📖📖📖📖📖📖\n\n📔خرید نسخه فیزیکی کتاب\n\nدر صورتی که تمایل به تهیه نسخه چاپی کتاب دارید، می‌توانید آن را از فروشگاه‌های معتبر مانند دیجی‌کالا، ترب، جنگل، زبان مهر یا هر کتاب‌فروشی معتبر اطرافتان تهیه کنید.\n\n🟦 نکته مهم: حتماً هنگام خرید، به این موضوع دقت داشته باشید که نسخه دوم (Second Edition) کتاب را تهیه فرمایید.\n\n📖🤓📖🤓📖🤓📖🤓📖\n\n📘 نام کتاب:\n${bookName}\n\nاین کتاب منبع اصلی دوره شماست و عنوان دقیق آن در بالا درج شده است.\n\n🎀 با آرزوی موفقیت در مسیر یادگیری زبان انگلیسی 🌟`;
}

export const OFFLINE_FINAL_MSG_1 = `سلام به روی ماهتون 😍❤️\n\nلطفا با کلیک روی لینک زیر وارد چنل جامع آموزش بشید و با جوین در این چنل، شما به تک تک چنل‌های آموزشی در سطوح مختلف دسترسی پیدا خواهید کرد\n${OFFLINE_COURSE_CHANNEL_LINK}\n\nاز ابتدای چنل شروع به مطالعه کنید\nبه عکس‌های کتاب که رسیدید، به ترتیب از قسمت ترم یک دوره‌اول_ ترم یک دوره‌دوم و الی‌آخر مطالعه کنید🎁\n\n😁😁😁😁😁😁😁😁\n\nاطلاعات وخرید کتاب:\n\nدر مجموعه فرانگلیش به صورت رایگان فایل ویس های کتاب اصلی و کتاب کار و پی دی اف کتاب داخل کانالی مختص زبان آموزان در اختیارتون گذاشته شده :\n\n${BOOK_CHANNEL_LINK}\n\nبرای خرید آنلاین کتاب به سایت‌های زبان‌مهر یا جنگل و یا هر سایت معتبری که میشناسید، مراجعه فرمایید\nو یا میتوانید برای تهیه‌ی کتاب به صورت حضوری به نزدیک‌ترین کتابفروشی محل زندگی‌تون مراجعه فرمایید\nفقط توجه داشته باشید که کتاب‌ حتما ویرایش دوم باشد\n\n😁😁😁😁😁😁😁😁\n\nپشتیبانی کامل‌تون از طریق پلتفرم تیمز اتفاق میفته و شما میتوانید همه‌ی سوالات‌تون از پشتیبان شخصی‌تون بپرسید و همچنین، وویس‌های تمرین‌های مکالمه و تکالیف‌ نوشتاری‌تون رو در تیمز ارسال کنید تا پشتیبان در اسرع وقت پاسخ‌گوی سوالات شما باشد🎈\n\n(لطفا در صورتی که در ایران زندگی میکنید، از خاموش بودن VPN خود، اطمینان حاصل نمایید)\n\nTeams ID:\n${TEAMS_INVITE_LINK}\n\nلطفا بدین صورت خودتون رو در تیمز معرفی کنید:\n\nنام و نام خانوادگی + اسم دوره\n\n(مثلا: فرشته کریمیان + زبان آموز دوره آفلاین)\n\n😁😁😁😁😁😁😁😁\n\nپشتیبانی :\n\nدرصورتی که نیاز به فعال بودن پشتیبان و چک شدن تکالیفتون دارید به همین اکانت پیام دهید و نیاز به پشتیبان ارسال بفرمایید.\n\nمیدونم کلی براش ذوق و برنامه دارید و مطمئنم قراره بهترین‌ها رو کنار هم رقم بزنیم🌷🌞`;
export const OFFLINE_FINAL_MSG_2 = ONLINE_FINAL_MSG_4;
export const OFFLINE_FINAL_MSG_3 = "خدمت شما\n\nداخل پی دی اف توضیح داده در برنامه تیمز چطور اکانت بسازید و حتما بقیه پی دی اف کامل مطالعه بفرمایید";
