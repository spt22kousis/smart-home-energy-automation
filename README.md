# 智慧家庭能源與舒適度自動化系統

期末專題 Group 15（方宇綸、林佳昱）

模擬一個有用電上限的智慧家庭：即時顯示各裝置與全家用電，用電接近上限時發出警告，新的用電需求會超過上限時，依裝置優先等級自動延後或降載較不重要的裝置，必要時拒絕請求，並把每個決策與理由記錄下來。

## 文件

- [系統規格文件](docs/specification.md)（正式繳交規格：問題與範圍、架構與領域模型、行為規格、測試指南、執行方式）
- [課程專題說明](docs/course-requirements.pdf)
- [專題提案](docs/proposal-group15.pdf)

## 技術棧

- **前端**：React 19（Vite 8、React Router 7）
- **後端**：Node.js（`>= 22.13`）+ Express 5（REST API）
- **資料庫**：Node.js 內建 `node:sqlite`（`DatabaseSync`，免原生 C++ 編譯，附 `server/db/schema.sql` 與 `server/db/seed.sql` 用於初始化與重置）

## 執行方式

### 1. 環境需求

- **Node.js `>= 22.13`**（已於 `v24.2.0` 驗證）與 npm。
- 資料庫使用 Node.js 22.13+ 內建的 `node:sqlite`，**無須安裝 Python 或 C++ 編譯工具**即可執行；後端腳本均已內建 `--disable-warning=ExperimentalWarning` 隱藏實驗模組提示。

```bash
node --version
```

### 2. 安裝相依套件

於專案根目錄執行（使用 npm workspaces 一次安裝 `server` 與 `client` 全部套件）：

```bash
npm install
```

### 3. 環境變數設定（選用）

系統具備完整預設值，無須額外設定即可執行。若需覆寫埠號或資料庫路徑，可透過環境變數指定（參數清單參考 [`.env.example`](.env.example)）：

- `PORT`：後端監聽埠號，預設 `3000`
- `DB_PATH`：SQLite 檔案路徑（支援絕對／相對路徑或 `:memory:`），預設 `server/data/smart-home.db`

### 4. 建置與正式啟動（建議驗收方式）

先建置前端至 `client/dist/`，再啟動整合伺服器（同時提供前端網頁與 `/api/*`）：

```bash
npm run build
npm start
```

啟動後即可於 `http://localhost:3000` 使用完整系統。

### 5. 開發模式（前後端熱重載）

```bash
npm run dev
```

- 前端 Vite 開發伺服器：`http://localhost:5173`（自動將 `/api` proxy 至 `http://localhost:3000`）
- 後端 Express 伺服器：`http://localhost:3000`（`node --watch`）

### 6. 資料庫初始化與重置

- **自動初始化**：首次執行 `npm start` 或 `npm run dev` 時，若 `server/data/smart-home.db` 或資料表不存在，系統會自動執行 `server/db/schema.sql` 與 `server/db/seed.sql` 建立預設資料（4 個空間、6 個裝置、容量 5000W、25°C、不在家、僅冰箱開啟 200W）。
- **CLI 手動重置**：
  ```bash
  npm run db:reset
  ```
- **網頁介面重置**：於模擬控制面板（`/sim`）點擊右上角「**系統重置（回初始狀態）**」按鈕。

### 7. 開啟網頁與測試介面

正式啟動（`npm start`）後開啟瀏覽器（開發模式請將埠號改為 `5173`）：

- **儀表板（主頁）**：`http://localhost:3000/`
- **房間與裝置設定頁**：`http://localhost:3000/settings`
- **模擬控制面板（測試介面，含情境 A–D2 一鍵導覽）**：`http://localhost:3000/sim`

### 8. 執行自動化測試

於專案根目錄執行全部 42 項自動化測試（`server/test/engine.test.js` 30 項單元測試 + `server/test/api.test.js` 12 項 API 整合測試，不需先啟動伺服器）：

```bash
npm test
```
