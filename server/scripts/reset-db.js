import { openDb, resetDb, resolveDbPath } from '../src/db/repository.js';

const dbPath = resolveDbPath(process.env.DB_PATH);
const db = openDb(dbPath);
try {
  const state = resetDb(db);
  console.log(
    `資料庫已重置完成：${dbPath}（空間 ${state.rooms.length} 個、裝置 ${state.devices.length} 個、容量 ${state.house.capacityW}W）`,
  );
} finally {
  db.close();
}
