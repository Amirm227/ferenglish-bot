import { STATUS } from "./config";
import type { AssessmentAnswer, Env, UserRecord } from "./types";

const now = () => new Date().toISOString();

const USER_FIELDS = new Set([
  "username", "full_name", "phone", "telegram_username", "instagram_id", "discovery_source",
  "course_type", "online_course_type", "session_count", "custom_session_count", "payment_amount",
  "payment_receipt_file_id", "payment_status", "payment_review_token", "age_group", "level",
  "level_status", "preferred_schedule", "teacher_gender_preference", "referral_code", "referred_by",
  "pending_referral_code", "free_sessions", "successful_referrals", "registration_status",
  "payment_channel_message_id", "assessment_channel_message_id", "final_channel_message_id",
]);

export class Database {
  constructor(private readonly env: Env) {}

  async claimUpdate(updateId: number): Promise<boolean> {
    const result = await this.env.DB.prepare(
      "INSERT OR IGNORE INTO processed_updates (update_id, created_at) VALUES (?, ?)",
    ).bind(updateId, now()).run();
    return (result.meta.changes ?? 0) > 0;
  }

  async releaseUpdate(updateId: number): Promise<void> {
    await this.env.DB.prepare("DELETE FROM processed_updates WHERE update_id = ?").bind(updateId).run();
  }

  async getOrCreateUser(telegramId: number, username?: string): Promise<UserRecord> {
    const timestamp = now();
    await this.env.DB.prepare(`
      INSERT INTO users (telegram_id, username, registration_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET username = excluded.username, updated_at = excluded.updated_at
    `).bind(telegramId, username ?? null, STATUS.NEW, timestamp, timestamp).run();
    return this.getUserByTelegramId(telegramId).then(assertUser);
  }

  getUserByTelegramId(telegramId: number): Promise<UserRecord | null> {
    return this.env.DB.prepare("SELECT * FROM users WHERE telegram_id = ?")
      .bind(telegramId).first<UserRecord>();
  }

  getUserById(id: number): Promise<UserRecord | null> {
    return this.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRecord>();
  }

  getUserByReferralCode(code: string): Promise<UserRecord | null> {
    return this.env.DB.prepare("SELECT * FROM users WHERE referral_code = ?")
      .bind(code).first<UserRecord>();
  }

  async updateUser(telegramId: number, fields: Partial<UserRecord>): Promise<void> {
    const entries = Object.entries(fields).filter(([key, value]) => USER_FIELDS.has(key) && value !== undefined);
    if (!entries.length) return;
    entries.push(["updated_at", now()]);
    const clause = entries.map(([key]) => `${key} = ?`).join(", ");
    await this.env.DB.prepare(`UPDATE users SET ${clause} WHERE telegram_id = ?`)
      .bind(...entries.map(([, value]) => value), telegramId).run();
  }

  setStatus(telegramId: number, registrationStatus: string) {
    return this.updateUser(telegramId, { registration_status: registrationStatus } as Partial<UserRecord>);
  }

  async resetRegistration(user: UserRecord): Promise<void> {
    await this.env.DB.batch([
      this.env.DB.prepare(`
        UPDATE users SET
          full_name=NULL, phone=NULL, telegram_username=NULL, instagram_id=NULL,
          discovery_source=NULL, course_type=NULL, online_course_type=NULL,
          session_count=NULL, custom_session_count=NULL, payment_amount=NULL,
          payment_receipt_file_id=NULL, payment_status=NULL, payment_review_token=NULL,
          payment_channel_message_id=NULL, age_group=NULL, level=NULL, level_status=NULL,
          preferred_schedule=NULL, teacher_gender_preference=NULL,
          assessment_channel_message_id=NULL, registration_status=?, updated_at=?
        WHERE id=?
      `).bind(STATUS.WAITING_NAME, now(), user.id),
      this.env.DB.prepare("DELETE FROM assessment_answers WHERE user_id=?").bind(user.id),
    ]);
  }

