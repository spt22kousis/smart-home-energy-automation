# 智慧家庭能源與舒適度自動化系統 — 系統規格文件

> **專題組別**：Group 15（方宇綸、林佳昱）  
> **課程專題**：Smart Home Energy & Comfort Automation System  
> **文件性質**：期末繳交正式規格文件（描述實際實作之系統）

---

## 目錄

1. [Problem & Scope（問題與範圍）](#1-problem--scope問題與範圍)
2. [System Architecture & Domain Model（系統架構與領域模型）](#2-system-architecture--domain-model系統架構與領域模型)
3. [Behavior Specification（行為規格）](#3-behavior-specification行為規格)
4. [Testing Guide（測試指南）](#4-testing-guide測試指南)
5. [How to Run（執行方式）](#5-how-to-run執行方式)

---

## 1. Problem & Scope（問題與範圍）

### 1.1 問題描述

現代家庭中不同電器的耗電功率差異極大，例如冰箱僅約 200W，而微波爐達 1500W、冷氣達 1500W–2000W，電動車充電器更可高達 3000W。當住戶返家後同時啟動冷氣、微波爐，而洗衣機與電動車充電器仍在運轉時，全家總用電量極易超過家庭總電力容量上限，導致總開關跳電、所有電器一併停擺。一般住戶既難以即時掌握各裝置與全家總用電量，也難以在電力吃緊時迅速判斷應該先關閉或調整哪一台裝置。

本系統實作一個具**總用電容量上限**的網頁版智慧家庭模擬平台，解決上述問題的核心作法如下：

- **即時透明呈現用電狀態**：於網頁儀表板即時顯示每個空間、各裝置的狀態與目前功率，以及全家用電佔總容量的比例。
- **高用電主動預警**：當總用電使用率超過 80% 時，立即顯示黃色高用電警告並寫入紀錄。
- **自動化容量協調**：當新開啟請求或容量下修可能導致超載時，依裝置類型、優先等級與室外溫度保護條件，自動延後或降載較低優先裝置，於無法釋放足夠容量時明確拒絕請求或啟動緊急強制關閉，維持總用電不超過上限。
- **完整決策可追蹤**：每一次自動延後、降載、恢復、拒絕或強制關閉皆記錄操作前後用電量與具體理由，呈現於通知區與決策紀錄。

系統的整體設計原則為：在絕不超過電力容量的前提下，優先確保生活必要裝置（如冰箱）持續供電與維持居家舒適度（如冷氣，特別在高溫環境下），將可稍後執行的負載（如洗衣機、電動車充電）延後待電力充裕時自動恢復。

### 1.2 目標使用者

| 使用者角色 | 定位 | 核心需求 |
|---|---|---|
| **一般家庭住戶** | 主要使用者 | 想即時了解家中用電狀況、避免跳電，且不必自行計算瓦數或手動協調電器開關。特別適合總電力容量較小的老舊公寓，或裝有電動車充電器等高功率負載的家庭。 |
| **系統測試者／助教** | 次要使用者 | 透過專屬模擬控制面板（`/sim`）觸發事件、調整環境與容量、製造異常與邊界條件、重現預設情境，並透過決策紀錄與狀態面板驗證系統行為是否符合規格。 |

### 1.3 系統範圍

#### 納入範圍（In Scope）

- **單一智慧家庭模型**：預設包含 4 個空間（廚房、客廳、臥室、車庫）與 6 個裝置（D1–D6），可透過設定頁自由新增、修改與刪除房間及裝置。
- **確定性模擬環境**：所有裝置狀態、室外溫度與居家狀態皆為模擬資料，僅因使用者操作或明確事件而改變。
- **完整電力管理規則與事件回應**：實作規則 **R1–R5**（必要裝置保護、用電警告、開啟請求處理、自動恢復、兩階段超載校正）與事件 **E1–E7**（回家、離家、手動開關、室外溫度變化、裝置故障／修復、容量變更、系統重置）。
- **三大網頁介面**：儀表板（`/`）、房間與裝置設定頁（`/settings`）、模擬控制面板（`/sim`，含情境 A–D2 導覽與一鍵重置）。
- **本地資料庫持久化與自動化測試**：使用 SQLite 保存設定、即時狀態、通知與紀錄，並提供完整引擎單元測試與 REST API 整合測試。

#### 刻意排除項目（Out of Scope）

由於本組為兩人團隊，為確保核心容量管理規則完整、精準且高度可重現，以下項目**刻意排除**：

- **真實硬體控制與 IoT 通訊協定**：不整合實體智慧插座、MQTT、Zigbee 或 Matter 等硬體介面。
- **使用者帳號、登入與權限控制**：系統預設單一家庭操作介面，無多帳號認證與角色權限。
- **原生行動端 App**：僅提供支援桌機與平板寬度的響應式網頁應用。
- **電費與時間電價（TOU）計算**：專注於即時功率（W）容量控制，不涉及電費金額與分時費率。
- **排程與模擬時鐘**：無自動計時器或運轉倒數，裝置不會自行結束運轉（例如洗衣機開啟後會持續運作，直到被手動關閉、因容量延後或觸發其他事件）。
- **室內溫度物理模型**：環境僅追蹤單一數值「室外溫度（°C）」，不模擬空調升降溫物理曲線。
- **多戶住宅、用電預測與機器學習**：不涉及社區電網協調、歷史負載預測或 AI 模型推論。

### 1.4 主要功能一覽

| 編號 | 功能名稱 | 對應介面／模組 | 實際實作內容 |
|---|---|---|---|
| **F1** | 房間與裝置設定 | 設定頁（`/settings`）、`config.js` | 房間新增／改名／刪除（含裝置者禁止刪除）；裝置新增／編輯／刪除，可設定額定功率、降載功率、優先等級（1–5）、類型、溫控與回家自動開啟屬性，非 `OFF` 裝置禁止修改或刪除。 |
| **F2** | 即時用電監控 | 儀表板（`/`）、全頁頂部摘要條 | 顯示目前用電（W）、總容量（W）、使用率（%）與進度條（≤80% 綠色、>80% 黃色，附 80% 警戒線）、各房間裝置卡片與目前功率、居家狀態與室外溫度（含 ≥35°C 高溫保護標示）。前端每 1 秒自動輪詢同步後端狀態。 |
| **F3** | 電力容量管理 | 電力管理引擎（`power.js`） | 實作 R1–R5：必要裝置保護、80% 警告跨越、R3 五步驟開啟／恢復決策、R4 80% 上限自動恢復、R5 兩階段超載校正，全程確保總用電不超過上限。 |
| **F4** | 事件與環境回應 | 事件處理器（`events.js`） | 支援 E1 回家、E2 離家、E3 手動開關、E4 室外溫度變化（28°C 自動開冷氣、35°C 高溫保護與恢復）、E5 裝置故障與修復、E6 容量變更、E7 系統重置。 |
| **F5** | 通知與決策紀錄 | `log.js`、`NotificationsPanel`、`LogList` | 依 `INFO`／`WARNING`／`CRITICAL` 分級記錄每筆決策之時間、序號、原因與決策前後用電量；管理黃色高用電橫幅與可關閉／不可關閉通知（必要裝置故障修復前不可關閉）。 |
| **F6** | 測試／模擬控制面板 | 模擬控制面板（`/sim`）、`scenarios.js` | 一鍵觸發回家／離家、調整室外溫度與容量（含輸入框與快捷按鈕）、對各裝置執行開關／故障／修復、提供情境 A／B／C／D-1／D-2 一鍵載入初始條件與逐步預期結果導覽、完整紀錄等級篩選器與一鍵系統重置。 |

---

## 2. System Architecture & Domain Model（系統架構與領域模型）

### 2.1 技術棧

| 層級 | 技術與版本 | 說明 |
|---|---|---|
| **執行環境** | Node.js `>=22.13`（驗證環境 `v24.2.0`）、npm workspaces | 專案劃分為 `server` 與 `client` 兩個 workspace，全案採用 ESM（`"type": "module"`）。 |
| **前端** | React 19（`^19.0.0`）、React Router 7（`^7.0.0`）、Vite 8（`^8.0.0`） | 單頁應用（SPA）；開發時 Vite 監聽 port `5173` 並將 `/api` 代理至 `http://localhost:3000`；正式環境由後端提供 `client/dist/` 靜態檔。前端**不做任何電力決策**，每秒輪詢 `GET /api/state`（具 `AbortController` 與 epoch 防競態機制），變更請求回應時立即套用回傳的 `state`。 |
| **後端** | Express 5（`^5.1.0`） | 提供 `/api/*` REST API 與統一錯誤處理器；預設監聽 port `3000`。所有變更指令均同步交由電力管理引擎執行，無非同步插隊風險。 |
| **資料庫** | Node.js 內建 `node:sqlite`（`DatabaseSync`） | 採用 Node.js 內建同步 SQLite 模組，**無須編譯原生 C++ 套件**；啟用 `PRAGMA foreign_keys = ON` 與檔案型資料庫 WAL 模式。以 `server/db/schema.sql` 建表、`server/db/seed.sql` 作為唯一初始與重置資料來源。 |
| **測試與開發工具** | Node.js 內建 `node:test` + `node:assert/strict`、`concurrently ^9.1.2` | 免額外測試框架即可執行全部 42 項自動化測試；開發模式透過 `concurrently` 同時啟動前後端。 |

### 2.2 模組分層與職責

| 元件／模組 | 實際檔案路徑 | 職責 |
|---|---|---|
| **前端呈現與狀態同步層** | `client/src/App.jsx`、`client/src/context/SmartHomeContext.jsx`、`client/src/api.js`、`client/src/constants.js` | 管理路由（`/`、`/settings`、`/sim`）、頂部全域用電摘要條、每秒輪詢 `GET /api/state`、封裝 REST 呼叫與呈現操作回饋橫幅。不內嵌任何電力規則。 |
| **前端頁面與元件** | `client/src/pages/{Dashboard,Settings,Simulation}.jsx`、`client/src/components/{PowerGauge,NotificationsPanel,LogList}.jsx`、`client/src/scenarios.js` | 呈現儀表板、房間／裝置 CRUD 設定介面、模擬面板與情境 A–D2 逐步導覽、通知列表與決策紀錄篩選器。 |
| **伺服器與應用程式組裝** | `server/src/server.js`、`server/src/app.js` | 讀取 `PORT` 與 `DB_PATH`，初始化 DB 並掛載 `/api` 路由、未匹配 `/api/*` 的 JSON 404、`client/dist` 靜態檔與 SPA fallback、以及 Express 5 統一錯誤處理器（`INVALID_JSON` 400、`EngineError` 400/404/409、`INTERNAL_ERROR` 500）。 |
| **API 路由層** | `server/src/api/routes.js` | 驗證路徑 ID、JSON body 物件格式與 `/api/logs` 查詢參數；於記憶體維護 `currentState`，同步呼叫引擎 `executeCommand` 並於成功後立即呼叫 `saveState` 持久化，再回傳 `{ ok, message, outcome, data?, state }`。 |
| **電力管理引擎（核心）** | `server/src/engine/{index,power,constants,errors}.js` | 純函式模組（不直接接觸 DB、不含 `await`）。`executeCommand` 執行前先 `structuredClone(state)` 確保錯誤不汙染原狀態；`power.js` 實作功率計算、80% 整數乘積判定、候選排序、R1、R3、R4、R5；`index.js` 另匯出 `buildStateView` 與 `getScenarioCommands`。 |
| **事件處理器** | `server/src/engine/events.js` | 處理 E1 回家、E2 離家、E3 手動開關、E4 室外溫度變更、E5 裝置故障／修復、E6 容量變更，以及關閉通知（`DISMISS_NOTIFICATION`）。所有裝置狀態改變均經由此處與 `power.js`。 |
| **設定服務** | `server/src/engine/config.js` | 處理房間與裝置 CRUD 驗證（名稱、房間存在性、功率與降載範圍、優先等級、必要裝置容量下限、非 `OFF` 狀態鎖定、新增預設 `OFF` 與自動配號）。 |
| **通知與紀錄服務** | `server/src/engine/log.js` | 分配遞增 `seq` 與通知 `id`、寫入 `logs` 與 `notifications`、移除已修復必要裝置的鎖定通知，並於每個指令結束時執行 R2 80% 門檻跨越檢查。 |
| **資料庫持久化層** | `server/src/db/repository.js`、`server/db/{schema.sql,seed.sql}`、`server/scripts/reset-db.js` | 提供 `resolveDbPath`、`openDb`（自動建表與初次 seed）、`loadState`、`saveState`（單一 `BEGIN IMMEDIATE` transaction 同步整份覆寫）、`resetDb`（重跑 `seed.sql`）與 CLI 重置腳本。 |

### 2.3 系統架構與互動圖

#### 系統元件架構圖

```mermaid
flowchart TD
    subgraph Client["前端 SPA（React 19 + Vite 8）"]
        UI["儀表板 / ｜ 設定頁 /settings ｜ 模擬面板 /sim"]
        CTX["SmartHomeContext（每 1 秒輪詢 GET /api/state）"]
        API_C["client/src/api.js"]
        UI --> CTX --> API_C
    end

    subgraph Server["後端伺服器（Node.js + Express 5）"]
        APP["app.js（JSON 解析、錯誤處理、SPA 靜態檔）"]
        ROUTES["api/routes.js（REST 端點與參數驗證）"]
        subgraph Engine["純函式電力管理引擎（server/src/engine/）"]
            EXEC["index.js（executeCommand / structuredClone）"]
            CFG["config.js（房間與裝置 CRUD 驗證）"]
            EVT["events.js（E1–E6 事件與通知關閉）"]
            PWR["power.js（R1、R3、R4、R5 演算法）"]
            LOG["log.js（R2 門檻判定、通知與紀錄）"]
            EXEC --> CFG
            EXEC --> EVT
            EVT --> PWR
            PWR --> LOG
            EVT --> LOG
            EXEC --> LOG
        end
        REPO["db/repository.js（openDb / loadState / saveState / resetDb）"]
    end

    SQLITE[("SQLite 資料庫（node:sqlite）：server/data/smart-home.db")]

    API_C -- "HTTP REST JSON" --> APP --> ROUTES
    ROUTES -- "同步呼叫 executeCommand" --> EXEC
    ROUTES -- "單一 Transaction 同步覆寫" --> REPO --> SQLITE
```

#### 變更指令與狀態同步時序圖

```mermaid
sequenceDiagram
    actor User as 使用者／助教
    participant FE as 前端（SmartHomeContext）
    participant API as Express API（routes.js）
    participant ENG as 電力引擎（executeCommand）
    participant DB as SQLite（repository.js）

    User->>FE: 點擊操作（如開啟裝置、觸發回家）
    FE->>FE: 中止進行中的輪詢並遞增 mutationEpoch
    FE->>API: POST / PUT / DELETE /api/...
    API->>ENG: executeCommand(currentState, command, { now })
    ENG->>ENG: structuredClone(state)
    alt 發生操作錯誤（400 / 404 / 409）
        ENG-->>API: throw EngineError(code, message, httpStatus)
        API-->>FE: HTTP 4xx { ok: false, error: { code, message } }
        FE->>User: 顯示錯誤回饋橫幅（狀態不變）
    else 指令執行成功（含 R3 第 5 步 REJECTED）
        ENG->>ENG: 執行規則與事件處理
        ENG->>ENG: reconcileWarningThreshold（R2 門檻跨越檢查）
        ENG-->>API: { state: nextState, result }
        API->>DB: saveState(db, nextState)（單一 Transaction）
        DB-->>API: COMMIT 完成
        API->>API: 更新記憶體 currentState
        API-->>FE: HTTP 200/201 { ok: true, message, outcome, state }
        FE->>FE: 直接套用回傳 state 立即更新畫面
        FE->>User: 顯示最新狀態、通知、紀錄與操作回饋
    end

    loop 每 1 秒背景輪詢（無進行中變更時）
        FE->>API: GET /api/state
        API-->>FE: HTTP 200 stateView
        FE->>FE: 比對 epoch 未過期後更新畫面
    end
```

### 2.4 領域模型與資料庫結構

#### 實體關聯圖

```mermaid
erDiagram
    HOUSE ||--|| ENVIRONMENT : "一對一（共用 house_state id=1）"
    HOUSE ||--o{ ROOM : "包含"
    ROOM ||--o{ DEVICE : "所屬（ON DELETE RESTRICT）"
    DEVICE |o--o{ NOTIFICATION : "可關聯 0 或 1 個裝置"
    DEVICE |o--o{ LOG_ENTRY : "可關聯 0 或 1 個裝置"

    HOUSE {
        integer id PK "固定為 1"
        integer capacity_w "1000..10000"
        integer warn_threshold_pct "預設 80"
        integer restore_cap_pct "預設 80"
        integer warning_active "0 或 1"
        integer next_seq "下一個紀錄序號"
        integer next_notification_id "下一個通知 ID"
    }

    ENVIRONMENT {
        real temp_c "-10..50"
        integer home "0=不在家, 1=在家"
    }

    ROOM {
        integer id PK
        text name "房間名稱"
    }

    DEVICE {
        integer id PK
        text code UK "如 D1..D6"
        text name "裝置名稱"
        integer room_id FK "所屬房間"
        text type "essential|normal|deferrable|reducible"
        integer rated_w "額定功率 (>0)"
        integer reduced_w "降載功率 (NULL 或 0<r<rated_w)"
        integer priority "1 最高 .. 5 最低"
        integer thermostatic "0 或 1"
        integer auto_on_arrive "0 或 1"
        text state "OFF|ON|REDUCED|DELAYED|FAILED"
    }

    NOTIFICATION {
        integer id PK
        text level "INFO|WARNING|CRITICAL"
        text message "通知訊息"
        integer device_id "可為 NULL"
        text kind "ESSENTIAL_FAILED|DEVICE_FAILED|DECISION_WARNING|DECISION_REJECTED|FORCE_OFF"
        integer dismissible "0 或 1"
        integer seq "對應序號"
        text time "ISO 8601 時間戳"
    }

    LOG_ENTRY {
        integer seq PK "單調遞增序號"
        text time "ISO 8601 時間戳"
        text level "INFO|WARNING|CRITICAL"
        text message "決策理由與細節"
        integer device_id "可為 NULL"
        integer usage_before_w "決策前總用電"
        integer usage_after_w "決策後總用電"
    }
```

#### SQLite 資料表對應說明（`server/db/schema.sql`）

- **`house_state`**：以單列（`id = 1`）合併儲存領域實體 **House**（`capacity_w`、`warn_threshold_pct`、`restore_cap_pct`）、**Environment**（`temp_c`、`home`），以及系統執行狀態欄位（`warning_active`、`next_seq`、`next_notification_id`）。
- **`rooms`**：儲存空間清單（`id`、`name`）。
- **`devices`**：儲存各裝置規格與即時狀態，`room_id` 設有外鍵 `REFERENCES rooms(id) ON DELETE RESTRICT`，並以 `CHECK` 約束保證功率、優先等級、類型與狀態合法。API 檢視另附加計算欄位 `currentPowerW`。
- **`notifications`**：儲存尚未解除的通知項目，依 `seq` 降冪索引（`idx_notifications_seq`）。
- **`logs`**：儲存完整決策與事件紀錄，以 `seq` 為主鍵並建立等級索引（`idx_logs_level_seq`）。

#### 預設種子資料（`server/db/seed.sql`）

系統初次啟動或執行重置（E7）時載入唯一來源 `server/db/seed.sql`：

- **家庭與環境初始狀態**：容量 `5000W`、警告門檻 `80%`、恢復上限 `80%`、室外溫度 `25°C`、居家狀態 `不在家（home: false）`、警告狀態 `false`、`nextSeq: 1`、`nextNotificationId: 1`、通知與紀錄皆為空陣列。
- **預設 4 個空間**：`1: 廚房`、`2: 客廳`、`3: 臥室`、`4: 車庫`。
- **預設 6 個裝置（初始總用電 `200W`，使用率 `4.0%`）**：

| ID | 編號 | 名稱 | 所屬空間 | 類型（程式值） | 額定功率 | 降載功率 | 優先等級 | 溫控 | 回家自動開 | 初始狀態 | 初始功率 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `D1` | 冰箱 | 廚房（1） | 必要（`essential`） | 200W | `null` | 1 | 否 | 否 | `ON` | 200W |
| 2 | `D2` | 微波爐 | 廚房（1） | 一般（`normal`） | 1500W | `null` | 2 | 否 | 是 | `OFF` | 0W |
| 3 | `D3` | 客廳冷氣 | 客廳（2） | 可降載（`reducible`） | 2000W | 1000W | 3 | 是 | 是 | `OFF` | 0W |
| 4 | `D4` | 臥室冷氣 | 臥室（3） | 可降載（`reducible`） | 1500W | 700W | 3 | 是 | 是 | `OFF` | 0W |
| 5 | `D5` | 洗衣機 | 車庫（4） | 可延後（`deferrable`） | 500W | `null` | 4 | 否 | 否 | `OFF` | 0W |
| 6 | `D6` | 電動車充電器 | 車庫（4） | 可延後（`deferrable`） | 3000W | `null` | 5 | 否 | 否 | `OFF` | 0W |

### 2.5 REST API 規格

#### 共通回應結構

- **狀態查詢（`GET /api/state`）**：直接回傳 HTTP `200` 狀態檢視 JSON：
  ```json
  {
    "house": { "capacityW": 5000, "warnThresholdPct": 80, "restoreCapPct": 80 },
    "environment": { "tempC": 25, "home": false },
    "usage": { "currentW": 200, "percent": 4, "warningActive": false },
    "rooms": [{ "id": 1, "name": "廚房" }],
    "devices": [
      {
        "id": 1,
        "code": "D1",
        "name": "冰箱",
        "roomId": 1,
        "type": "essential",
        "ratedW": 200,
        "reducedW": null,
        "priority": 1,
        "thermostatic": false,
        "autoOnArrive": false,
        "state": "ON",
        "currentPowerW": 200
      }
    ],
    "notifications": [],
    "recentLogs": []
  }
  ```
  其中 `notifications` 依 `seq` 降冪（同 `seq` 依 `id` 降冪）排列；`recentLogs` 依 `seq` 降冪取最新 **20 筆**。
- **變更請求成功**：回傳 HTTP `200`（新增資源為 `201`），結構為：
  ```json
  {
    "ok": true,
    "message": "繁體中文結果摘要",
    "outcome": "ON | RESTORED | REDUCED | DELAYED | REJECTED | UNCHANGED | NOOP | OFF | FAILED | DISMISSED | CREATED | UPDATED | DELETED | OK",
    "data": { "...選用附加欄位..." },
    "state": { "...同 GET /api/state..." }
  }
  ```
- **操作錯誤回應**：回傳 HTTP `400`／`404`／`409`（或未預期伺服器異常 `500`），結構統一為：
  ```json
  {
    "ok": false,
    "error": {
      "code": "ERROR_CODE",
      "message": "繁體中文錯誤說明"
    }
  }
  ```
  > **重要區分**：R3 第 5 步因電力容量不足造成的「決策拒絕」屬於正常系統決策而非 HTTP 操作錯誤，因此回傳 **HTTP `200`**，且 `ok: true`、`outcome: "REJECTED"`，同時寫入 `CRITICAL` 紀錄與通知。

#### 端點一覽表

| 方法與路徑 | 請求參數／Body | 成功狀態碼 | 說明與常見錯誤碼 |
|---|---|---|---|
| `GET /api/state` | — | `200` | 取得完整即時狀態、通知與最近 20 筆紀錄。 |
| `GET /api/logs` | Query：`?level=INFO\|WARNING\|CRITICAL\|ALL`、`?limit=<正整數>` | `200` | 回傳 `{ logs }`（依 `seq` 降冪）。參數不合法回 `400 INVALID_QUERY`。 |
| `GET /api/rooms` | — | `200` | 回傳 `{ rooms }`。 |
| `POST /api/rooms` | `{ name }` | `201` | 新增房間（自動去頭尾空白，配發 `max(id)+1`）。空白名稱回 `400 INVALID_ROOM_NAME`。 |
| `PUT /api/rooms/:id` | `{ name }` | `200` | 重新命名房間。ID 非正整數回 `400 INVALID_ID`，不存在回 `404 ROOM_NOT_FOUND`。 |
| `DELETE /api/rooms/:id` | — | `200` | 刪除空房間。若仍有裝置回 `409 ROOM_HAS_DEVICES`。 |
| `GET /api/devices` | — | `200` | 回傳 `{ devices }`（含 `currentPowerW`）。 |
| `POST /api/devices` | `{ name, roomId, type, ratedW, reducedW, priority, thermostatic?, autoOnArrive? }` | `201` | 新增裝置（初始狀態 `OFF`，自動配發 `id` 與 `code = "D"+id`）。設定不合法回 `400`。 |
| `PUT /api/devices/:id` | 同上（未傳欄位沿用原值） | `200` | 更新裝置設定。裝置非 `OFF` 回 `409 DEVICE_NOT_OFF`，設定不合法回 `400`。 |
| `DELETE /api/devices/:id` | — | `200` | 刪除裝置。裝置非 `OFF` 回 `409 DEVICE_NOT_OFF`。 |
| `POST /api/devices/:id/on` | — | `200` | 執行 E3 開啟／恢復全功率請求（R3）。故障裝置回 `409 DEVICE_FAILED`；容量不足拒絕回 `200`（`outcome: "REJECTED"`）。 |
| `POST /api/devices/:id/off` | — | `200` | 執行 E3 手動關閉並跑 R4。必要裝置回 `409 ESSENTIAL_PROTECTED`；故障裝置回 `409 DEVICE_FAILED`。 |
| `POST /api/notifications/:id/dismiss` | — | `200` | 關閉指定通知。不存在回 `404 NOTIFICATION_NOT_FOUND`；必要裝置故障通知回 `409 NOTIFICATION_NOT_DISMISSIBLE`。 |
| `POST /api/sim/arrive` | — | `200` | 觸發 E1 住戶回家。已在家回 `409 ALREADY_HOME`。 |
| `POST /api/sim/leave` | — | `200` | 觸發 E2 住戶離家。已不在家回 `409 ALREADY_AWAY`。 |
| `PUT /api/sim/temperature` | `{ tempC }` | `200` | 觸發 E4 室外溫度變更（`-10`～`50` 有限數值）。越界回 `400 INVALID_TEMPERATURE`。 |
| `PUT /api/sim/capacity` | `{ capacityW }` | `200` | 觸發 E6 容量變更（`1000`～`10000` 整數且 ≥ 必要裝置總額定）。越界回 `400 INVALID_CAPACITY` 或 `400 CAPACITY_BELOW_ESSENTIAL`。 |
| `POST /api/sim/devices/:id/fail` | — | `200` | 觸發 E5 模擬裝置故障。已故障回 `409 ALREADY_FAILED`。 |
| `POST /api/sim/devices/:id/repair` | — | `200` | 觸發 E5 模擬裝置修復。未故障回 `409 DEVICE_NOT_FAILED`。 |
| `POST /api/sim/scenarios/:name` | `:name` ∈ `A, B, C, D1, D2`（不分大小寫） | `200` | 先驗證情境名稱，再重置資料庫並依序套用該情境的初始條件步驟。未知情境回 `404 SCENARIO_NOT_FOUND`（不重置現有狀態）。 |
| `POST /api/sim/reset` | — | `200` | 觸發 E7 重置資料庫回 `seed.sql` 初始狀態。 |
| 其他未匹配 `/api/*` | — | — | 一律回傳 JSON `404 NOT_FOUND`（不會回傳 SPA HTML）。 |

---

## 3. Behavior Specification（行為規格）

本章節定義所有可觀察且可驗證的系統行為，確保第三方或助教可明確判定實作是否正確。

### 3.1 名詞與公式定義

| 名詞／符號 | 精確定義 |
|---|---|
| **裝置目前功率** `currentPowerW(d)` | 若 `d.state === 'ON'` 為 `d.ratedW`；若 `d.state === 'REDUCED'` 為 `d.reducedW`；若為 `OFF`、`DELAYED`、`FAILED` 皆為 `0`。 |
| **目前總用電** `currentW` | 全家所有裝置 `currentPowerW(d)` 之總和：`Σ currentPowerW(d)`。 |
| **使用率顯示值** `percent` | `Math.round((currentW * 1000) / capacityW) / 10`（四捨五入至小數點後一位；容量 `<= 0` 時回傳 `0`）。 |
| **高用電警告條件（R2）** | 採用**整數乘積判定**避免浮點數誤差：`currentW * 100 > capacityW * warnThresholdPct`（預設 `warnThresholdPct = 80`）。剛好 80.0%（如 `4000W / 5000W`）**不觸發**警告；`4001W / 5000W` 才觸發。 |
| **自動恢復上限條件（R4）** | 同樣採**整數乘積判定**：`(currentW + needW) * 100 <= capacityW * restoreCapPct`（預設 `restoreCapPct = 80`）。剛好 80.0% **允許**恢復（如容量 `3333W` 時上限為 `2666.4W`，`2666W` 滿足 `266600 <= 266640` 允許恢復，`2667W` 不允許）。 |
| **優先等級與「低於 X」** | `priority` 為 `1`（最高）至 `5`（最低）的整數。「裝置 d 比裝置 X 低優先」嚴格定義為 `d.priority > X.priority`。 |
| **高溫保護判定** | `isHighTempProtected(state, d)` 為真若且唯若 `tempC >= 35` 且 `d.thermostatic === true` 且 `d.type === 'reducible'`。 |
| **必要裝置總額定功率** | `essentialTotalW` = 所有 `d.type === 'essential'` 裝置的 `ratedW` 總和，**不論裝置目前狀態為 `ON`、`OFF` 或 `FAILED`**（DEC-4）。 |
| **R3 候選裝置集合** | 針對目標裝置 `X`，所有滿足下列全部條件的裝置 `d`：<br>1. `d.id !== X.id`<br>2. `d.type !== 'essential'`（R1 必要裝置永不為候選）<br>3. `d.priority > X.priority`（**同時適用於可延後與可降載裝置**，DEC-1）<br>4. `d.state === 'ON'`<br>5. `d.type === 'deferrable'`（動作 `DELAY`，可釋放 `d.ratedW`），或 `d.type === 'reducible'` 且 `!isHighTempProtected(state, d)`（動作 `REDUCE`，可釋放 `d.ratedW - d.reducedW`）。一般裝置（`normal`）永不為候選。 |
| **候選釋放排序（R3 與 R5 第一階段）** | 依序比較三鍵：<br>1. `priority` **由大到小**（優先等級由低到高）<br>2. `releasableW` **由大到小**（同等級時可釋放功率多者先）<br>3. `id` **由小到大**（前兩項皆相同時依裝置 ID 升冪，確保確定性，DEC-2） |

### 3.2 裝置狀態與狀態轉換

#### 裝置 5 種狀態定義

| 狀態 | 介面顯示 | 適用裝置類型 | 目前功率 | 意義 |
|---|---|---|---|---|
| `OFF` | 已關閉 | 全部類型 | `0W` | 裝置未啟動。 |
| `ON` | 開啟中 | 全部類型 | `ratedW` | 裝置以全功率運轉中。 |
| `REDUCED` | 降載中 | 僅 `reducible` | `reducedW` | 可降載裝置以降載功率運轉（由自身降載開啟、R3 讓位或 R5 第一階段產生）。 |
| `DELAYED` | 已延後 | 僅 `deferrable` | `0W` | 使用者要求開啟但因容量不足暫緩，或因 R3 讓位／R5 第一階段被暫緩等待恢復。 |
| `FAILED` | 故障 | 全部類型 | `0W` | 裝置模擬故障，無法耗電亦無法開啟或關閉，僅可經修復回到 `OFF`。 |

#### 裝置狀態轉換圖

```mermaid
stateDiagram-v2
    [*] --> OFF: 新增裝置 / 修復後
    [*] --> ON: 預設種子 D1 冰箱

    OFF --> ON: R3 步驟 1 或 2（容量足夠）
    OFF --> REDUCED: R3 步驟 3（可降載，全功率放不下但降載放得下）
    OFF --> DELAYED: R3 步驟 4（可延後，容量不足）

    ON --> REDUCED: R3 讓位 或 R5 第一階段（可降載）
    ON --> DELAYED: R3 讓位 或 R5 第一階段（可延後）
    ON --> OFF: E3 手動關閉 / E2 離家 / R5 第二階段強制關閉

    REDUCED --> ON: R4 自動恢復 / 手動或 35°C 恢復全功率（R3 步驟 1 或 2）
    REDUCED --> OFF: E3 手動關閉 / E2 離家 / R5 第二階段強制關閉

    DELAYED --> ON: R4 自動恢復 / 手動重試開啟（R3 步驟 1 或 2）
    DELAYED --> OFF: E3 手動關閉

    OFF --> FAILED: E5 模擬故障
    ON --> FAILED: E5 模擬故障
    REDUCED --> FAILED: E5 模擬故障
    DELAYED --> FAILED: E5 模擬故障
    FAILED --> OFF: E5 模擬修復（唯一離開 FAILED 的路徑）
```

#### 完整狀態轉換表與 FAILED 狀態保護

| 目前狀態 | 下一狀態 | 觸發條件 | 限制與保護說明 |
|---|---|---|---|
| `OFF` | `ON` | R3 步驟 1 或 2 成功 | 包含一般、可降載、可延後與必要裝置（DEC-16）。 |
| `OFF` | `REDUCED` | R3 步驟 3（僅 `reducible`） | 若剩餘容量已足夠 `reducedW`，不釋放任何其他裝置。 |
| `OFF` | `DELAYED` | R3 步驟 4（僅 `deferrable`） | 不影響任何其他裝置。 |
| `ON` | `REDUCED` | R3 讓位給較高優先，或 R5 第一階段 | 僅 `reducible`，且 `tempC >= 35` 時溫控裝置受高溫保護排除。 |
| `ON` | `DELAYED` | R3 讓位給較高優先，或 R5 第一階段 | 僅 `deferrable`。 |
| `REDUCED` | `ON` | R4 恢復、手動開啟請求（DEC-3）、或溫度跨越 35°C 恢復請求（E4） | R4 受 80% 上限限制；R3 恢復請求受 100% 容量限制且可請較低優先讓位。 |
| `DELAYED` | `ON` | R4 恢復，或手動重新開啟請求（DEC-3） | R4 受 80% 上限限制；手動重試走 R3（100% 容量）。 |
| `ON`／`REDUCED` | `OFF` | E3 手動關閉、E2 離家（一般與可降載）、R5 第二階段強制關閉 | 必要裝置不受此限（R1）。 |
| `DELAYED` | `OFF` | E3 手動關閉 | E2 離家與 R5 第二階段**不關閉** `DELAYED` 裝置。 |
| 任一非 `FAILED` 狀態（含 `OFF`） | `FAILED` | E5 模擬故障（DEC-13） | 若已為 `FAILED` 回 `409 ALREADY_FAILED`。 |
| `FAILED` | `OFF` | **僅限 E5 模擬修復** | **FAILED 保護**：修復後為 `OFF` 不會自動開啟；E2 離家不得將 `FAILED` 改為 `OFF`；E3 手動開啟或關閉 `FAILED` 裝置一律回 `409 DEVICE_FAILED`；對非 `FAILED` 裝置執行修復回 `409 DEVICE_NOT_FAILED`。 |

### 3.3 電力管理規則（R1–R5）

#### R1：必要裝置保護

1. 必要裝置（`type === 'essential'`，優先等級必為 `1`）**不會**被系統延後、降載、離家關閉或 R5 強制關閉。
2. 使用者不可手動關閉必要裝置，呼叫 `POST /api/devices/:id/off` 回傳 `409 ESSENTIAL_PROTECTED`（「必要裝置不可手動關閉」）。
3. 唯有模擬故障（E5）能使必要裝置停止供電（進入 `FAILED`）。
4. 新增或修復後的必要裝置處於 `OFF` 狀態（DEC-13、DEC-15）；對其發出開啟請求時照 **R3** 處理（因其等級為 1，可使所有較低優先的可延後／可降載候選讓位），若所有可釋放容量仍不足以啟動（例如多台一般裝置已佔滿容量），則依 R3 第 5 步拒絕並發 `CRITICAL` 通知（DEC-16）。

#### R2：用電警告（門檻跨越判定）

1. 系統於**每一個指令執行結束時**（`executeCommand` 尾端 `reconcileWarningThreshold`），比較該指令執行前的 `prevWarningActive` 與執行結束後的 `nextWarningActive = (currentW * 100 > capacityW * 80)`（DEC-5）。
2. **`false → true`（跨越上升）**：更新 `warningActive = true`，寫入 **1 筆** `WARNING` 紀錄（`deviceId: null`，附指令前後總用電與百分比）；前端將用電進度條改為黃色並顯示高用電警告橫幅。
3. **`true → false`（跨越下降）**：更新 `warningActive = false`，寫入 **1 筆** `INFO` 紀錄（`deviceId: null`）；前端移除高用電警告橫幅並恢復綠色進度條。
4. **未跨越（`false → false` 或 `true → true`）**：不寫入新的 R2 紀錄。單一事件（如回家 E1）包含多個子開啟請求時，僅於整個指令結束後結算一次，不會重複記多筆 R2 警告。

#### R3：開啟請求與恢復全功率請求演算法

當目標裝置 `X` 收到開啟請求時，先依 `X.state` 分流（DEC-3）：

- 若 `X.state === 'FAILED'` → 拋 `409 DEVICE_FAILED`（「裝置故障中，無法開啟」），不改狀態、不記 log。
- 若 `X.state === 'ON'` → 不動作，回 `200`（`outcome: 'NOOP'`），不記 log。
- 若 `X.state === 'DELAYED'` → 以 `isRestoreFull = false`、`wasDelayed = true`、`needFullW = X.ratedW` 重新執行下列演算法。
- 若 `X.state === 'REDUCED'` → 視為**恢復全功率請求**（`isRestoreFull = true`、`needFullW = X.ratedW - X.reducedW`），**僅執行步驟 1、2、5**。
- 若 `X.state === 'OFF'` → 一般開啟請求（`isRestoreFull = false`、`needFullW = X.ratedW`），依序執行步驟 1～5。

定義：`beforeW = currentW`、`remainingW = capacityW - beforeW`、`candidates = getCandidatesForR3(state, X)`（已依 DEC-1 與 DEC-2 排序）、`totalReleasableW = Σ c.releasableW`。

1. **步驟 1（直接足夠）**：若 `needFullW <= remainingW`，將 `X` 設為 `ON`，寫入 `INFO` 紀錄，回傳 `outcome = isRestoreFull ? 'RESTORED' : 'ON'`。
2. **步驟 2（釋放較低優先候選後足夠全功率）**：若 `needFullW <= remainingW + totalReleasableW`，依 `candidates` 順序逐一選取候選裝置累加 `releasedW`，**一旦 `remainingW + releasedW >= needFullW` 立即停止選取**。將選取之可延後裝置改為 `DELAYED`、可降載裝置改為 `REDUCED`，對每個被調整裝置寫入 `WARNING` 紀錄並產生可關閉通知（`kind: 'DECISION_WARNING'`）；接著將 `X` 設為 `ON` 並寫入 `INFO` 紀錄，回傳 `outcome = isRestoreFull ? 'RESTORED' : 'ON'`。
3. **步驟 3（可降載裝置以降載模式啟動）**：僅在 `!isRestoreFull && X.type === 'reducible'` 時檢查。若 `X.reducedW <= remainingW + totalReleasableW`，依相同候選順序僅選取至 `remainingW + releasedW >= X.reducedW` 立即停止（**若 `remainingW >= X.reducedW`，選取 0 個候選，絕不多餘延後或降載其他裝置**）。套用被選候選（各自記 `WARNING` + 通知）後，將 `X` 設為 `REDUCED`，依 DEC-9 寫入 `WARNING` 紀錄與可關閉黃色通知，回傳 `outcome = 'REDUCED'`。
4. **步驟 4（可延後裝置進入／維持延後）**：僅在 `!isRestoreFull && X.type === 'deferrable'` 時執行。**不變更任何其他裝置**，將 `X` 設為 `DELAYED`：
   - 若 `wasDelayed === false`（由 `OFF` 進入）：依 DEC-9 寫入 `WARNING` 紀錄與可關閉黃色通知。
   - 若 `wasDelayed === true`（原已 `DELAYED` 重試仍不足）：依 DEC-3 僅寫入 `INFO` 紀錄，不重複發通知。
   - 回傳 `outcome = 'DELAYED'`。
5. **步驟 5（無法滿足）**：**`X` 與所有其他裝置皆維持原狀**。
   - 若 `isRestoreFull === true`：維持 `REDUCED`，僅寫入 `INFO` 紀錄、**不產生通知**，回傳 `outcome = 'UNCHANGED'`。
   - 若 `isRestoreFull === false`（一般裝置、必要裝置 DEC-16、連降載功率都放不下的可降載裝置）：拒絕請求，依 DEC-8 寫入 `CRITICAL` 紀錄與可關閉紅色通知（`kind: 'DECISION_REJECTED'`），回傳 HTTP `200`、`outcome = 'REJECTED'`。

> **交易性與多請求順序**：引擎先判斷條件成立才套用候選變更，且開頭以 `structuredClone` 隔離狀態，因此請求最終被拒絕或延後時絕無副作用。當單一事件同時產生多個請求（如 E1 回家、E4 自動開冷氣／高溫恢復）時，一律依 `priority` 由小到大、同級依 `id` 由小到大逐一執行，後續請求以前一個請求套用後的最新狀態計算。

#### R4：自動恢復規則

1. **觸發時機**：於 **E2 離家**、**E3 手動關閉**、**E5 模擬故障**、**E6 容量調高** 之後一律執行一次（即使操作前後總用電未實質減少，如關閉 `DELAYED` 裝置或對 `OFF` 裝置設故障，仍照規則執行，DEC-12）。
2. **檢查順序**：篩選所有狀態為 `DELAYED` 或 `REDUCED` 的裝置，依 `priority` 由小到大、同級依 `id` 由小到大排序。
3. **逐一判定**：對每個裝置計算 `needW = (state === 'DELAYED' ? ratedW : ratedW - reducedW)`。若 `(currentW + needW) * 100 <= capacityW * 80`（80% 整數乘積判定），立即將裝置恢復為 `ON` 並寫入 `INFO` 紀錄（含恢復前後用電）；若超過 80% 上限則**跳過**，繼續檢查下一個較低優先裝置。
4. **設計理由**：恢復門檻設於 80% 而非 100%，避免剛恢復就跨越 80% 警告線或立即引發再次卸載。

#### R5：兩階段超載校正

僅於 **E6 容量調低且調低後 `currentW > capacityW`** 時觸發。調低但未超載不觸發 R5；R5 執行完畢後**不**接著執行 R4（DEC-10）。

- **第一階段（延後或降載非必要裝置）**：
  - 候選集合：所有 `type !== 'essential'` 且 `state === 'ON'` 的可延後裝置（`DELAY`，釋放 `ratedW`）與未受高溫保護（`!isHighTempProtected`）之可降載裝置（`REDUCE`，釋放 `ratedW - reducedW`）。
  - 排序同 R3（`priority` 降冪 → `releasableW` 降冪 → `id` 升冪）。
  - 逐一執行延後或降載，每步寫入 `WARNING` 紀錄與可關閉通知（`DECISION_WARNING`）；一旦 `currentW <= capacityW` 立即停止。
- **第二階段（強制關閉非必要耗電裝置）**：
  - 若第一階段結束後仍 `currentW > capacityW`，篩選所有 `type !== 'essential'` 且目前實際耗電（`state === 'ON' || state === 'REDUCED'`）的裝置（**排除 `DELAYED`、`FAILED` 與 `OFF`，但包含 ≥35°C 的溫控裝置以確保不超載跳電**）。
  - 排序：`priority` **由大到小** → 目前實際功率 `currentPowerW` **由大到小** → `id` **由小到大**。
  - 逐一將裝置強制轉為 `OFF`，每步寫入 `CRITICAL` 紀錄與可關閉紅色通知（`kind: 'FORCE_OFF'`）；一旦 `currentW <= capacityW` 立即停止。

### 3.4 事件回應規格（E1–E7）

| 編號 | 事件與 API | 精確行為 |
|---|---|---|
| **E1** | 住戶回家<br>`POST /api/sim/arrive` | 1. 若 `home === true`，回 `409 ALREADY_HOME`，狀態不變（DEC-7）。<br>2. 設 `home = true`，記 `INFO`（「觸發回家事件」）。<br>3. 篩選所有 `autoOnArrive === true && state === 'OFF'` 裝置，依 `priority` 升冪、`id` 升冪逐一執行 R3。<br>4. 指令結尾執行 R2 跨越檢查（DEC-5）。 |
| **E2** | 住戶離家<br>`POST /api/sim/leave` | 1. 若 `home === false`，回 `409 ALREADY_AWAY`，狀態不變（DEC-7）。<br>2. 設 `home = false`，記 `INFO`（「觸發離家事件」）。<br>3. 篩選 `(type === 'normal' || type === 'reducible') && state !== 'OFF' && state !== 'FAILED'` 裝置，依 `id` 升冪逐一設為 `OFF` 並記 `INFO`（必要、可延後與 `FAILED` 裝置維持不變）。<br>4. 執行 R4 自動恢復（DEC-12）。<br>5. 結尾執行 R2。 |
| **E3** | 手動開關<br>`POST /api/devices/:id/on`<br>`POST /api/devices/:id/off` | **開啟**：依 R3 處理（`FAILED` 回 `409 DEVICE_FAILED`；`ON` 回 `200 NOOP`；`DELAYED`/`REDUCED` 依 DEC-3 處理），結尾執行 R2。<br>**關閉**：必要裝置回 `409 ESSENTIAL_PROTECTED`；`FAILED` 回 `409 DEVICE_FAILED`；已 `OFF` 回 `200 NOOP`；否則設為 `OFF`、記 `INFO`、執行 R4（DEC-12），結尾執行 R2。 |
| **E4** | 室外溫度變更<br>`PUT /api/sim/temperature` | 1. 驗證 `tempC` 為有限數值且 `-10 <= tempC <= 50`（否則 `400 INVALID_TEMPERATURE`）。<br>2. 記錄 `oldTempC`，更新 `tempC`，記 `INFO`。<br>3. **自動開冷氣（先執行，DEC-6）**：若 `home === true && oldTempC < 28 && tempC >= 28`，對所有 `thermostatic === true && state === 'OFF'` 裝置依 `priority` 升冪、`id` 升冪逐一執行 R3。僅在跨越 28°C 瞬間觸發；溫度維持 ≥28°C 時手動關掉的冷氣不會被重新開啟。<br>4. **高溫恢復（後執行，DEC-6 & DEC-11）**：若 `oldTempC < 35 && tempC >= 35`（**不限是否在家**），對所有 `thermostatic === true && state === 'REDUCED'` 裝置依 `priority` 升冪、`id` 升冪逐一執行 R3 恢復全功率請求。<br>5. 只要 `tempC >= 35`，溫控可降載裝置即受高溫保護（不列入 R3 與 R5 第一階段候選）。結尾執行 R2。 |
| **E5** | 裝置故障／修復<br>`POST /api/sim/devices/:id/fail`<br>`POST /api/sim/devices/:id/repair` | **故障**：若已為 `FAILED` 回 `409 ALREADY_FAILED`；否則由任一非 `FAILED` 狀態（含 `OFF`，DEC-13）改為 `FAILED`（功率歸 0）、寫入 `CRITICAL` 紀錄與通知（必要裝置 `kind: 'ESSENTIAL_FAILED'`, `dismissible: false`；非必要裝置 `kind: 'DEVICE_FAILED'`, `dismissible: true`），接著執行 R4（DEC-12）與 R2。<br>**修復**：若非 `FAILED` 回 `409 DEVICE_NOT_FAILED`；改為 `OFF`（**不會自動開啟**，含必要裝置，DEC-13）；若為必要裝置自動移除該裝置之 `ESSENTIAL_FAILED` 通知（DEC-14）；記 `INFO` 與 R2。 |
| **E6** | 容量變更<br>`PUT /api/sim/capacity` | 1. 驗證 `capacityW` 為整數且 `1000 <= capacityW <= 10000`（否則 `400 INVALID_CAPACITY`），且 `capacityW >= essentialTotalW`（否則 `400 CAPACITY_BELOW_ESSENTIAL`，DEC-4）。<br>2. 更新 `capacityW` 並記 `INFO`。<br>3. 若 `capacityW < oldCapacityW` 且 `currentW > capacityW` → 執行 R5（不接 R4，DEC-10）；若未超載則不調整裝置。<br>4. 若 `capacityW > oldCapacityW` → 執行 R4。<br>5. 結尾執行 R2（例如降容後雖未超載但使用率跨過 80% 仍會記 WARNING）。 |
| **E7** | 系統重置<br>`POST /api/sim/reset` | 重新執行 `server/db/seed.sql`，完整還原至 §2.4 預設資料與初始狀態，通知與決策紀錄清空。 |

### 3.5 例外處理與資料驗證

本系統嚴格區分「**操作／輸入錯誤（HTTP 4xx）**」與「**電力容量決策拒絕（HTTP 200 `REJECTED`）**」（DEC-8）：

- **操作／輸入錯誤**：立即中止，回傳 HTTP `400`／`404`／`409` 與 `{ ok: false, error: { code, message } }`，**不修改系統狀態、不寫入決策紀錄、不產生通知**。
- **容量決策拒絕**：屬於正常電力決策，回傳 HTTP `200`、`outcome: "REJECTED"`，寫入 `CRITICAL` 紀錄並產生可關閉通知。

| 情境分類 | 觸發條件 | HTTP 狀態碼 | 錯誤碼（`error.code`） | 實際錯誤訊息／回應 | 狀態與紀錄影響 |
|---|---|---|---|---|---|
| **請求格式** | Body 非合法 JSON | `400` | `INVALID_JSON` | 請求格式錯誤，請提供合法的 JSON 內容 | 不變、不記 log |
| **請求格式** | Body 非 JSON 物件（如陣列） | `400` | `INVALID_BODY` | 請求內容必須為 JSON 物件 | 不變、不記 log |
| **路徑／參數** | ID 非正整數 | `400` | `INVALID_ID` | 無效的房間編號／裝置編號／通知編號 | 不變、不記 log |
| **查詢參數** | `/api/logs` 的 `level` 或 `limit` 不合法 | `400` | `INVALID_QUERY` | `level` 須為 INFO/WARNING/CRITICAL 或 `limit` 須為正整數 | 不變、不記 log |
| **溫度範圍** | `tempC` 非有限數或超出 `[-10, 50]` | `400` | `INVALID_TEMPERATURE` | 室外溫度必須介於 -10°C 至 50°C 之間 | 不變、不記 log |
| **容量範圍** | `capacityW` 非整數或超出 `[1000, 10000]` | `400` | `INVALID_CAPACITY` | 用電容量必須為 1000W 至 10000W 之間的整數 | 不變、不記 log |
| **必要容量下限** | 容量 < 必要裝置總額定，或新增／修改必要裝置使總額定 > 容量（DEC-4） | `400` | `CAPACITY_BELOW_ESSENTIAL` | 「用電容量不得低於必要裝置總額定功率（…W）」／「必要裝置總額定功率（…W）超過目前用電容量（…W）」 | 不變、不記 log |
| **房間設定** | 房間名稱為空或僅含空白 | `400` | `INVALID_ROOM_NAME` | 房間名稱不可為空 | 不變、不記 log |
| **裝置設定** | 名稱空白、房間不存在、類型不合法、`ratedW <= 0`、可降載 `reducedW <= 0` 或 `>= ratedW`、優先不在 `1..5`、必要裝置優先 `!= 1`、布林欄位型別錯 | `400` | `INVALID_DEVICE_NAME` / `INVALID_ROOM_ID` / `INVALID_DEVICE_TYPE` / `INVALID_RATED_W` / `INVALID_REDUCED_W` / `INVALID_PRIORITY` / `INVALID_ESSENTIAL_PRIORITY` / `INVALID_THERMOSTATIC` / `INVALID_AUTO_ON_ARRIVE` | 對應欄位繁體中文驗證訊息 | 不變、不記 log |
| **資源不存在** | 房間／裝置／通知／情境／API 路徑不存在 | `404` | `ROOM_NOT_FOUND` / `DEVICE_NOT_FOUND` / `NOTIFICATION_NOT_FOUND` / `SCENARIO_NOT_FOUND` / `NOT_FOUND` | 找不到指定房間／裝置／通知／情境／API 端點 | 不變、不記 log |
| **必要裝置保護** | 手動關閉必要裝置（R1） | `409` | `ESSENTIAL_PROTECTED` | 必要裝置不可手動關閉 | 不變、不記 log |
| **故障裝置操作** | 對 `FAILED` 裝置手動開啟或關閉 | `409` | `DEVICE_FAILED` | 「裝置故障中，無法開啟」／「裝置故障中，請先修復裝置」 | 不變、不記 log |
| **故障／修復狀態衝突** | 對已 `FAILED` 設故障；對非 `FAILED` 修復 | `409` | `ALREADY_FAILED` / `DEVICE_NOT_FAILED` | 裝置已在故障狀態／裝置目前未故障，無需修復 | 不變、不記 log |
| **重複居家事件** | 已在家再回家；已不在家再離家（DEC-7） | `409` | `ALREADY_HOME` / `ALREADY_AWAY` | 目前已經在家／目前已經不在家 | 不變、不記 log |
| **通知不可關閉** | 嘗試關閉必要裝置故障通知（DEC-14） | `409` | `NOTIFICATION_NOT_DISMISSIBLE` | 此通知不可關閉，必要裝置修復後將自動解除 | 不變、不記 log |
| **運作中裝置鎖定** | 修改或刪除 `state !== 'OFF'` 的裝置 | `409` | `DEVICE_NOT_OFF` | 只能修改／刪除已關閉（OFF）的裝置，請先關閉裝置 | 不變、不記 log |
| **非空房間刪除** | 刪除仍有裝置的房間 | `409` | `ROOM_HAS_DEVICES` | 該房間仍有裝置，無法刪除 | 不變、不記 log |
| **容量決策拒絕** | R3 第 5 步非恢復全功率請求因容量不足被拒 | **`200`** | —（`outcome: "REJECTED"`） | 容量不足，拒絕開啟… | 裝置不變；**記 `CRITICAL` log＋發可關閉通知** |

> **補充說明（裝置設定細節）**：非可降載裝置（`essential`、`normal`、`deferrable`）於新增或更新時，`reducedW` 一律正規化存為 `null`；新增裝置初始狀態一律為 `OFF`（DEC-15），自動配發 `id = max(id) + 1` 與 `code = "D" + id`。

### 3.6 通知生命週期與決策紀錄格式

#### 等級與顯示規則（含 DEC-9、DEC-14）

| 等級 | 觸發來源 | 紀錄（`logs`） | 通知／介面呈現 | 解除方式 |
|---|---|---|---|---|
| `INFO` | 裝置開啟／關閉／恢復（R4 與 R3 恢復成功）、事件觸發（回家／離家／溫度／容量／修復）、R2 警告解除、`DELAYED` 重試仍延後、高溫／手動恢復全功率被拒 | 寫入紀錄 | 僅顯示於決策紀錄，不產生通知 | — |
| `WARNING` | R2 使用率跨越超過 80% | 寫入紀錄（`deviceId: null`） | 儀表板與模擬面板顯示黃色**高用電警告橫幅**（由 `usage.warningActive` 驅動，非個別通知項目） | 使用率降回 ≤80% 自動消失 |
| `WARNING` | R3／R5 第一階段延後或降載其他裝置；R3 步驟 3 自身降載啟動；R3 步驟 4 由 `OFF` 自身延後（DEC-9） | 寫入紀錄 | 產生黃色通知項目（`kind: 'DECISION_WARNING'`, `dismissible: true`） | 使用者點擊關閉通知，或系統重置 |
| `CRITICAL` | R3 步驟 5 拒絕開啟（`DECISION_REJECTED`）、非必要裝置故障（`DEVICE_FAILED`）、R5 第二階段強制關閉（`FORCE_OFF`） | 寫入紀錄 | 產生紅色通知項目（`dismissible: true`），關閉前持續顯示 | 使用者點擊關閉通知，或系統重置 |
| `CRITICAL` | 必要裝置故障（`ESSENTIAL_FAILED`） | 寫入紀錄 | 產生紅色鎖定通知項目（`dismissible: false`），畫面標示「必要裝置故障，修復後自動解除」 | 不可手動關閉（呼叫 dismiss 回 `409`）；**修復該裝置時自動移除**，或系統重置 |

#### 紀錄資料結構與訊息範例

每筆 `LogEntry` 均包含：`seq`（單調遞增整數序號）、`time`（ISO 8601 時間字串）、`level`、`message`、`deviceId`（裝置 ID 或 `null`）、`usageBeforeW`、`usageAfterW`。實際訊息範例：

- 讓位降載：`為啟動微波爐（1500W），客廳冷氣已降載至 1000W（優先等級 3）。用電 3700W → 4200W`
- 讓位延後：`為啟動微波爐（1500W），電動車充電器已延後（優先等級 5）。用電 3700W → 2200W`
- 自身降載：`容量不足以全功率啟動，臥室冷氣已以降載模式開啟（700W）。用電 4200W → 4900W`
- 拒絕開啟：`容量不足，拒絕開啟微波爐（需求 1500W，目前用電 3700W / 5000W）`
- 超載強制關閉：`超載強制關閉：容量降至 1000W 仍超載，已強制關閉客廳冷氣（原功率 1000W，優先等級 3）。用電 3400W → 2400W`
- 高用電警告：`高用電警告：目前用電率超過 80%（4900W / 5000W，98%）`

### 3.7 邊界規格決策總表（DEC-1 ～ DEC-16）

本表彙整所有細部邊界規格決策，已全數落實於引擎程式碼與自動化測試：

| 編號 | 邊界問題 | 系統定案規格 |
|---|---|---|
| **DEC-1** | R3 候選「比 X 低優先」是否適用可降載裝置？ | **是**。可延後與可降載候選皆須嚴格滿足 `d.priority > X.priority`。 |
| **DEC-2** | 候選裝置同等級且可釋放功率相同時如何排序？ | 再依裝置 `id` **由小到大**，確保結果固定可重現。 |
| **DEC-3** | 對 `ON`／`DELAYED`／`REDUCED` 裝置送開啟請求？ | `ON` → `NOOP` 不記 log；`DELAYED` → 重跑 R3（仍不足則維持 `DELAYED` 僅記 `INFO`）；`REDUCED` → 恢復全功率請求（需求 `ratedW - reducedW`，只走步驟 1、2、5）。 |
| **DEC-4** | 容量下限「必要裝置總功率」是否計入 `OFF`／`FAILED`？ | **全部計入**（依 `ratedW` 總和，不論狀態）；新增或修改必要裝置時亦須滿足總額定 ≤ 目前容量。 |
| **DEC-5** | R2 80% 跨越何時判定？ | 每個指令（API 請求）**結束時**比較前後 `warningActive`，跨越才記一次 `WARNING`／`INFO`。 |
| **DEC-6** | 溫度一次跨越 28°C 與 35°C（如 25 → 36）？ | 先執行自動開冷氣（跨 28°C，限在家），再執行高溫恢復（跨 35°C）。 |
| **DEC-7** | 重複觸發回家或離家？ | 回傳 `409 ALREADY_HOME`／`ALREADY_AWAY`，狀態不變、不記 log。 |
| **DEC-8** | 哪些拒絕要記 log？ | 操作／驗證錯誤 → HTTP `400/404/409`，不記 log、不改狀態；容量決策拒絕（R3 第 5 步）→ HTTP `200`、`outcome: "REJECTED"`、`CRITICAL` log＋通知。 |
| **DEC-9** | 自身被延後（由 `OFF`）或自身以降載模式啟動的等級？ | 記 `WARNING` log 並產生可關閉黃色通知。 |
| **DEC-10** | R5 之後是否跑 R4？調低容量未超載如何處理？ | 皆不執行 R4／R5，未超載僅記容量變更 `INFO`（仍依 R2 檢查是否跨越 80%）。 |
| **DEC-11** | 高溫恢復（跨 35°C）是否限在家觸發？ | **不限**，在不在家皆會對 `REDUCED` 溫控裝置發出恢復全功率請求。 |
| **DEC-12** | 關閉 `DELAYED` 或 `OFF` 裝置故障等未減瓦時是否跑 R4？ | 關閉（E3）、離家（E2）、故障（E5）、調高容量（E6）後一律執行 R4。 |
| **DEC-13** | 故障可否套用於 `OFF`？必要裝置修復後是否自動開？ | 除 `FAILED` 外任何狀態皆可故障；所有裝置（含必要裝置）修復後皆為 `OFF`，不自動開啟。 |
| **DEC-14** | 通知生命週期為何？ | `WARNING`／`CRITICAL` 決策通知預設可個別關閉；必要裝置故障通知（`ESSENTIAL_FAILED`）不可關閉，修復該裝置時自動移除；重置清空全部通知。 |
| **DEC-15** | 新增裝置（含必要裝置）初始狀態？ | 一律為 `OFF`，開啟須走 R3。 |
| **DEC-16** | 必要裝置開啟時若容量不足？ | 照 R3 處理（等級 1 可使所有較低優先候選讓位），仍放不下則走第 5 步拒絕並發 `CRITICAL` 通知。 |

### 3.8 可重現性保證

本系統於架構層面提供確定性與可重現性保證：

1. **同步單執行緒處理**：後端基於 Node.js 單執行緒事件迴圈，每個變更請求在 `routes.js` 中以**完全同步**方式執行 `executeCommand` 與 `saveState`（`node:sqlite` 同步 transaction），中途無任何 `await`，杜絕並發競態交錯。
2. **無隨機性與背景計時器**：引擎內無任何隨機數呼叫，亦無排程器或自動倒數計時改變裝置狀態；所有排序皆具唯一平手決勝鍵（`id` 升冪）。
3. **時間戳說明**：實際伺服器執行時，紀錄與通知的 `time` 欄位取真實系統時間（`new Date().toISOString()`；單元與 API 測試則可透過 `ctx.now` 注入固定時鐘）。因此可重現性嚴格保證：**從相同初始狀態依序執行相同操作序列，最終所有裝置狀態、用電數值、警告旗標、通知清單與紀錄的 `seq`／`level`／`message`／`usageBeforeW`／`usageAfterW` 序列必完全一致（僅時間戳 `time` 依實際執行時間而異）**。

---

## 4. Testing Guide（測試指南）

本章節說明如何透過自動化測試套件與網頁模擬控制面板（`/sim`）驗證系統所有主要行為與邊界條件。

### 4.1 執行自動化測試

在專案根目錄執行：

```bash
npm test
```

系統將透過 Node.js 內建測試執行器（`node --disable-warning=ExperimentalWarning --test test/*.test.js`）執行 **42 項自動化測試**（不需預先啟動伺服器）：

| 測試檔案 | 測試數 | 驗證涵蓋範圍 |
|---|---|---|
| `server/test/engine.test.js` | **30 項** | 純引擎單元測試：情境 A、B、C、D-1、D-2、補充測試 T1–T14、DEC-1～DEC-16、高溫保護於 R5 兩階段行為、80% 整數乘積邊界、通知關閉與 `recentLogs` 20 筆上限、R3 步驟 3 釋放候選與拒絕、R4 跳過恢復機制、狀態不可變性。 |
| `server/test/api.test.js` | **12 項** | REST API 整合測試（`:memory:` 與暫存檔案 SQLite）：初始狀態查詢、房間／裝置 CRUD 與 400/404/409 例外、R1 與必要裝置故障通知鎖定、情境 A/B/C/D1/D2（含 R3 拒絕回 HTTP `200` `outcome: "REJECTED"`）、`/api/logs` 等級篩選與降冪、重置與未知情境防呆、非法 JSON 400、檔案 SQLite 重啟持久化、T2/T3/T7/T8/T13、以及靜態檔與 SPA fallback。 |

### 4.2 使用模擬控制面板（`/sim`）一鍵重現情境

啟動系統後開啟 `http://localhost:3000/sim`：

1. **五大預設情境導覽**：於頁面中央「情境導覽（可重現驗收測試）」區塊點選分頁（**情境 A**、**情境 B**、**情境 C**、**情境 D-1**、**情境 D-2**），先點擊綠色「**載入初始條件（情境 X）**」按鈕（呼叫 `POST /api/sim/scenarios/:name`，自動重置並執行前置步驟），接著由上而下依序點擊各「步驟」按鈕，對照右側「預期結果（Then）」、頂部摘要條、通知區、裝置模擬表與底部完整決策紀錄檢視器即可逐項核對。
2. **補充測試操作**：透過上方「**系統重置（回初始狀態）**」、快速事件控制（回家／離家／溫度輸入與快捷按鈕／容量輸入與快捷按鈕）、裝置模擬操作表（對單一裝置開關／故障／修復），以及 `/settings` 設定頁（房間與裝置 CRUD），即可重現下列 T1–T14 全部案例。

### 4.3 五大核心驗收情境

> 除特別註明外，以下情境皆可從 `/sim` 情境導覽一鍵載入初始條件，或手動先按「系統重置（回初始狀態）」（容量 5000W、25°C、不在家、僅 D1 冰箱 `ON` 200W）後操作。

#### 情境 A：回家尖峰（R3 優先排序、延後、自身降載、R2 警告、R4 恢復）

- **初始條件**：系統重置後，開啟 D5 洗衣機（500W）與 D6 電動車充電器（3000W）。目前總用電 **3700W（74.0%）**、不在家、室外 25°C、無警告。（於 `/sim` 點擊「載入初始條件（情境 A）」可自動完成。）
- **測試動作與預期行為**：
  1. **動作 1**：觸發「住戶回家（E1）」。
     - **預期行為**：依優先順序逐一處理 `D2 → D3 → D4`：
       - D2 微波爐（1500W，優先 2）需要 1500W > 剩餘 1300W，候選為 D6（優先 5，釋放 3000W）與 D5（優先 4，釋放 500W）→ 延後 **D6（`DELAYED`）**（剩餘增至 4300W 即停止，**D5 維持 `ON`**），**D2 進入 `ON`**（用電 2200W）。
       - D3 客廳冷氣（2000W，優先 3）需求 2000W ≤ 剩餘 2800W → **D3 進入 `ON`**（用電 4200W）。
       - D4 臥室冷氣（1500W／降載 700W，優先 3）需求 1500W > 剩餘 800W；因同級 D3 依 DEC-1 不為候選，僅 D5（500W）可釋放，800 + 500 = 1300 < 1500 → 進入 R3 步驟 3，因 `700W <= 剩餘 800W` 不需釋放 D5 → **D4 進入 `REDUCED`（700W）**。
       - 最終狀態：D1/D2/D3/D5 `ON`、D4 `REDUCED`、D6 `DELAYED`；總用電 **4900W（98.0%）**；頂部與儀表板出現黃色高用電警告橫幅，且本次指令結束時僅寫入 **1 筆** R2 `WARNING` 紀錄（DEC-5）。
  2. **動作 2**：關閉 D2 微波爐。
     - **預期行為**：總用電降至 **3400W（68.0%）**，高用電警告橫幅消失並記 1 筆 R2 解除 `INFO`。R4 檢查 D4（3400 + 800 = 4200W > 4000W）跳過，檢查 D6（3400 + 3000 = 6400W > 4000W）跳過；D4 維持 `REDUCED`，D6 維持 `DELAYED`。
  3. **動作 3**：觸發「住戶離家（E2）」。
     - **預期行為**：一般與可降載裝置（D3、D4）轉為 `OFF`，用電降至 700W（D1 + D5）；隨即 R4 檢查 D6（700 + 3000 = 3700W ≤ 4000W）→ **D6 恢復為 `ON`**；最終用電 **3700W（74.0%）**，無警告。

#### 情境 B：高功率電器與高溫保護（同級釋放量比較、R4 恢復、≥35°C 保護與拒絕）

- **初始條件**：系統重置後，開啟 D3 客廳冷氣（2000W）與 D4 臥室冷氣（1500W）。目前總用電 **3700W（74.0%）**、不在家、室外 25°C。（或載入情境 B。）
- **測試動作與預期行為**：
  1. **動作 1**：開啟 D2 微波爐（1500W）。
     - **預期行為**：剩餘 1300W 不足，候選 D3（優先 3，可釋放 1000W）與 D4（優先 3，可釋放 800W）同級，優先選取可釋放較多者 → **D3 進入 `REDUCED`（1000W）**、**D2 進入 `ON`**、D4 維持 `ON`；總用電 **4200W（84.0%）**，出現高用電警告橫幅與降載通知。
  2. **動作 2**：關閉 D2 微波爐。
     - **預期行為**：用電先降至 2700W；R4 檢查 D3（2700 + 1000 = 3700W ≤ 4000W）→ **D3 恢復為 `ON`**；最終 **3700W（74.0%）**，高用電警告解除（`INFO`）。
  3. **動作 3**：將室外溫度設為 `36°C`。
     - **預期行為**：畫面顯示「高溫保護啟用中（≥35°C）」；因不在家不觸發 28°C 自動開冷氣，且目前無 `REDUCED` 冷氣可恢復，維持 3700W。
  4. **動作 4**：再次開啟 D2 微波爐。
     - **預期行為**：兩台冷氣皆為溫控裝置且受高溫保護，可釋放功率為 `0W` → 進入 R3 步驟 5 **拒絕請求**（API 回 HTTP `200`、`outcome: "REJECTED"`）；D2 維持 `OFF`，其他裝置不變，維持 3700W；出現可關閉的紅色 `CRITICAL` 通知與紀錄。

#### 情境 C：室外溫度自動開冷氣（在家條件與 28°C 邊緣跨越觸發）

- **初始條件**：系統重置狀態（容量 5000W、25°C、不在家、僅 D1 冰箱 `ON`，用電 **200W**）。（或載入情境 C。）
- **測試動作與預期行為**：
  1. **動作 1**：室外溫度設為 `30°C`。
     - **預期行為**：因目前不在家，溫控裝置（D3、D4）**不動作**，維持 `OFF` 與 200W。
  2. **動作 2**：室外溫度設回 `25°C` → 觸發「住戶回家（E1）」→ 依序手動關閉 D2、D3、D4。
     - **預期行為**：回家時 D2 `ON`、D3 `ON`、D4 `REDUCED`（4400W）；關閉 D2 後用電先降至 2900W，R4 自動將 D4 恢復為 `ON`（3700W，警告解除）；再關閉 D3（1700W）與 D4（**200W**），此時處於在家且 25°C、兩台冷氣皆 `OFF`。
  3. **動作 3**：室外溫度設為 `30°C`。
     - **預期行為**：在家且溫度由 `<28°C` 跨越至 `≥28°C` → D3 與 D4 皆自動開啟為 **`ON`**，總用電 **3700W（74.0%）**。
  4. **動作 4**：手動關閉 D4 臥室冷氣（降至 2200W），再將室外溫度設為 `33°C`。
     - **預期行為**：因溫度由 30°C 升至 33°C 並未再次跨越 28°C 門檻，**D4 維持 `OFF`**，D3 維持 `ON`，總用電維持 **2200W**。

#### 情境 D-1：裝置故障與修復（E5 故障通知、R4 恢復、故障防呆）

- **初始條件**：系統重置後，依序開啟 D5 洗衣機、D6 電動車充電器（3700W），再開啟 D3 客廳冷氣（導致 D6 `DELAYED`、D3 `ON`）。目前 D1/D3/D5 `ON`、D6 `DELAYED`，總用電 **2700W（54.0%）**。（或載入情境 D-1。）
- **測試動作與預期行為**：
  1. **動作 1**：模擬 D3 客廳冷氣故障（`POST /api/sim/devices/3/fail`）。
     - **預期行為**：D3 進入 `FAILED`（0W），產生可關閉紅色 `CRITICAL` 通知與紀錄；用電先降至 700W，隨即 R4 檢查 D6（700 + 3000 = 3700W ≤ 4000W）→ **D6 恢復為 `ON`**，最終用電 **3700W（74.0%）**。
  2. **動作 2**：嘗試開啟 D3 客廳冷氣。
     - **預期行為**：回傳 HTTP **`409`** 錯誤，訊息包含「**裝置故障中**」，系統狀態維持不變（3700W）。
  3. **動作 3**：修復 D3 客廳冷氣（`POST /api/sim/devices/3/repair`）。
     - **預期行為**：D3 轉為 **`OFF`**，**不會自動開啟**，用電維持 **3700W**，記錄 1 筆修復 `INFO`。

#### 情境 D-2：容量下修與超載校正（E6、R5 第一階段、輸入邊界、R4 恢復）

- **初始條件**：系統重置後，開啟 D3 客廳冷氣、D4 臥室冷氣與 D5 洗衣機。目前總用電 **4200W（84.0%）**，高用電警告啟用。（或載入情境 D-2。）
- **測試動作與預期行為**：
  1. **動作 1**：將用電容量改為 `3000W`。
     - **預期行為**：目前用電 4200W > 3000W，觸發 R5 第一階段：先延後 D5（`DELAYED`，用電降至 3700W 仍超載），再降載同級可釋放較多的 D3（`REDUCED` 1000W，用電降至 **2700W ≤ 3000W** 即停止，D4 維持 `ON`）。使用率 **90.0%**，高用電警告維持啟用，且因未重新跨越 80% 門檻**不**寫入重複的 R2 `WARNING` 紀錄。
  2. **動作 2**：嘗試將容量改為 `800W`。
     - **預期行為**：低於 1000W 下限，回傳 HTTP **`400`** 驗證錯誤並於介面顯示提示，所有狀態不變（容量維持 3000W、用電 2700W）。
  3. **動作 3**：將容量改回 `5000W`。
     - **預期行為**：觸發 R4 自動恢復：先檢查優先 3 的 D3（2700 + 1000 = 3700W ≤ 4000W）→ **D3 恢復為 `ON`**；再檢查優先 4 的 D5（3700 + 500 = 4200W > 4000W）→ **D5 維持 `DELAYED`**。最終用電 **3700W（74.0%）**，高用電警告解除（`INFO`）。

### 4.4 補充規則與邊界測試（T1–T14）

| 編號 | 測試項目 | 初始條件 | 測試動作 | 預期行為 |
|---|---|---|---|---|
| **T1** | R1 必要裝置保護 | 系統重置（D1 冰箱 `ON`） | 嘗試手動關閉 D1 冰箱 | 回傳 HTTP `409`（`ESSENTIAL_PROTECTED`），顯示「必要裝置不可手動關閉」；D1 維持 `ON`（200W），不寫入 log。 |
| **T2** | R5 第二階段強制關閉 | 系統重置後觸發回家（4400W：D1 `ON` 200W、D2 `ON` 1500W、D3 `ON` 2000W、D4 `REDUCED` 700W，警告啟用） | 將容量改為 `1000W` | 第一階段：D3 → `REDUCED`（3400W）；仍超載 → 第二階段依優先低→目前功率大依序強制關閉 **D3（1000W → 2400W）**、**D4（700W → 1700W）**、**D2（1500W → 200W）**，僅 D1 維持 `ON`；產生 3 筆 `CRITICAL` 通知與紀錄；最終 200W（20.0%），高用電警告解除。 |
| **T3** | 高溫恢復請求被拒 | 系統重置後觸發回家（D4 `REDUCED`，用電 4400W，25°C） | 將室外溫度由 25°C 改為 `36°C` | 跨 28°C 時無 `OFF` 溫控裝置；跨 35°C 時 D4 發出恢復全功率請求（需 +800W > 剩餘 600W，可釋放 0W）→ D4 維持 `REDUCED`、僅寫入 `INFO` 紀錄、**不產生任何新通知**。 |
| **T4** | 可延後裝置自身延後 | 系統重置後開啟 D3、D4（用電 3700W） | 開啟 D6 電動車充電器（3000W） | 需求 3000W > 剩餘 1300W 且無更低優先候選 → D6 進入 `DELAYED`，總用電維持 3700W 不變，產生 `WARNING` 紀錄與可關閉黃色通知。 |
| **T5** | 延後裝置依門檻恢復 | 接續 T4（D1/D3/D4 `ON`、D6 `DELAYED`，3700W） | 先關閉 D4，再關閉 D3 | 關閉 D4 後用電 2200W，D6 恢復後為 5200W > 4000W → D6 維持 `DELAYED`；關閉 D3 後用電 200W，D6 恢復後為 3200W ≤ 4000W → **D6 恢復為 `ON`**，總用電 3200W。 |
| **T6** | 必要裝置故障與通知鎖定 | 系統重置（D1 冰箱 `ON`） | 1. 讓 D1 故障<br>2. 嘗試關閉該通知<br>3. 修復 D1<br>4. 開啟 D1 | 1. D1 變 `FAILED`、總用電 0W、出現不可關閉 `CRITICAL` 通知。<br>2. 呼叫關閉通知回 `409`（`NOTIFICATION_NOT_DISMISSIBLE`），通知仍在。<br>3. 修復後 D1 變 `OFF`、該鎖定通知**自動移除**。<br>4. 開啟後 D1 變 `ON`、總用電 200W。 |
| **T7** | 必要裝置容量下限（DEC-4） | 系統重置；於 `/settings` 新增一台必要裝置（優先 1、額定 900W，初始為 `OFF`） | 將容量改為 `1000W`（另可測試將 D1 故障後再改為 `1000W`） | 回傳 HTTP `400`（`CAPACITY_BELOW_ESSENTIAL`），因必要裝置總額定 `200 + 900 = 1100W > 1000W`（含 `OFF` 與 `FAILED` 裝置），狀態不變。 |
| **T8** | 溫度與容量輸入範圍 | 系統重置 | 依序嘗試設定溫度 `51`、`-11`；容量 `999`、`10001` | 四次皆回傳 HTTP `400`，介面顯示範圍錯誤，系統狀態與紀錄皆不變；合法邊界 `-10`、`50`、`1000`、`10000` 皆可成功套用。 |
| **T9** | 裝置設定驗證與初始狀態 | 系統重置；前往 `/settings` | 分別嘗試新增：<br>1. 額定功率 `0`<br>2. 可降載裝置降載功率等於額定功率<br>3. 優先等級 `6`<br>4. 必要裝置優先等級 `2`<br>5. 合法一般裝置 | 前 4 項皆回傳 HTTP `400` 並顯示對應驗證錯誤；第 5 項回傳 HTTP `201`，裝置自動配發編號 `D7` 且初始狀態為 `OFF`（DEC-15）。 |
| **T10** | 修改／刪除運作中裝置 | 系統重置後開啟 D2 微波爐（`ON`） | 前往 `/settings` 嘗試編輯或刪除 D2；再將 D2 關閉為 `OFF` 後重試 | `ON`（以及 `REDUCED`、`DELAYED`、`FAILED`）狀態下修改或刪除皆回傳 HTTP `409`（`DEVICE_NOT_OFF`）；轉回 `OFF` 後修改與刪除皆成功（`200`）。 |
| **T11** | 刪除仍有裝置的房間 | 系統重置；前往 `/settings` | 嘗試刪除「廚房」；接著新增「書房」、改名為「陽台」再刪除 | 刪除「廚房」回傳 HTTP `409`（`ROOM_HAS_DEVICES`）；空房間的新增（`201`）、改名（`200`）與刪除（`200`）皆成功。 |
| **T12** | 重複觸發回家／離家（DEC-7） | 系統重置（不在家） | 1. 觸發離家<br>2. 觸發回家後再觸發回家一次 | 1. 回傳 HTTP `409`（`ALREADY_AWAY`），狀態不變。<br>2. 第二次回傳 HTTP `409`（`ALREADY_HOME`），狀態不變、不增 log。 |
| **T13** | 可重現性驗證 | 系統重置 | 完整執行「情境 A」流程一次並記錄最終裝置狀態、總用電與完整 log；再次點擊「載入初始條件（情境 A）」並重複完全相同步驟 | 兩次執行的最終各裝置狀態、總用電、警告狀態、通知內容，以及完整 log 的 `seq`、`level`、`message`、`usageBeforeW`、`usageAfterW` 序列完全一致（僅時間戳 `time` 不同）。 |
| **T14** | 系統重置（E7） | 任意操作後（如改容量、觸發故障、產生多筆通知與紀錄） | 於 `/sim` 點擊「系統重置（回初始狀態）」或呼叫 `POST /api/sim/reset` | 完整還原為容量 5000W、室外 25°C、不在家、4 個預設空間、6 個預設裝置（僅 D1 `ON` 200W）、通知與紀錄全數清空。 |

---

## 5. How to Run（執行方式）

### 5.1 環境需求

- **Node.js `>= 22.13`**（已於 `v24.2.0` 完整驗證）與隨附之 **npm**。
- **免編譯說明**：本專案資料庫層直接使用 Node.js 22.13+ 內建的 `node:sqlite`（`DatabaseSync`），不依賴 `better-sqlite3` 等原生 C++ 擴充模組，因此**無須安裝 Python、node-gyp 或 Visual Studio C++ Build Tools** 即可在 Windows、macOS、Linux 上直接安裝執行。後端腳本均已加上 `--disable-warning=ExperimentalWarning` 參數以隱藏實驗模組提示。

可先執行以下指令確認本機 Node.js 版本：

```bash
node --version
```

### 5.2 安裝相依套件

於專案根目錄執行一次即可安裝所有 workspace（根目錄、`server`、`client`）相依套件：

```bash
npm install
```

### 5.3 環境變數設定（選用）

系統具備合理預設值，**不需額外設定即可直接執行**。如需自訂監聽埠號或資料庫路徑，可透過作業系統環境變數指定（參數清單詳見專案根目錄 [`.env.example`](../.env.example)）：

- `PORT`：後端 HTTP 監聽埠號，預設 `3000`。
- `DB_PATH`：SQLite 資料庫檔案路徑（支援絕對路徑、相對於專案根目錄的相對路徑或 `:memory:`），預設 `server/data/smart-home.db`。

### 5.4 建置與正式啟動（建議助教驗收方式）

先建置前端靜態檔至 `client/dist/`，再啟動整合伺服器（單一伺服器同時提供前端網頁與 REST API）：

```bash
npm run build
npm start
```

啟動成功後終端會顯示：

```text
智慧家庭能源與舒適度自動化系統伺服器已啟動：http://localhost:3000
SQLite 資料庫路徑：...\server\data\smart-home.db
```

### 5.5 開發模式（選用）

若需同時開啟後端自動重啟（`node --watch`）與 Vite 前端熱重載：

```bash
npm run dev
```

- 前端開發伺服器：`http://localhost:5173`（已設定將 `/api` 自動 proxy 至 `http://localhost:3000`）
- 後端 API 伺服器：`http://localhost:3000`

### 5.6 資料庫初始化與重置

- **自動初始化**：首次執行 `npm start` 或 `npm run dev` 時，若 `server/data/smart-home.db` 檔案或資料表尚未建立，後端會自動建立目錄並依序執行 `server/db/schema.sql` 與 `server/db/seed.sql` 初始化預設資料。
- **CLI 手動重置**：隨時可於根目錄執行下列指令清空並重新載入初始資料：
  ```bash
  npm run db:reset
  ```
- **網頁介面重置**：在模擬控制面板（`/sim`）點擊右上角紅色「**系統重置（回初始狀態）**」按鈕（對應 `POST /api/sim/reset`）。

### 5.7 開啟網頁應用程式與測試介面

正式啟動（`npm start`）後，以瀏覽器開啟下列網址（若使用開發模式則將埠號改為 `5173`）：

- **儀表板（主頁）**：`http://localhost:3000/` — 監控全家用電進度條、警告通知、環境狀態、各房間裝置開關與最近 20 筆決策紀錄。
- **房間與裝置設定頁**：`http://localhost:3000/settings` — 新增、編輯與刪除房間與裝置。
- **模擬控制面板（測試介面）**：`http://localhost:3000/sim` — 觸發居家／溫度／容量／故障／修復事件、使用**情境導覽**一鍵載入並逐步驗證情境 A–D2、檢視與篩選完整決策紀錄，以及一鍵重置系統。

### 5.8 執行自動化測試

於專案根目錄執行全部 42 項自動化測試（引擎單元測試 30 項 + REST API 整合測試 12 項）：

```bash
npm test
```
