import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

function resolveDbPath(): string {
  if (process.env.DB_PATH) {
    const dir = path.dirname(process.env.DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return process.env.DB_PATH;
  }

  const dataDir = path.resolve(__dirname, '../data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'auction.db');
}

export let db = new Database(resolveDbPath());

// Enable WAL mode for high performance and concurrent reads
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/**
 * Re-opens the database connection (useful for testing persistence across restarts).
 */
export function reconnectDatabase(customPath?: string): void {
  if (db.open) {
    db.close();
  }
  if (customPath) {
    process.env.DB_PATH = customPath;
  }
  db = new Database(resolveDbPath());
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rfqs (
      id TEXT PRIMARY KEY,
      reference_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      pickup_service_date TEXT NOT NULL,
      bid_start_time TEXT NOT NULL,
      initial_bid_close_time TEXT NOT NULL,
      current_bid_close_time TEXT NOT NULL,
      forced_bid_close_time TEXT NOT NULL,
      is_british_auction INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );

    CREATE TABLE IF NOT EXISTS british_auction_configs (
      id TEXT PRIMARY KEY,
      rfq_id TEXT UNIQUE NOT NULL,
      trigger_window_minutes INTEGER NOT NULL,
      extension_duration_minutes INTEGER NOT NULL,
      trigger_type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY,
      rfq_id TEXT NOT NULL,
      carrier_name TEXT NOT NULL,
      freight_charges REAL NOT NULL,
      origin_charges REAL NOT NULL,
      destination_charges REAL NOT NULL,
      total_amount REAL NOT NULL,
      transit_time_days INTEGER NOT NULL,
      validity_of_quote TEXT NOT NULL,
      rank_at_submission TEXT,
      submitted_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      rfq_id TEXT NOT NULL,
      quote_id TEXT,
      event_type TEXT NOT NULL,
      old_close_time TEXT,
      new_close_time TEXT,
      reason TEXT NOT NULL,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE,
      FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_quotes_rfq_total ON quotes(rfq_id, total_amount ASC);
    CREATE INDEX IF NOT EXISTS idx_logs_rfq_created ON activity_logs(rfq_id, created_at DESC);
  `);
}