  async countAssessmentAnswers(userId: number): Promise<number> {
    const row = await this.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM assessment_answers WHERE user_id = ?",
    ).bind(userId).first<{ count: number }>();
    return row?.count ?? 0;
  }

  async saveAssessmentAnswer(userId: number, question: number, content: string, type: "voice" | "text") {
    await this.env.DB.prepare(`
      INSERT INTO assessment_answers (user_id, question_number, voice_file_id, answer_type, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, question_number) DO UPDATE SET
        voice_file_id=excluded.voice_file_id, answer_type=excluded.answer_type, created_at=excluded.created_at
    `).bind(userId, question, content, type, now()).run();
  }

  async getAssessmentAnswers(userId: number): Promise<AssessmentAnswer[]> {
    const result = await this.env.DB.prepare(
      "SELECT * FROM assessment_answers WHERE user_id = ? ORDER BY question_number",
    ).bind(userId).all<AssessmentAnswer>();
    return result.results;
  }

  async generateReferralCode(user: UserRecord): Promise<string> {
    if (user.referral_code) return user.referral_code;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const digits = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
      const code = `FER${digits.toString().padStart(6, "0")}`;
      try {
        const result = await this.env.DB.prepare(
          "UPDATE users SET referral_code=?, updated_at=? WHERE id=? AND referral_code IS NULL",
        ).bind(code, now(), user.id).run();
        if ((result.meta.changes ?? 0) > 0) return code;
        const refreshed = await this.getUserById(user.id);
        if (refreshed?.referral_code) return refreshed.referral_code;
      } catch (error) {
        if (!String(error).toLowerCase().includes("unique")) throw error;
      }
    }
    throw new Error("Could not generate a unique referral code");
  }

  async finalizeReferral(user: UserRecord, reward: number): Promise<{ applied: boolean; referrer: UserRecord | null }> {
    if (!user.pending_referral_code && !user.referred_by) return { applied: false, referrer: null };
    let referrer = user.referred_by
      ? await this.getUserById(user.referred_by)
      : await this.getUserByReferralCode(user.pending_referral_code!);
    if (!referrer || referrer.id === user.id) return { applied: false, referrer: null };

    await this.env.DB.prepare(`
      INSERT OR IGNORE INTO referrals (referrer_id, referred_user_id, credited, created_at)
      VALUES (?, ?, 0, ?)
    `).bind(referrer.id, user.id, now()).run();

    const results = await this.env.DB.batch([
      this.env.DB.prepare(`
        UPDATE users SET referred_by=?, free_sessions=free_sessions+?, updated_at=?
        WHERE id=? AND EXISTS (
          SELECT 1 FROM referrals WHERE referred_user_id=? AND referrer_id=? AND credited=0
        )
      `).bind(referrer.id, reward, now(), user.id, user.id, referrer.id),
      this.env.DB.prepare(`
        UPDATE users SET free_sessions=free_sessions+?, successful_referrals=successful_referrals+1, updated_at=?
        WHERE id=? AND EXISTS (
          SELECT 1 FROM referrals WHERE referred_user_id=? AND referrer_id=? AND credited=0
        )
      `).bind(reward, now(), referrer.id, user.id, referrer.id),
      this.env.DB.prepare(
        "UPDATE referrals SET credited=1 WHERE referred_user_id=? AND referrer_id=? AND credited=0",
      ).bind(user.id, referrer.id),
    ]);
    const applied = (results[2].meta.changes ?? 0) > 0;
    referrer = await this.getUserById(referrer.id);
    return { applied, referrer };
  }

  async hasDeliveryStep(userId: number, step: string): Promise<boolean> {
    return Boolean(await this.env.DB.prepare(
      "SELECT 1 AS present FROM delivery_steps WHERE user_id=? AND step=?",
    ).bind(userId, step).first());
  }

  async markDeliveryStep(userId: number, step: string): Promise<void> {
    await this.env.DB.prepare(
      "INSERT OR IGNORE INTO delivery_steps (user_id, step, created_at) VALUES (?, ?, ?)",
    ).bind(userId, step, now()).run();
  }

  async getSetting(key: string): Promise<string | null> {
    const row = await this.env.DB.prepare("SELECT value FROM app_settings WHERE key=?")
      .bind(key).first<{ value: string }>();
    return row?.value ?? null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.env.DB.prepare(`
      INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
    `).bind(key, value, now()).run();
  }

  async deleteSetting(key: string): Promise<void> {
    await this.env.DB.prepare("DELETE FROM app_settings WHERE key=?").bind(key).run();
  }

  async approveOrRejectPayment(userId: number, token: string, status: "approved" | "rejected") {
    return this.env.DB.prepare(`
      UPDATE users SET payment_status=?, updated_at=?
      WHERE id=? AND payment_status='pending' AND payment_review_token=?
      RETURNING *
    `).bind(status, now(), userId, token).first<UserRecord>();
  }

  async assignLevel(userId: number, level: string) {
    return this.env.DB.prepare(`
      UPDATE users SET level=?, level_status='completed', registration_status=?, updated_at=?
      WHERE id=? AND (level_status IS NULL OR level_status != 'completed')
      RETURNING *
    `).bind(level, STATUS.WAITING_SCHEDULE, now(), userId).first<UserRecord>();
  }
}

function assertUser(user: UserRecord | null): UserRecord {
  if (!user) throw new Error("User record was not created");
  return user;
}
