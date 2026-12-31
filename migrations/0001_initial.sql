PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id INTEGER UNIQUE NOT NULL,
    username TEXT,
    full_name TEXT,
    phone TEXT,
    telegram_username TEXT,
    instagram_id TEXT,
    discovery_source TEXT,
    course_type TEXT,
    online_course_type TEXT,
    session_count TEXT,
    custom_session_count INTEGER,
    payment_amount INTEGER,
    payment_receipt_file_id TEXT,
    payment_status TEXT,
    payment_review_token TEXT,
    age_group TEXT,
    level TEXT,
    level_status TEXT,
    preferred_schedule TEXT,
    teacher_gender_preference TEXT,
    referral_code TEXT UNIQUE,
    referred_by INTEGER,
    pending_referral_code TEXT,
    free_sessions INTEGER NOT NULL DEFAULT 0,
    successful_referrals INTEGER NOT NULL DEFAULT 0,
    registration_status TEXT NOT NULL DEFAULT 'NEW',
    payment_channel_message_id INTEGER,
    assessment_channel_message_id INTEGER,
    final_channel_message_id INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(referred_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS assessment_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    question_number INTEGER NOT NULL,
    voice_file_id TEXT NOT NULL,
    answer_type TEXT NOT NULL DEFAULT 'voice',
    created_at TEXT NOT NULL,
    UNIQUE(user_id, question_number),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER NOT NULL,
    referred_user_id INTEGER NOT NULL UNIQUE,
    credited INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(referrer_id) REFERENCES users(id),
    FOREIGN KEY(referred_user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS processed_updates (
    update_id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS delivery_steps (
    user_id INTEGER NOT NULL,
    step TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(user_id, step),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id);
CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);
CREATE INDEX IF NOT EXISTS idx_assessment_user ON assessment_answers(user_id);
CREATE INDEX IF NOT EXISTS idx_processed_updates_created ON processed_updates(created_at);
