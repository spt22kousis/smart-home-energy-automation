import { openDb, resolveDbPath } from './db/repository.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
const dbPath = resolveDbPath(process.env.DB_PATH);

const db = openDb(dbPath);
const app = createApp(db);

const server = app.listen(port, () => {
  console.log(`智慧家庭能源與舒適度自動化系統伺服器已啟動：http://localhost:${port}`);
  console.log(`SQLite 資料庫路徑：${dbPath}`);
});

function shutdown(signal) {
  console.log(`收到 ${signal}，正在關閉伺服器...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // Ignore close error on shutdown
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
