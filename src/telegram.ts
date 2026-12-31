import type { Env, InlineKeyboardMarkup, TelegramMessage } from "./types";

interface TelegramResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
}

export class TelegramApiError extends Error {
  constructor(
    message: string,
    readonly errorCode?: number,
  ) {
    super(message);
  }
}

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class TelegramApi {
  private readonly baseUrl: string;

  constructor(private readonly env: Env) {
    if (!env.BOT_TOKEN) throw new Error("BOT_TOKEN is missing");
    this.baseUrl = env.TELEGRAM_API_BASE_URL?.replace(/\/$/, "")
      ?? `https://api.telegram.org/bot${env.BOT_TOKEN}`;
  }

  async call<T>(method: string, payload: Record<string, unknown> | FormData): Promise<T> {
    let lastError: Error | undefined;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetch(`${this.baseUrl}/${method}`, {
          method: "POST",
          headers: payload instanceof FormData ? undefined : { "content-type": "application/json" },
          body: payload instanceof FormData ? payload : JSON.stringify(payload),
        });
        const body = await response.json<TelegramResponse<T>>();
        if (response.ok && body.ok && body.result !== undefined) return body.result;

        const error = new TelegramApiError(body.description ?? `Telegram ${method} failed`, body.error_code);
        lastError = error;
        const retryAfter = body.parameters?.retry_after;
        if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
          await sleep(Math.min((retryAfter ?? 1) * 1000, 5_000));
          continue;
        }
        throw error;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (error instanceof TelegramApiError || attempt === 3) throw lastError;
        await sleep(500 * attempt);
      }
    }
    throw lastError ?? new Error(`Telegram ${method} failed`);
  }

  sendMessage(chatId: number, text: string, replyMarkup?: unknown, parseMode?: "HTML") {
    return this.call<TelegramMessage>("sendMessage", {
      chat_id: chatId,
      text,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      ...(parseMode ? { parse_mode: parseMode } : {}),
    });
  }

  sendVoice(chatId: number, voice: string, caption?: string) {
    return this.call<TelegramMessage>("sendVoice", {
      chat_id: chatId,
      voice,
      ...(caption ? { caption } : {}),
    });
  }

  sendPhoto(chatId: number, photo: string, caption: string, replyMarkup?: InlineKeyboardMarkup) {
    return this.call<TelegramMessage>("sendPhoto", {
      chat_id: chatId,
      photo,
      caption,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async sendDocumentAsset(chatId: number, assetPath: string, filename: string): Promise<TelegramMessage> {
    const response = await this.env.ASSETS.fetch(new Request(`https://assets.local/${assetPath}`));
    if (!response.ok) throw new Error(`Static asset ${assetPath} was not found`);
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("document", await response.blob(), filename);
    return this.call<TelegramMessage>("sendDocument", form);
  }

  sendDocumentFileId(chatId: number, fileId: string) {
    return this.call<TelegramMessage>("sendDocument", { chat_id: chatId, document: fileId });
  }

  answerCallbackQuery(id: string, text?: string, showAlert = false) {
    return this.call<boolean>("answerCallbackQuery", {
      callback_query_id: id,
      ...(text ? { text } : {}),
      show_alert: showAlert,
    });
  }

  editMessageReplyMarkup(chatId: number, messageId: number, replyMarkup?: InlineKeyboardMarkup) {
    return this.call<TelegramMessage | boolean>("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
  }

  editMessageCaption(chatId: number, messageId: number, caption: string, replyMarkup?: InlineKeyboardMarkup) {
    return this.call<TelegramMessage | boolean>("editMessageCaption", {
      chat_id: chatId,
      message_id: messageId,
      caption,
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
  }

  editMessageText(chatId: number, messageId: number, text: string, replyMarkup?: InlineKeyboardMarkup) {
    return this.call<TelegramMessage | boolean>("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
  }
}

export function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
