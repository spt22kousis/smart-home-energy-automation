import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_SQL_DIR = path.resolve(__dirname, '../../db');
const SCHEMA_SQL_PATH = path.join(DB_SQL_DIR, 'schema.sql');
const SEED_SQL_PATH = path.join(DB_SQL_DIR, 'seed.sql');

const SCHEMA_SQL = fs.readFileSync(SCHEMA_SQL_PATH, 'utf8');
const SEED_SQL = fs.readFileSync(SEED_SQL_PATH, 'utf8');

const REPO_ROOT_DIR = path.resolve(__dirname, '../../..');
export const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/smart-home.db');

export function resolveDbPath(rawPath) {
  const trimmed = typeof rawPath === 'string' ? rawPath.trim() : '';
  if (!trimmed) {
    return DEFAULT_DB_PATH;
  }
  if (trimmed === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(REPO_ROOT_DIR, trimmed);
}

function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction was not active
    }
    throw err;
  }
}

export function openDb(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  const tableExists = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'house_state'")
    .get();

  if (!tableExists) {
    db.exec(SCHEMA_SQL);
    runInTransaction(db, () => {
      db.exec(SEED_SQL);
    });
  } else {
    const hasHouseRow = db.prepare('SELECT id FROM house_state WHERE id = 1').get();
    if (!hasHouseRow) {
      runInTransaction(db, () => {
        db.exec(SEED_SQL);
      });
    }
  }

  return db;
}

export function loadState(db) {
  const houseRow = db.prepare('SELECT * FROM house_state WHERE id = 1').get();
  if (!houseRow) {
    throw new Error('資料庫尚未初始化：缺少 house_state 資料');
  }

  const roomRows = db.prepare('SELECT id, name FROM rooms ORDER BY id ASC').all();
  const deviceRows = db
    .prepare(
      `SELECT id, code, name, room_id, type, rated_w, reduced_w, priority,
              thermostatic, auto_on_arrive, state
       FROM devices
       ORDER BY id ASC`,
    )
    .all();
  const notificationRows = db
    .prepare(
      `SELECT id, level, message, device_id, kind, dismissible, seq, time
       FROM notifications
       ORDER BY id ASC`,
    )
    .all();
  const logRows = db
    .prepare(
      `SELECT seq, time, level, message, device_id, usage_before_w, usage_after_w
       FROM logs
       ORDER BY seq ASC`,
    )
    .all();

  return {
    house: {
      capacityW: houseRow.capacity_w,
      warnThresholdPct: houseRow.warn_threshold_pct,
      restoreCapPct: houseRow.restore_cap_pct,
    },
    environment: {
      tempC: houseRow.temp_c,
      home: Boolean(houseRow.home),
    },
    warningActive: Boolean(houseRow.warning_active),
    nextSeq: houseRow.next_seq,
    nextNotificationId: houseRow.next_notification_id,
    rooms: roomRows.map((r) => ({
      id: r.id,
      name: r.name,
    })),
    devices: deviceRows.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      roomId: d.room_id,
      type: d.type,
      ratedW: d.rated_w,
      reducedW: d.reduced_w === null ? null : d.reduced_w,
      priority: d.priority,
      thermostatic: Boolean(d.thermostatic),
      autoOnArrive: Boolean(d.auto_on_arrive),
      state: d.state,
    })),
    notifications: notificationRows.map((n) => ({
      id: n.id,
      level: n.level,
      message: n.message,
      deviceId: n.device_id === null ? null : n.device_id,
      kind: n.kind === null ? null : n.kind,
      dismissible: Boolean(n.dismissible),
      seq: n.seq,
      time: n.time,
    })),
    logs: logRows.map((l) => ({
      seq: l.seq,
      time: l.time,
      level: l.level,
      message: l.message,
      deviceId: l.device_id === null ? null : l.device_id,
      usageBeforeW: l.usage_before_w,
      usageAfterW: l.usage_after_w,
    })),
  };
}

export function saveState(db, state) {
  runInTransaction(db, () => {
    db.exec('DELETE FROM notifications');
    db.exec('DELETE FROM logs');
    db.exec('DELETE FROM devices');
    db.exec('DELETE FROM rooms');
    db.exec('DELETE FROM house_state');

    const insertHouse = db.prepare(
      `INSERT INTO house_state (
        id, capacity_w, warn_threshold_pct, restore_cap_pct,
        temp_c, home, warning_active, next_seq, next_notification_id
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertHouse.run(
      state.house.capacityW,
      state.house.warnThresholdPct,
      state.house.restoreCapPct,
      state.environment.tempC,
      state.environment.home ? 1 : 0,
      state.warningActive ? 1 : 0,
      state.nextSeq,
      state.nextNotificationId,
    );

    const insertRoom = db.prepare('INSERT INTO rooms (id, name) VALUES (?, ?)');
    for (const room of state.rooms) {
      insertRoom.run(room.id, room.name);
    }

    const insertDevice = db.prepare(
      `INSERT INTO devices (
        id, code, name, room_id, type, rated_w, reduced_w,
        priority, thermostatic, auto_on_arrive, state
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const d of state.devices) {
      insertDevice.run(
        d.id,
        d.code,
        d.name,
        d.roomId,
        d.type,
        d.ratedW,
        d.reducedW ?? null,
        d.priority,
        d.thermostatic ? 1 : 0,
        d.autoOnArrive ? 1 : 0,
        d.state,
      );
    }

    const insertNotification = db.prepare(
      `INSERT INTO notifications (
        id, level, message, device_id, kind, dismissible, seq, time
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const n of state.notifications) {
      insertNotification.run(
        n.id,
        n.level,
        n.message,
        n.deviceId ?? null,
        n.kind ?? null,
        n.dismissible ? 1 : 0,
        n.seq,
        n.time,
      );
    }

    const insertLog = db.prepare(
      `INSERT INTO logs (
        seq, time, level, message, device_id, usage_before_w, usage_after_w
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const l of state.logs) {
      insertLog.run(
        l.seq,
        l.time,
        l.level,
        l.message,
        l.deviceId ?? null,
        l.usageBeforeW,
        l.usageAfterW,
      );
    }
  });
}

export function resetDb(db) {
  db.exec(SCHEMA_SQL);
  runInTransaction(db, () => {
    db.exec(SEED_SQL);
  });
  return loadState(db);
}
