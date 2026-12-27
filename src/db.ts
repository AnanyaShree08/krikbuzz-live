import pg from "pg";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Runs on every start; "IF NOT EXISTS" makes that safe.
export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin'))
    );
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      cycle INT NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS balls (
      match_id TEXT REFERENCES matches(id),
      seq INT NOT NULL,
      cycle INT NOT NULL,
      innings INT NOT NULL,
      over_no INT NOT NULL,
      data JSONB NOT NULL,
      commentary TEXT,
      PRIMARY KEY (match_id, seq)
    );
    CREATE TABLE IF NOT EXISTS predictions (
      user_id INT REFERENCES users(id),
      match_id TEXT REFERENCES matches(id),
      cycle INT NOT NULL,
      innings INT NOT NULL,
      over_no INT NOT NULL,
      bucket TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
      points INT,
      UNIQUE (user_id, match_id, cycle, innings, over_no)
    );
    CREATE TABLE IF NOT EXISTS chat (
      id SERIAL PRIMARY KEY,
      match_id TEXT REFERENCES matches(id),
      user_id INT REFERENCES users(id),
      text TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE predictions ADD COLUMN IF NOT EXISTS actual INT;
    ALTER TABLE predictions ADD COLUMN IF NOT EXISTS voided BOOLEAN NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS predictions_over ON predictions(match_id,cycle,innings,over_no);
    CREATE INDEX IF NOT EXISTS chat_recent ON chat(match_id,id DESC);
    CREATE INDEX IF NOT EXISTS balls_cycle ON balls (match_id, cycle, seq);
    CREATE TABLE IF NOT EXISTS commentary_budget(day DATE PRIMARY KEY, attempts INT NOT NULL);
    CREATE TABLE IF NOT EXISTS commentary_cache (
      outcome TEXT PRIMARY KEY,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      line TEXT,
      model TEXT
    );
    INSERT INTO matches (id, title) VALUES ('demo', 'Demo Match') ON CONFLICT DO NOTHING;
  `);
}
