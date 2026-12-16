PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS house_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  capacity_w INTEGER NOT NULL CHECK (capacity_w BETWEEN 1000 AND 10000),
  warn_threshold_pct INTEGER NOT NULL DEFAULT 80,
  restore_cap_pct INTEGER NOT NULL DEFAULT 80,
  temp_c REAL NOT NULL CHECK (temp_c BETWEEN -10 AND 50),
  home INTEGER NOT NULL DEFAULT 0 CHECK (home IN (0, 1)),
  warning_active INTEGER NOT NULL DEFAULT 0 CHECK (warning_active IN (0, 1)),
  next_seq INTEGER NOT NULL DEFAULT 1,
  next_notification_id INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('essential', 'normal', 'deferrable', 'reducible')),
  rated_w INTEGER NOT NULL CHECK (rated_w > 0),
  reduced_w INTEGER CHECK (reduced_w IS NULL OR (reduced_w > 0 AND reduced_w < rated_w)),
  priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 5),
  thermostatic INTEGER NOT NULL DEFAULT 0 CHECK (thermostatic IN (0, 1)),
  auto_on_arrive INTEGER NOT NULL DEFAULT 0 CHECK (auto_on_arrive IN (0, 1)),
  state TEXT NOT NULL CHECK (state IN ('OFF', 'ON', 'REDUCED', 'DELAYED', 'FAILED'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  level TEXT NOT NULL CHECK (level IN ('INFO', 'WARNING', 'CRITICAL')),
  message TEXT NOT NULL,
  device_id INTEGER,
  kind TEXT,
  dismissible INTEGER NOT NULL DEFAULT 1 CHECK (dismissible IN (0, 1)),
  seq INTEGER NOT NULL,
  time TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS logs (
  seq INTEGER PRIMARY KEY,
  time TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('INFO', 'WARNING', 'CRITICAL')),
  message TEXT NOT NULL,
  device_id INTEGER,
  usage_before_w INTEGER NOT NULL,
  usage_after_w INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_devices_room_id ON devices(room_id);
CREATE INDEX IF NOT EXISTS idx_logs_level_seq ON logs(level, seq DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_seq ON notifications(seq DESC);
