DELETE FROM notifications;
DELETE FROM logs;
DELETE FROM devices;
DELETE FROM rooms;
DELETE FROM house_state;

INSERT INTO house_state (
  id,
  capacity_w,
  warn_threshold_pct,
  restore_cap_pct,
  temp_c,
  home,
  warning_active,
  next_seq,
  next_notification_id
) VALUES (
  1,
  5000,
  80,
  80,
  25,
  0,
  0,
  1,
  1
);

INSERT INTO rooms (id, name) VALUES
  (1, '廚房'),
  (2, '客廳'),
  (3, '臥室'),
  (4, '車庫');

INSERT INTO devices (
  id,
  code,
  name,
  room_id,
  type,
  rated_w,
  reduced_w,
  priority,
  thermostatic,
  auto_on_arrive,
  state
) VALUES
  (1, 'D1', '冰箱', 1, 'essential', 200, NULL, 1, 0, 0, 'ON'),
  (2, 'D2', '微波爐', 1, 'normal', 1500, NULL, 2, 0, 1, 'OFF'),
  (3, 'D3', '客廳冷氣', 2, 'reducible', 2000, 1000, 3, 1, 1, 'OFF'),
  (4, 'D4', '臥室冷氣', 3, 'reducible', 1500, 700, 3, 1, 1, 'OFF'),
  (5, 'D5', '洗衣機', 4, 'deferrable', 500, NULL, 4, 0, 0, 'OFF'),
  (6, 'D6', '電動車充電器', 4, 'deferrable', 3000, NULL, 5, 0, 0, 'OFF');
