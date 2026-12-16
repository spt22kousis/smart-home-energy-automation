import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EngineError,
  buildStateView,
  executeCommand,
  getScenarioCommands,
} from '../src/engine/index.js';

const FIXED_NOW = '2026-12-16T10:00:00.000Z';

function createSeedState() {
  return {
    house: {
      capacityW: 5000,
      warnThresholdPct: 80,
      restoreCapPct: 80,
    },
    environment: {
      tempC: 25,
      home: false,
    },
    warningActive: false,
    nextSeq: 1,
    nextNotificationId: 1,
    rooms: [
      { id: 1, name: '廚房' },
      { id: 2, name: '客廳' },
      { id: 3, name: '臥室' },
      { id: 4, name: '車庫' },
    ],
    devices: [
      {
        id: 1,
        code: 'D1',
        name: '冰箱',
        roomId: 1,
        type: 'essential',
        ratedW: 200,
        reducedW: null,
        priority: 1,
        thermostatic: false,
        autoOnArrive: false,
        state: 'ON',
      },
      {
        id: 2,
        code: 'D2',
        name: '微波爐',
        roomId: 1,
        type: 'normal',
        ratedW: 1500,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: true,
        state: 'OFF',
      },
      {
        id: 3,
        code: 'D3',
        name: '客廳冷氣',
        roomId: 2,
        type: 'reducible',
        ratedW: 2000,
        reducedW: 1000,
        priority: 3,
        thermostatic: true,
        autoOnArrive: true,
        state: 'OFF',
      },
      {
        id: 4,
        code: 'D4',
        name: '臥室冷氣',
        roomId: 3,
        type: 'reducible',
        ratedW: 1500,
        reducedW: 700,
        priority: 3,
        thermostatic: true,
        autoOnArrive: true,
        state: 'OFF',
      },
      {
        id: 5,
        code: 'D5',
        name: '洗衣機',
        roomId: 4,
        type: 'deferrable',
        ratedW: 500,
        reducedW: null,
        priority: 4,
        thermostatic: false,
        autoOnArrive: false,
        state: 'OFF',
      },
      {
        id: 6,
        code: 'D6',
        name: '電動車充電器',
        roomId: 4,
        type: 'deferrable',
        ratedW: 3000,
        reducedW: null,
        priority: 5,
        thermostatic: false,
        autoOnArrive: false,
        state: 'OFF',
      },
    ],
    notifications: [],
    logs: [],
  };
}

function runSeq(initialState, commands, now = FIXED_NOW) {
  let state = initialState;
  const results = [];
  for (const cmd of commands) {
    const out = executeCommand(state, cmd, { now });
    state = out.state;
    results.push(out.result);
  }
  return { state, results };
}

function getDevice(state, id) {
  return state.devices.find((d) => d.id === id);
}

function assertEngineError(fn, expectedStatus, expectedCode) {
  assert.throws(
    fn,
    (err) => {
      assert.ok(err instanceof EngineError, `Expected EngineError, got ${err}`);
      assert.equal(err.httpStatus, expectedStatus);
      if (expectedCode) {
        assert.equal(err.code, expectedCode);
      }
      return true;
    },
  );
}

// ============================================================
// 情境 A–D 驗收測試
// ============================================================

test('情境 A：回家尖峰（完整流程）', () => {
  // Given: 開啟 D5、D6 → 3700W (74%)，無警告
  let { state } = runSeq(createSeedState(), getScenarioCommands('A'));
  let view = buildStateView(state);
  assert.equal(view.usage.currentW, 3700);
  assert.equal(view.usage.percent, 74);
  assert.equal(view.usage.warningActive, false);
  assert.equal(getDevice(state, 5).state, 'ON');
  assert.equal(getDevice(state, 6).state, 'ON');

  // When: 回家 (E1)
  const logsBeforeArrive = state.logs.length;
  ({ state } = executeCommand(state, { type: 'SIM_ARRIVE', payload: {} }, { now: FIXED_NOW }));
  view = buildStateView(state);

  // Then: D6 DELAYED, D2 ON, D3 ON, D4 REDUCED (D5 維持 ON 不被多餘延後), 4900W (98%), R2 僅記一筆 WARNING
  assert.equal(state.environment.home, true);
  assert.equal(getDevice(state, 1).state, 'ON');
  assert.equal(getDevice(state, 2).state, 'ON');
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'REDUCED');
  assert.equal(getDevice(state, 5).state, 'ON');
  assert.equal(getDevice(state, 6).state, 'DELAYED');
  assert.equal(view.usage.currentW, 4900);
  assert.equal(view.usage.percent, 98);
  assert.equal(view.usage.warningActive, true);

  const arriveLogs = state.logs.slice(logsBeforeArrive);
  const r2WarnLogs = arriveLogs.filter((l) => l.level === 'WARNING' && l.deviceId === null);
  assert.equal(r2WarnLogs.length, 1, 'DEC-5: 單一指令結束時只記一筆 R2 WARNING');

  // When: 關閉 D2
  const logsBeforeOffD2 = state.logs.length;
  ({ state } = executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 2 } }, { now: FIXED_NOW }));
  view = buildStateView(state);

  // Then: 3400W (68%), 警告解除 (INFO), R4 跳過 D4(4200>4000) 與 D6(6400>4000)
  assert.equal(view.usage.currentW, 3400);
  assert.equal(view.usage.percent, 68);
  assert.equal(view.usage.warningActive, false);
  assert.equal(getDevice(state, 2).state, 'OFF');
  assert.equal(getDevice(state, 4).state, 'REDUCED');
  assert.equal(getDevice(state, 6).state, 'DELAYED');
  const offD2Logs = state.logs.slice(logsBeforeOffD2);
  assert.equal(offD2Logs.filter((l) => l.level === 'INFO' && l.deviceId === null).length, 1);

  // When: 離家
  ({ state } = executeCommand(state, { type: 'SIM_LEAVE', payload: {} }, { now: FIXED_NOW }));
  view = buildStateView(state);

  // Then: D3/D4 OFF → 700W → R4 恢復 D6 → 3700W
  assert.equal(state.environment.home, false);
  assert.equal(getDevice(state, 1).state, 'ON');
  assert.equal(getDevice(state, 2).state, 'OFF');
  assert.equal(getDevice(state, 3).state, 'OFF');
  assert.equal(getDevice(state, 4).state, 'OFF');
  assert.equal(getDevice(state, 5).state, 'ON');
  assert.equal(getDevice(state, 6).state, 'ON');
  assert.equal(view.usage.currentW, 3700);
  assert.equal(view.usage.warningActive, false);
});

test('情境 B：高功率電器與高溫保護（完整流程）', () => {
  // Given: 開啟 D3、D4 → 3700W
  let { state } = runSeq(createSeedState(), getScenarioCommands('B'));
  assert.equal(buildStateView(state).usage.currentW, 3700);

  // When: 開啟 D2 → 同級可釋放多的先 (D3 放 1000 > D4 放 800) → D3 REDUCED, D2 ON, 4200W (84%), 警告
  let result;
  ({ state, result } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 2 } }, { now: FIXED_NOW }));
  assert.equal(result.outcome, 'ON');
  assert.equal(getDevice(state, 2).state, 'ON');
  assert.equal(getDevice(state, 3).state, 'REDUCED');
  assert.equal(getDevice(state, 4).state, 'ON');
  let view = buildStateView(state);
  assert.equal(view.usage.currentW, 4200);
  assert.equal(view.usage.percent, 84);
  assert.equal(view.usage.warningActive, true);

  // When: 關閉 D2 → 2700W → R4 恢復 D3 → 3700W, 警告解除
  ({ state } = executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 2 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 2).state, 'OFF');
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'ON');
  view = buildStateView(state);
  assert.equal(view.usage.currentW, 3700);
  assert.equal(view.usage.warningActive, false);

  // When: 溫度設為 36°C (不在家) 再開啟 D2
  ({ state } = executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC: 36 } }, { now: FIXED_NOW }));
  const notifCountBefore = state.notifications.length;
  ({ state, result } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 2 } }, { now: FIXED_NOW }));

  // Then: 冷氣受高溫保護不可降載 → 拒絕 (HTTP 200, outcome=REJECTED), 狀態不變, CRITICAL 通知
  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'REJECTED');
  assert.equal(getDevice(state, 2).state, 'OFF');
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 3700);
  assert.equal(state.notifications.length, notifCountBefore + 1);
  const lastNotif = state.notifications[state.notifications.length - 1];
  assert.equal(lastNotif.level, 'CRITICAL');
  assert.equal(lastNotif.dismissible, true);
});

test('情境 C：室外溫度自動開冷氣（完整流程）', () => {
  // Given: 重置狀態
  let { state } = runSeq(createSeedState(), getScenarioCommands('C'));

  // When: 不在家時溫度設為 30°C → 冷氣不動作
  ({ state } = executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC: 30 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 3).state, 'OFF');
  assert.equal(getDevice(state, 4).state, 'OFF');

  // When: 設回 25°C → 回家 (D2 ON 1700, D3 ON 3700, D4 REDUCED 4400)
  ({ state } = runSeq(state, [
    { type: 'SIM_SET_TEMP', payload: { tempC: 25 } },
    { type: 'SIM_ARRIVE', payload: {} },
  ]));
  assert.equal(getDevice(state, 2).state, 'ON');
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'REDUCED');
  assert.equal(buildStateView(state).usage.currentW, 4400);

  // 手動關閉 D2、D3、D4 (200W) → 溫度設為 30°C → D3、D4 自動開啟為 ON (3700W)
  ({ state } = runSeq(state, [
    { type: 'DEVICE_OFF', payload: { deviceId: 2 } },
    { type: 'DEVICE_OFF', payload: { deviceId: 3 } },
    { type: 'DEVICE_OFF', payload: { deviceId: 4 } },
  ]));
  assert.equal(buildStateView(state).usage.currentW, 200);

  ({ state } = executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC: 30 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 3700);

  // When: 手動關閉 D4 → 溫度設為 33°C → 未再次跨越 28°C，D4 維持 OFF
  ({ state } = runSeq(state, [
    { type: 'DEVICE_OFF', payload: { deviceId: 4 } },
    { type: 'SIM_SET_TEMP', payload: { tempC: 33 } },
  ]));
  assert.equal(getDevice(state, 4).state, 'OFF');
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 2200);
});

test('情境 D-1：裝置故障（完整流程）', () => {
  // Given: 開啟 D5、D6 (3700W)，再開 D3 → D6 DELAYED, D3 ON, 2700W
  let { state } = runSeq(createSeedState(), getScenarioCommands('D1'));
  assert.equal(getDevice(state, 5).state, 'ON');
  assert.equal(getDevice(state, 6).state, 'DELAYED');
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 2700);

  // When: 讓 D3 故障 → D3 FAILED, CRITICAL 通知, 700W → R4 恢復 D6 → 3700W
  ({ state } = executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 3 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 3).state, 'FAILED');
  assert.equal(getDevice(state, 6).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 3700);
  assert.ok(
    state.notifications.some((n) => n.level === 'CRITICAL' && n.deviceId === 3 && n.dismissible === true),
  );

  // When: 開啟 D3 → 409 且訊息包含「裝置故障中」，狀態不變
  const beforeFailOpen = structuredClone(state);
  assert.throws(
    () => executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 3 } }, { now: FIXED_NOW }),
    (err) => {
      assert.ok(err instanceof EngineError);
      assert.equal(err.httpStatus, 409);
      assert.match(err.message, /裝置故障中/);
      return true;
    },
  );
  assert.deepEqual(state, beforeFailOpen);

  // When: 修復 D3 → D3 OFF，不會自動開啟
  ({ state } = executeCommand(state, { type: 'SIM_REPAIR_DEVICE', payload: { deviceId: 3 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 3).state, 'OFF');
  assert.equal(buildStateView(state).usage.currentW, 3700);
});

test('情境 D-2：容量下修（完整流程）', () => {
  // Given: 開啟 D3、D4、D5 → 4200W (84%), 警告
  let { state } = runSeq(createSeedState(), getScenarioCommands('D2'));
  let view = buildStateView(state);
  assert.equal(view.usage.currentW, 4200);
  assert.equal(view.usage.percent, 84);
  assert.equal(view.usage.warningActive, true);

  // When: 容量改為 3000 → R5 第一階段: D5 DELAYED (3700W), D3 REDUCED (2700W), 停止; 90%, 警告持續且不重複記 R2 WARNING
  const logsBeforeLower = state.logs.length;
  ({ state } = executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 3000 } }, { now: FIXED_NOW }));
  view = buildStateView(state);
  assert.equal(getDevice(state, 5).state, 'DELAYED');
  assert.equal(getDevice(state, 3).state, 'REDUCED');
  assert.equal(getDevice(state, 4).state, 'ON');
  assert.equal(view.usage.currentW, 2700);
  assert.equal(view.usage.percent, 90);
  assert.equal(view.usage.warningActive, true);

  const lowerLogs = state.logs.slice(logsBeforeLower);
  assert.equal(
    lowerLogs.filter((l) => l.level === 'WARNING' && l.deviceId === null).length,
    0,
    '警告持續未跨越，不應記新的 R2 WARNING',
  );

  // When: 容量改為 800 → 400, 狀態不變
  const beforeInvalidCap = structuredClone(state);
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 800 } }, { now: FIXED_NOW }),
    400,
    'INVALID_CAPACITY',
  );
  assert.deepEqual(state, beforeInvalidCap);

  // When: 容量改回 5000 → R4: D3 ON (3700W), D5 恢復後 4200 > 4000 維持 DELAYED; 74%, 警告解除 (INFO)
  const logsBeforeRaise = state.logs.length;
  ({ state } = executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 5000 } }, { now: FIXED_NOW }));
  view = buildStateView(state);
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'ON');
  assert.equal(getDevice(state, 5).state, 'DELAYED');
  assert.equal(view.usage.currentW, 3700);
  assert.equal(view.usage.percent, 74);
  assert.equal(view.usage.warningActive, false);
  const raiseLogs = state.logs.slice(logsBeforeRaise);
  assert.equal(raiseLogs.filter((l) => l.level === 'INFO' && l.deviceId === null && /解除/.test(l.message)).length, 1);
});

// ============================================================
// T1–T14 規則與例外補充測試
// ============================================================

test('T1 (R1)：必要裝置不可手動關閉 (409)', () => {
  const state = createSeedState();
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 1 } }, { now: FIXED_NOW }),
    409,
    'ESSENTIAL_PROTECTED',
  );
  assert.equal(getDevice(state, 1).state, 'ON');
});

test('T2 (R5 第二階段)：超載強制關閉順序與 CRITICAL 紀錄、警告解除', () => {
  // Given: 回家 → 4400W (D1 ON 200, D2 ON 1500, D3 ON 2000, D4 REDUCED 700)
  let { state } = executeCommand(createSeedState(), { type: 'SIM_ARRIVE', payload: {} }, { now: FIXED_NOW });
  assert.equal(buildStateView(state).usage.currentW, 4400);
  assert.equal(buildStateView(state).usage.warningActive, true);

  // When: 容量改為 1000
  const logsBefore = state.logs.length;
  ({ state } = executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 1000 } }, { now: FIXED_NOW }));

  // Then: 第一階段 D3 → REDUCED (3400); 第二階段依優先低→目前功率大: D3(1000) OFF → D4(700) OFF → D2(1500) OFF → 200W
  assert.equal(getDevice(state, 1).state, 'ON');
  assert.equal(getDevice(state, 2).state, 'OFF');
  assert.equal(getDevice(state, 3).state, 'OFF');
  assert.equal(getDevice(state, 4).state, 'OFF');
  assert.equal(buildStateView(state).usage.currentW, 200);
  assert.equal(buildStateView(state).usage.warningActive, false);

  const newLogs = state.logs.slice(logsBefore);
  const criticalLogs = newLogs.filter((l) => l.level === 'CRITICAL');
  assert.equal(criticalLogs.length, 3);
  assert.deepEqual(
    criticalLogs.map((l) => l.deviceId),
    [3, 4, 2],
    '第二階段強制關閉順序必為 D3(1000W) → D4(700W) → D2(1500W)',
  );
  assert.deepEqual(
    criticalLogs.map((l) => [l.usageBeforeW, l.usageAfterW]),
    [
      [3400, 2400],
      [2400, 1700],
      [1700, 200],
    ],
  );
});

test('T3 (高溫恢復請求被拒)：維持 REDUCED、只記 INFO、不產生通知', () => {
  let { state } = executeCommand(createSeedState(), { type: 'SIM_ARRIVE', payload: {} }, { now: FIXED_NOW });
  assert.equal(getDevice(state, 4).state, 'REDUCED');
  assert.equal(buildStateView(state).usage.currentW, 4400);

  const notifBefore = state.notifications.length;
  const logsBefore = state.logs.length;

  ({ state } = executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC: 36 } }, { now: FIXED_NOW }));

  assert.equal(getDevice(state, 4).state, 'REDUCED');
  assert.equal(buildStateView(state).usage.currentW, 4400);
  assert.equal(state.notifications.length, notifBefore, '不得產生新通知');
  const newLogs = state.logs.slice(logsBefore);
  assert.ok(newLogs.every((l) => l.level === 'INFO'));
  assert.ok(newLogs.some((l) => l.deviceId === 4 && l.level === 'INFO'));
});

test('T4 & T5 (自身延後與延後後恢復)：D6 延後 → 關 D4 維持 DELAYED → 關 D3 恢復 ON', () => {
  // T4: 開啟 D3、D4 (3700W) → 開啟 D6 → DELAYED, 3700W 不變, WARNING log + 通知
  let { state } = runSeq(createSeedState(), [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
    { type: 'DEVICE_ON', payload: { deviceId: 4 } },
  ]);
  const notifBefore = state.notifications.length;
  let result;
  ({ state, result } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 6 } }, { now: FIXED_NOW }));
  assert.equal(result.outcome, 'DELAYED');
  assert.equal(getDevice(state, 6).state, 'DELAYED');
  assert.equal(buildStateView(state).usage.currentW, 3700);
  assert.equal(state.notifications.length, notifBefore + 1);
  assert.equal(state.notifications[state.notifications.length - 1].level, 'WARNING');
  assert.equal(state.notifications[state.notifications.length - 1].dismissible, true);

  // T5: 關 D4 → 2200W, D6 恢復後 5200 > 4000 維持 DELAYED
  ({ state } = executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 4 } }, { now: FIXED_NOW }));
  assert.equal(buildStateView(state).usage.currentW, 2200);
  assert.equal(getDevice(state, 6).state, 'DELAYED');

  // 關 D3 → 200W → R4 恢復 D6 → 3200W
  ({ state } = executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 3 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 6).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 3200);
});

test('T6 (必要裝置故障)：不可關閉通知 (409) → 修復自動移除 → 手動開啟', () => {
  let state = createSeedState();

  // D1 故障
  ({ state } = executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 1 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 1).state, 'FAILED');
  assert.equal(buildStateView(state).usage.currentW, 0);
  assert.equal(state.notifications.length, 1);
  const essentialNotif = state.notifications[0];
  assert.equal(essentialNotif.level, 'CRITICAL');
  assert.equal(essentialNotif.kind, 'ESSENTIAL_FAILED');
  assert.equal(essentialNotif.dismissible, false);

  // 嘗試關閉該通知 → 409
  assertEngineError(
    () => executeCommand(
      state,
      { type: 'DISMISS_NOTIFICATION', payload: { notificationId: essentialNotif.id } },
      { now: FIXED_NOW },
    ),
    409,
    'NOTIFICATION_NOT_DISMISSIBLE',
  );
  assert.equal(state.notifications.length, 1);

  // 修復 D1 → OFF，通知自動消失
  ({ state } = executeCommand(state, { type: 'SIM_REPAIR_DEVICE', payload: { deviceId: 1 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 1).state, 'OFF');
  assert.equal(state.notifications.length, 0);

  // 開啟 D1 → ON, 200W
  ({ state } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 1 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 1).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 200);
});

test('T7 (容量下限 DEC-4)：不得低於所有必要裝置總額定功率（包含 OFF/FAILED）', () => {
  let state = createSeedState();
  // 新增必要裝置（優先 1、900W，預設 OFF）
  ({ state } = executeCommand(
    state,
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '維生設備',
        roomId: 3,
        type: 'essential',
        ratedW: 900,
        reducedW: null,
        priority: 1,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    { now: FIXED_NOW },
  ));
  assert.equal(getDevice(state, 7).state, 'OFF');

  // 容量改為 1000 → 400 (200 + 900 = 1100 > 1000)
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 1000 } }, { now: FIXED_NOW }),
    400,
    'CAPACITY_BELOW_ESSENTIAL',
  );

  // 就算 D1 故障也算入必要裝置總額
  ({ state } = executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 1 } }, { now: FIXED_NOW }));
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 1000 } }, { now: FIXED_NOW }),
    400,
    'CAPACITY_BELOW_ESSENTIAL',
  );

  // 新增必要裝置若讓總額超過目前容量 (5000W) 亦回 400
  assertEngineError(
    () => executeCommand(
      state,
      {
        type: 'DEVICE_CREATE',
        payload: {
          name: '超大必要設備',
          roomId: 1,
          type: 'essential',
          ratedW: 4000,
          reducedW: null,
          priority: 1,
          thermostatic: false,
          autoOnArrive: false,
        },
      },
      { now: FIXED_NOW },
    ),
    400,
    'CAPACITY_BELOW_ESSENTIAL',
  );
});

test('T8 (輸入範圍)：溫度與容量超出範圍回 400 且狀態不變', () => {
  const state = createSeedState();
  const snapshot = structuredClone(state);

  for (const tempC of [51, -11, NaN, Infinity, '30']) {
    assertEngineError(
      () => executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC } }, { now: FIXED_NOW }),
      400,
      'INVALID_TEMPERATURE',
    );
  }
  for (const capacityW of [999, 10001, 2000.5, NaN, '5000']) {
    assertEngineError(
      () => executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW } }, { now: FIXED_NOW }),
      400,
      'INVALID_CAPACITY',
    );
  }

  assert.deepEqual(state, snapshot);
  // 邊界值合法：-10, 50, 1000, 10000
  let { state: s2 } = executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC: -10 } }, { now: FIXED_NOW });
  ({ state: s2 } = executeCommand(s2, { type: 'SIM_SET_TEMP', payload: { tempC: 50 } }, { now: FIXED_NOW }));
  ({ state: s2 } = executeCommand(s2, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 1000 } }, { now: FIXED_NOW }));
  ({ state: s2 } = executeCommand(s2, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 10000 } }, { now: FIXED_NOW }));
  assert.equal(s2.environment.tempC, 50);
  assert.equal(s2.house.capacityW, 10000);
});

test('T9 (裝置設定驗證與 DEC-15)：所有不合法設定回 400、新增預設 OFF 與自動配號', () => {
  const state = createSeedState();
  const base = {
    name: '測試裝置',
    roomId: 1,
    type: 'normal',
    ratedW: 1000,
    reducedW: null,
    priority: 3,
    thermostatic: false,
    autoOnArrive: false,
  };

  // 功率 <= 0
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_CREATE', payload: { ...base, ratedW: 0 } }),
    400,
    'INVALID_RATED_W',
  );
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_CREATE', payload: { ...base, ratedW: -100 } }),
    400,
    'INVALID_RATED_W',
  );

  // 可降載：reducedW = ratedW, reducedW > ratedW, reducedW <= 0, reducedW = null
  for (const reducedW of [1000, 1200, 0, -50, null]) {
    assertEngineError(
      () => executeCommand(state, {
        type: 'DEVICE_CREATE',
        payload: { ...base, type: 'reducible', reducedW },
      }),
      400,
      'INVALID_REDUCED_W',
    );
  }

  // 優先等級不在 1-5
  for (const priority of [0, 6, 2.5]) {
    assertEngineError(
      () => executeCommand(state, { type: 'DEVICE_CREATE', payload: { ...base, priority } }),
      400,
      'INVALID_PRIORITY',
    );
  }

  // 必要裝置優先等級 != 1
  assertEngineError(
    () => executeCommand(state, {
      type: 'DEVICE_CREATE',
      payload: { ...base, type: 'essential', priority: 2 },
    }),
    400,
    'INVALID_ESSENTIAL_PRIORITY',
  );

  // 不存在的房間 / 空名稱 / 不合法類型
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_CREATE', payload: { ...base, roomId: 999 } }),
    400,
    'INVALID_ROOM_ID',
  );
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_CREATE', payload: { ...base, name: '   ' } }),
    400,
    'INVALID_DEVICE_NAME',
  );
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_CREATE', payload: { ...base, type: 'magic' } }),
    400,
    'INVALID_DEVICE_TYPE',
  );

  // 合法新增：非可降載 reducedW 自動為 null、預設 OFF、自動配發 id=7 與 code='D7'
  const { state: next, result } = executeCommand(state, {
    type: 'DEVICE_CREATE',
    payload: { ...base, reducedW: 500 },
  });
  assert.equal(result.outcome, 'CREATED');
  assert.equal(result.data.device.id, 7);
  assert.equal(result.data.device.code, 'D7');
  assert.equal(result.data.device.reducedW, null);
  assert.equal(result.data.device.state, 'OFF');
  assert.equal(getDevice(next, 7).state, 'OFF');
});

test('T10 (修改或刪除運作中/非 OFF 裝置)：回 409，OFF 才允許修改與刪除', () => {
  // ON 裝置
  let { state } = executeCommand(createSeedState(), { type: 'DEVICE_ON', payload: { deviceId: 2 } }, { now: FIXED_NOW });
  assertEngineError(
    () => executeCommand(state, {
      type: 'DEVICE_UPDATE',
      payload: { deviceId: 2, name: '新微波爐' },
    }),
    409,
    'DEVICE_NOT_OFF',
  );
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_DELETE', payload: { deviceId: 2 } }),
    409,
    'DEVICE_NOT_OFF',
  );

  // FAILED 裝置也不可修改/刪除
  ({ state } = executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 2 } }, { now: FIXED_NOW }));
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_DELETE', payload: { deviceId: 2 } }),
    409,
    'DEVICE_NOT_OFF',
  );

  // 修復為 OFF 後即可修改與刪除
  ({ state } = executeCommand(state, { type: 'SIM_REPAIR_DEVICE', payload: { deviceId: 2 } }, { now: FIXED_NOW }));
  ({ state } = executeCommand(state, {
    type: 'DEVICE_UPDATE',
    payload: {
      deviceId: 2,
      name: '新微波爐',
      roomId: 1,
      type: 'normal',
      ratedW: 1200,
      reducedW: null,
      priority: 2,
      thermostatic: false,
      autoOnArrive: true,
    },
  }));
  assert.equal(getDevice(state, 2).name, '新微波爐');
  assert.equal(getDevice(state, 2).ratedW, 1200);

  ({ state } = executeCommand(state, { type: 'DEVICE_DELETE', payload: { deviceId: 2 } }));
  assert.equal(getDevice(state, 2), undefined);
});

test('T11 (房間 CRUD)：刪除仍有裝置的房間回 409；空房間可新增/改名/刪除', () => {
  let state = createSeedState();
  // 刪除廚房（有 D1, D2）→ 409
  assertEngineError(
    () => executeCommand(state, { type: 'ROOM_DELETE', payload: { roomId: 1 } }),
    409,
    'ROOM_HAS_DEVICES',
  );

  // 新增、修改、刪除空房間
  let result;
  ({ state, result } = executeCommand(state, { type: 'ROOM_CREATE', payload: { name: ' 書房 ' } }));
  assert.equal(result.outcome, 'CREATED');
  assert.equal(result.data.room.id, 5);
  assert.equal(result.data.room.name, '書房');

  ({ state, result } = executeCommand(state, { type: 'ROOM_UPDATE', payload: { roomId: 5, name: '陽台' } }));
  assert.equal(result.data.room.name, '陽台');

  ({ state, result } = executeCommand(state, { type: 'ROOM_DELETE', payload: { roomId: 5 } }));
  assert.equal(result.outcome, 'DELETED');
  assert.equal(state.rooms.find((r) => r.id === 5), undefined);

  // 不存在的房間回 404；空白名稱回 400
  assertEngineError(
    () => executeCommand(state, { type: 'ROOM_DELETE', payload: { roomId: 999 } }),
    404,
    'ROOM_NOT_FOUND',
  );
  assertEngineError(
    () => executeCommand(state, { type: 'ROOM_CREATE', payload: { name: '' } }),
    400,
    'INVALID_ROOM_NAME',
  );
});

test('T12 (重複回家/離家 DEC-7)：回 409 且狀態不變', () => {
  let state = createSeedState();
  // 初始不在家，觸發離家 → 409
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_LEAVE', payload: {} }, { now: FIXED_NOW }),
    409,
    'ALREADY_AWAY',
  );

  // 回家後再回家 → 409
  ({ state } = executeCommand(state, { type: 'SIM_ARRIVE', payload: {} }, { now: FIXED_NOW }));
  const snapshot = structuredClone(state);
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_ARRIVE', payload: {} }, { now: FIXED_NOW }),
    409,
    'ALREADY_HOME',
  );
  assert.deepEqual(state, snapshot);
});

test('T13 (可重現性)：相同操作序列執行兩次結果完全一致（時間戳除外）', () => {
  const ops = [
    ...getScenarioCommands('A'),
    { type: 'SIM_ARRIVE', payload: {} },
    { type: 'DEVICE_OFF', payload: { deviceId: 2 } },
    { type: 'SIM_LEAVE', payload: {} },
  ];

  const run1 = runSeq(createSeedState(), ops, '2026-12-16T01:00:00.000Z');
  const run2 = runSeq(createSeedState(), ops, '2026-12-16T09:30:00.000Z');

  assert.deepEqual(
    run1.state.devices,
    run2.state.devices,
  );
  assert.equal(
    buildStateView(run1.state).usage.currentW,
    buildStateView(run2.state).usage.currentW,
  );
  assert.deepEqual(
    run1.state.logs.map(({ time: _t, ...rest }) => rest),
    run2.state.logs.map(({ time: _t, ...rest }) => rest),
  );
  assert.deepEqual(
    run1.state.notifications.map(({ time: _t, ...rest }) => rest),
    run2.state.notifications.map(({ time: _t, ...rest }) => rest),
  );
});

test('T14 & getScenarioCommands：未知情境回 404，大小寫正規化且不汙染範本', () => {
  assertEngineError(() => getScenarioCommands('UNKNOWN'), 404, 'SCENARIO_NOT_FOUND');
  assertEngineError(() => getScenarioCommands(''), 404, 'SCENARIO_NOT_FOUND');

  const cmdsA = getScenarioCommands('a');
  assert.equal(cmdsA.length, 2);
  cmdsA.push({ type: 'SIM_ARRIVE', payload: {} });
  assert.equal(getScenarioCommands('A').length, 2, '不可汙染內部範本');
});

// ============================================================
// 額外邊界條件與 DEC 決策覆蓋測試
// ============================================================

test('DEC-2：同優先等級且可釋放功率相同時，依裝置 id 由小到大選取', () => {
  let state = createSeedState();
  // 新增兩個同為 p4、500W 可延後裝置 D7、D8，加上原本 D5 (p4, 500W)
  ({ state } = runSeq(state, [
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '烘衣機A',
        roomId: 4,
        type: 'deferrable',
        ratedW: 500,
        reducedW: null,
        priority: 4,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '烘衣機B',
        roomId: 4,
        type: 'deferrable',
        ratedW: 500,
        reducedW: null,
        priority: 4,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    // 開啟 D3(2000), D4(1500), D5(500), D7(500) -> 4700W (剩餘 300W)
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
    { type: 'DEVICE_ON', payload: { deviceId: 4 } },
    { type: 'DEVICE_ON', payload: { deviceId: 5 } },
    { type: 'DEVICE_ON', payload: { deviceId: 7 } },
    // 改 D4 OFF 讓剩餘 1800 -> 開 D8(500) -> 3700W -> 開 D4? 直接調整：
  ]));
  // 改容量到 3000? 不如直接測試：目前 4700W (D1 200, D3 2000, D4 1500, D5 500, D7 500)
  // 開啟 D8 (p4, 500W) 不會動到同級。改開 D2 (p2, 1500W)：需 1500, 剩 300, 缺 1200
  // 候選為 p4: D5(500, id=5), D7(500, id=7); p3: D3(1000), D4(800)
  // 若先關閉 D3 讓剩餘變 2300，不，開一個 p2 700W 的裝置，只需釋放 400W → 應只延後 id 最小的 D5，D7 維持 ON！
  ({ state } = executeCommand(state, {
    type: 'DEVICE_CREATE',
    payload: {
      name: '電鍋',
      roomId: 1,
      type: 'normal',
      ratedW: 700,
      reducedW: null,
      priority: 2,
      thermostatic: false,
      autoOnArrive: false,
    },
  }));
  // D9 (p2, 700W) 開啟：剩 300W，缺 400W → 候選 D5(p4,500,id=5) 與 D7(p4,500,id=7) → 選 D5，D7 不變！
  ({ state } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 9 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 9).state, 'ON');
  assert.equal(getDevice(state, 5).state, 'DELAYED');
  assert.equal(getDevice(state, 7).state, 'ON');
});

test('DEC-3：對 ON/DELAYED/REDUCED 裝置送開啟請求行為', () => {
  // 1. 對 ON 裝置送開啟 → NOOP，不新增 log
  let state = createSeedState();
  let res;
  ({ state, result: res } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 1 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'NOOP');
  assert.equal(state.logs.length, 0);

  // 2. 對 DELAYED 裝置重送開啟：仍放不下 → 維持 DELAYED 且只記 INFO、不加通知
  ({ state } = runSeq(state, [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
    { type: 'DEVICE_ON', payload: { deviceId: 4 } },
    { type: 'DEVICE_ON', payload: { deviceId: 6 } }, // DELAYED
  ]));
  const notifsBeforeRetry = state.notifications.length;
  const logsBeforeRetry = state.logs.length;
  ({ state, result: res } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 6 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'DELAYED');
  assert.equal(getDevice(state, 6).state, 'DELAYED');
  assert.equal(state.notifications.length, notifsBeforeRetry);
  assert.equal(state.logs.slice(logsBeforeRetry).every((l) => l.level === 'INFO'), true);

  // 3. 對 REDUCED 裝置送手動開啟（恢復全功率請求）：可讓較低優先讓位成功恢復
  let { state: s2 } = runSeq(createSeedState(), [
    { type: 'DEVICE_ON', payload: { deviceId: 2 } }, // 1700
    { type: 'DEVICE_ON', payload: { deviceId: 3 } }, // 3700
    { type: 'DEVICE_ON', payload: { deviceId: 4 } }, // 4400 (REDUCED 700)
    { type: 'DEVICE_ON', payload: { deviceId: 5 } }, // 4900 (ON 500)
  ]);
  // 剩餘 100W，D4(p3, REDUCED 700) 請求恢復全功率 (+800W)，候選只有 D5(p4, 500W) → 100+500=600 < 800 → 維持 REDUCED, INFO, 不動 D5
  const s2NotifsBefore = s2.notifications.length;
  ({ state: s2, result: res } = executeCommand(s2, { type: 'DEVICE_ON', payload: { deviceId: 4 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'UNCHANGED');
  assert.equal(getDevice(s2, 4).state, 'REDUCED');
  assert.equal(getDevice(s2, 5).state, 'ON');
  assert.equal(s2.notifications.length, s2NotifsBefore);

  // 若新增一台 300W p5 裝置讓總可釋放達 800W，再請求 D4 恢復全功率 → 應成功恢復且延後 D5 + 新裝置
  // 先關閉 D5 (4400W)，再把 D5 改回 ON 並將容量調為 5200 (剩 300 + D5 500 = 800 >= 800)
  ({ state: s2 } = executeCommand(s2, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 5200 } }, { now: FIXED_NOW }));
  // 注意 R4 檢查 D4: 4900 + 800 = 5700 > 5200*0.8 (4160)，所以 D4 仍為 REDUCED
  assert.equal(getDevice(s2, 4).state, 'REDUCED');
  ({ state: s2, result: res } = executeCommand(s2, { type: 'DEVICE_ON', payload: { deviceId: 4 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'RESTORED');
  assert.equal(getDevice(s2, 4).state, 'ON');
  assert.equal(getDevice(s2, 5).state, 'DELAYED');
  assert.equal(buildStateView(s2).usage.currentW, 5200);
});

test('DEC-6 & DEC-11：一次跨越 28 與 35°C（在家先自動開再高溫恢復；不在家僅高溫恢復）', () => {
  // DEC-6：在家，D2/D3 ON (3700W)，D4 OFF，溫度 25 → 36
  let { state } = runSeq(createSeedState(), [
    { type: 'SIM_ARRIVE', payload: {} }, // D2 ON, D3 ON, D4 REDUCED (4400)
    { type: 'DEVICE_OFF', payload: { deviceId: 4 } }, // 3700
  ]);
  const logsBefore = state.logs.length;
  ({ state } = executeCommand(state, { type: 'SIM_SET_TEMP', payload: { tempC: 36 } }, { now: FIXED_NOW }));
  // 第一步(28)：D4 以降載進入 REDUCED (WARNING)
  // 第二步(35)：D4 嘗試恢復全功率但 800 > 600 → 維持 REDUCED (INFO)
  assert.equal(getDevice(state, 4).state, 'REDUCED');
  const newLogs = state.logs.slice(logsBefore);
  const d4Logs = newLogs.filter((l) => l.deviceId === 4);
  assert.equal(d4Logs.length, 2);
  assert.equal(d4Logs[0].level, 'WARNING');
  assert.equal(d4Logs[1].level, 'INFO');

  // DEC-11：不在家，D3 REDUCED (透過降容 3000W 造成) 且 D4 OFF → 容量回 3000W、溫度 25 → 36
  let { state: s2 } = runSeq(createSeedState(), [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } }, // 2200
    { type: 'SIM_SET_CAPACITY', payload: { capacityW: 2000 } }, // 超載 2200>2000 → R5: D3 REDUCED (1200W)
    { type: 'SIM_SET_CAPACITY', payload: { capacityW: 2200 } }, // R4: 2200 > 2200*0.8 (1760) → D3 仍 REDUCED
  ]);
  assert.equal(s2.environment.home, false);
  assert.equal(getDevice(s2, 3).state, 'REDUCED');
  assert.equal(getDevice(s2, 4).state, 'OFF');

  ({ state: s2 } = executeCommand(s2, { type: 'SIM_SET_TEMP', payload: { tempC: 36 } }, { now: FIXED_NOW }));
  // 不在家：D4 不自動開；高溫跨越 35 不限在家：D3 恢復全功率 ON (2200W <= 2200W)！
  assert.equal(getDevice(s2, 4).state, 'OFF');
  assert.equal(getDevice(s2, 3).state, 'ON');
  assert.equal(buildStateView(s2).usage.currentW, 2200);
});

test('DEC-10：調低容量未超載不跑 R5/R4，但若跨越 80% 仍觸發 R2 警告', () => {
  let { state } = runSeq(createSeedState(), [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } }, // 2200
    { type: 'DEVICE_ON', payload: { deviceId: 4 } }, // 3700 (74%, 無警告)
  ]);
  assert.equal(buildStateView(state).usage.warningActive, false);

  ({ state } = executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 4000 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 3).state, 'ON');
  assert.equal(getDevice(state, 4).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 3700);
  assert.equal(buildStateView(state).usage.warningActive, true);
});

test('DEC-13 & FAILED 保護：離家不改 FAILED、手動關閉 FAILED 回 409、重複故障/非故障修復回 409', () => {
  let { state } = runSeq(createSeedState(), [
    { type: 'SIM_ARRIVE', payload: {} },
    { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 2 } }, // normal FAILED
    { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 3 } }, // reducible FAILED
  ]);

  // 對已 FAILED 裝置再故障 → 409
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 2 } }, { now: FIXED_NOW }),
    409,
    'ALREADY_FAILED',
  );
  // 對非 FAILED 裝置修復 → 409
  assertEngineError(
    () => executeCommand(state, { type: 'SIM_REPAIR_DEVICE', payload: { deviceId: 1 } }, { now: FIXED_NOW }),
    409,
    'DEVICE_NOT_FAILED',
  );
  // 對 FAILED 裝置手動關閉 → 409
  assertEngineError(
    () => executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 2 } }, { now: FIXED_NOW }),
    409,
    'DEVICE_FAILED',
  );

  // 離家：D2、D3 維持 FAILED，不可被改成 OFF；D4 轉為 OFF
  ({ state } = executeCommand(state, { type: 'SIM_LEAVE', payload: {} }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 2).state, 'FAILED');
  assert.equal(getDevice(state, 3).state, 'FAILED');
  assert.equal(getDevice(state, 4).state, 'OFF');

  // 故障亦可套用在 OFF 裝置（DEC-13）
  ({ state } = executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 5 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 5).state, 'FAILED');
});

test('DEC-16：必要裝置開啟走 R3（可讓較低優先讓位；仍放不下則拒絕發 CRITICAL）', () => {
  let state = createSeedState();
  // 建立一個 2000W 的必要裝置 D7（預設 OFF）與一個 2900W 一般裝置 D8
  ({ state } = runSeq(state, [
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '緊急抽水機',
        roomId: 4,
        type: 'essential',
        ratedW: 2000,
        reducedW: null,
        priority: 1,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '電熱水器',
        roomId: 1,
        type: 'normal',
        ratedW: 2900,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    // 開啟 D2(1500) + D8(2900) → 加上 D1(200) = 4600W (均為 normal/essential，無法讓位)
    { type: 'DEVICE_ON', payload: { deviceId: 2 } },
    { type: 'DEVICE_ON', payload: { deviceId: 8 } },
  ]));

  // 開啟必要裝置 D7(2000W) → 剩餘 400W、可釋放 0 → REJECTED + CRITICAL
  let res;
  ({ state, result: res } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 7 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'REJECTED');
  assert.equal(getDevice(state, 7).state, 'OFF');
  assert.equal(state.notifications[state.notifications.length - 1].level, 'CRITICAL');

  // 關閉 D8(2900W)，改開 D6(3000W, deferrable) → 4700W；再開 D7 → 延後 D6，D7 ON！
  ({ state } = runSeq(state, [
    { type: 'DEVICE_OFF', payload: { deviceId: 8 } },
    { type: 'DEVICE_ON', payload: { deviceId: 6 } },
  ]));
  ({ state, result: res } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 7 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'ON');
  assert.equal(getDevice(state, 7).state, 'ON');
  assert.equal(getDevice(state, 6).state, 'DELAYED');
  assert.equal(buildStateView(state).usage.currentW, 3700);
});

test('高溫保護與 R5 第一/第二階段：≥35°C 第一階段不降載溫控裝置，第二階段仍可強制關閉避免超載', () => {
  // D1(200), D3(2000 溫控), D4(1500 溫控), D5(500 可延後) → 4200W
  let { state } = runSeq(createSeedState(), [
    ...getScenarioCommands('D2'),
    { type: 'SIM_SET_TEMP', payload: { tempC: 36 } },
  ]);

  // 容量改為 3000W：
  // 第一階段：D5 → DELAYED (3700W)；D3/D4 受高溫保護不被降載
  // 第二階段：仍超載 3700 > 3000 → 同級(p3)取目前功率大者 D3(2000) 強制 OFF → 1700W <= 3000W 停止！
  ({ state } = executeCommand(state, { type: 'SIM_SET_CAPACITY', payload: { capacityW: 3000 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(state, 5).state, 'DELAYED');
  assert.equal(getDevice(state, 3).state, 'OFF');
  assert.equal(getDevice(state, 4).state, 'ON');
  assert.equal(buildStateView(state).usage.currentW, 1700);
  assert.ok(state.notifications.some((n) => n.kind === 'FORCE_OFF' && n.deviceId === 3));
});

test('80% 整數乘積邊界：剛好 80% 無警告且允許 R4 恢復；超過 80% 觸發警告且阻止 R4 恢復', () => {
  // 容量 5000W：4000W 剛好 80% → 無警告
  let { state } = runSeq(createSeedState(), [
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '剛好3800',
        roomId: 1,
        type: 'normal',
        ratedW: 3800,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    { type: 'DEVICE_ON', payload: { deviceId: 7 } }, // 200 + 3800 = 4000W (80.0%)
  ]);
  assert.equal(buildStateView(state).usage.currentW, 4000);
  assert.equal(buildStateView(state).usage.warningActive, false);

  // 再加 1W → 4001W → 觸發警告
  ({ state } = runSeq(state, [
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '小夜燈',
        roomId: 3,
        type: 'normal',
        ratedW: 1,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    { type: 'DEVICE_ON', payload: { deviceId: 8 } },
  ]));
  assert.equal(buildStateView(state).usage.currentW, 4001);
  assert.equal(buildStateView(state).usage.warningActive, true);

  // R4 邊界測試：容量 3333W（80% = 2666.4W），2666W 應恢復，2667W 不恢復
  let { state: s2 } = runSeq(createSeedState(), [
    { type: 'SIM_SET_CAPACITY', payload: { capacityW: 3333 } },
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '延後A',
        roomId: 4,
        type: 'deferrable',
        ratedW: 2466,
        reducedW: null,
        priority: 4,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '暫時負載',
        roomId: 2,
        type: 'normal',
        ratedW: 1000,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    { type: 'DEVICE_ON', payload: { deviceId: 8 } }, // 1200W
    { type: 'DEVICE_ON', payload: { deviceId: 7 } }, // 需 2466 > 剩 2133 → DELAYED
    { type: 'DEVICE_OFF', payload: { deviceId: 8 } }, // 剩 200W → 200+2466=2666, 2666*100 <= 3333*80 (266640) → 恢復！
  ]);
  assert.equal(getDevice(s2, 7).state, 'ON');
  assert.equal(buildStateView(s2).usage.currentW, 2666);
});

test('通知關閉、buildStateView 排序與 recentLogs 上限 20 筆、ctx.now 函式注入', () => {
  let tick = 0;
  const clock = () => `2026-12-16T12:00:${String(tick++).padStart(2, '0')}.000Z`;

  let state = createSeedState();
  // 反覆開關 D2 產生超過 20 筆 log
  for (let i = 0; i < 12; i++) {
    ({ state } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 2 } }, { now: clock }));
    ({ state } = executeCommand(state, { type: 'DEVICE_OFF', payload: { deviceId: 2 } }, { now: clock }));
  }
  assert.equal(state.logs.length, 24);

  const view = buildStateView(state);
  assert.equal(view.recentLogs.length, 20);
  assert.equal(view.recentLogs[0].seq, 24);
  assert.equal(view.recentLogs[19].seq, 5);
  assert.equal(view.recentLogs[0].time, '2026-12-16T12:00:23.000Z');

  // 產生可關閉通知並關閉它
  ({ state } = executeCommand(state, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 2 } }, { now: clock }));
  const notifId = state.notifications[0].id;
  ({ state } = executeCommand(state, { type: 'DISMISS_NOTIFICATION', payload: { notificationId: notifId } }, { now: clock }));
  assert.equal(state.notifications.length, 0);

  // 關閉不存在的通知回 404
  assertEngineError(
    () => executeCommand(state, { type: 'DISMISS_NOTIFICATION', payload: { notificationId: 9999 } }, { now: clock }),
    404,
    'NOTIFICATION_NOT_FOUND',
  );
});

test('R3 第 3 步釋放候選與連降載都放不下時拒絕 (CRITICAL + REJECTED)', () => {
  // 容量 3000W：D1(200) + D2(1500) + D5(500, p4) + D6? 改用自訂情境：
  // D1(200) + D2(1500) + D5(500, p4) = 2200W, 剩 800W
  // 新增一台可降載裝置 D7 (rated 2000, reduced 1000, p3)：
  // Step 1: 2000 <= 800 (否)
  // Step 2: 2000 <= 800 + 500 (否)
  // Step 3: 1000 <= 800 + 500 (是！需延後 D5 釋放 500W 讓剩餘變 1300W >= 1000W → D7 REDUCED)
  let { state } = runSeq(createSeedState(), [
    { type: 'SIM_SET_CAPACITY', payload: { capacityW: 3000 } },
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '除濕機',
        roomId: 2,
        type: 'reducible',
        ratedW: 2000,
        reducedW: 1000,
        priority: 3,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    { type: 'DEVICE_ON', payload: { deviceId: 2 } }, // 1700W
    { type: 'DEVICE_ON', payload: { deviceId: 5 } }, // 2200W
  ]);
  let res;
  ({ state, result: res } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 7 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'REDUCED');
  assert.equal(getDevice(state, 5).state, 'DELAYED');
  assert.equal(getDevice(state, 7).state, 'REDUCED');
  assert.equal(buildStateView(state).usage.currentW, 2700);

  // 此時剩 300W，無更低優先可釋放；再嘗試開啟 D4 (reducible, reducedW 700 > 300) → Step 5 REJECTED + CRITICAL
  ({ state, result: res } = executeCommand(state, { type: 'DEVICE_ON', payload: { deviceId: 4 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'REJECTED');
  assert.equal(getDevice(state, 4).state, 'OFF');
  assert.equal(buildStateView(state).usage.currentW, 2700);
  assert.equal(state.notifications[state.notifications.length - 1].level, 'CRITICAL');
});

test('R4 跳過放不下的較高優先裝置，繼續恢復放得下的較低優先裝置；與 DEC-10/DEC-12 驗證', () => {
  // D1(200) + D2(1500) + D3(2000) = 3700W → D4 REDUCED(700→4400) → D5(500→4900) → 洗碗機 D7(600, p4, deferrable) DELAYED
  // 關閉 D2(1500) → 3400W：R4 檢查 D4(p3, 需 800 → 4200 > 4000 跳過)，再檢查 D7(p4, 需 600 → 4000 <= 4000 恢復！)
  let { state: s } = runSeq(createSeedState(), [
    {
      type: 'DEVICE_CREATE',
      payload: {
        name: '洗碗機',
        roomId: 1,
        type: 'deferrable',
        ratedW: 600,
        reducedW: null,
        priority: 4,
        thermostatic: false,
        autoOnArrive: false,
      },
    },
    { type: 'DEVICE_ON', payload: { deviceId: 2 } }, // 1700
    { type: 'DEVICE_ON', payload: { deviceId: 3 } }, // 3700
    { type: 'DEVICE_ON', payload: { deviceId: 4 } }, // REDUCED → 4400
    { type: 'DEVICE_ON', payload: { deviceId: 5 } }, // ON → 4900
    { type: 'DEVICE_ON', payload: { deviceId: 7 } }, // 剩 100 → DELAYED (4900)
    { type: 'DEVICE_OFF', payload: { deviceId: 2 } }, // → 3400 → R4 跳過 D4(4200>4000), 恢復 D7(4000<=4000)!
  ]);
  assert.equal(getDevice(s, 4).state, 'REDUCED');
  assert.equal(getDevice(s, 7).state, 'ON');
  assert.equal(buildStateView(s).usage.currentW, 4000);
  assert.equal(buildStateView(s).usage.warningActive, false);

  // T10 補充：REDUCED 裝置不可修改/刪除
  assertEngineError(
    () => executeCommand(s, { type: 'DEVICE_UPDATE', payload: { deviceId: 4, name: '新臥室冷氣' } }),
    409,
    'DEVICE_NOT_OFF',
  );

  // T10 & DEC-12 補充：DELAYED 裝置不可刪除，但可手動關閉轉 OFF（且執行 R4 不報錯）
  let { state: s2 } = runSeq(createSeedState(), [
    { type: 'DEVICE_ON', payload: { deviceId: 6 } }, // 3200W
    { type: 'SIM_SET_CAPACITY', payload: { capacityW: 2000 } }, // R5: D6 DELAYED (200W)
  ]);
  assert.equal(getDevice(s2, 6).state, 'DELAYED');
  assertEngineError(
    () => executeCommand(s2, { type: 'DEVICE_DELETE', payload: { deviceId: 6 } }),
    409,
    'DEVICE_NOT_OFF',
  );
  ({ state: s2 } = executeCommand(s2, { type: 'DEVICE_OFF', payload: { deviceId: 6 } }, { now: FIXED_NOW }));
  assert.equal(getDevice(s2, 6).state, 'OFF');
});

test('狀態不可變性、未知指令/不存在 ID 錯誤處理與 DELAYED 重試成功', () => {
  const initial = createSeedState();
  const snapshot = structuredClone(initial);

  // 成功指令不汙染原始 state
  const { state: s1 } = executeCommand(initial, { type: 'DEVICE_ON', payload: { deviceId: 2 } }, { now: FIXED_NOW });
  assert.deepEqual(initial, snapshot);
  assert.equal(getDevice(s1, 2).state, 'ON');

  // 錯誤指令不汙染原始 state
  assertEngineError(() => executeCommand(initial, { type: 'NO_SUCH_CMD' }), 400, 'UNKNOWN_COMMAND');
  assertEngineError(() => executeCommand(initial, null), 400, 'INVALID_COMMAND');
  assertEngineError(() => executeCommand(initial, { type: 'DEVICE_ON', payload: { deviceId: 999 } }), 404, 'DEVICE_NOT_FOUND');
  assertEngineError(() => executeCommand(initial, { type: 'DEVICE_OFF', payload: { deviceId: 999 } }), 404, 'DEVICE_NOT_FOUND');
  assertEngineError(() => executeCommand(initial, { type: 'SIM_FAIL_DEVICE', payload: { deviceId: 999 } }), 404, 'DEVICE_NOT_FOUND');
  assertEngineError(() => executeCommand(initial, { type: 'SIM_REPAIR_DEVICE', payload: { deviceId: 999 } }), 404, 'DEVICE_NOT_FOUND');
  assertEngineError(() => executeCommand(initial, { type: 'DEVICE_UPDATE', payload: { deviceId: 999, name: 'x' } }), 404, 'DEVICE_NOT_FOUND');
  assertEngineError(() => executeCommand(initial, { type: 'DEVICE_DELETE', payload: { deviceId: 999 } }), 404, 'DEVICE_NOT_FOUND');
  assertEngineError(() => executeCommand(initial, { type: 'ROOM_UPDATE', payload: { roomId: 999, name: 'x' } }), 404, 'ROOM_NOT_FOUND');
  assert.deepEqual(initial, snapshot);

  // DELAYED 重試開啟成功 (DEC-3)：
  // D1(200) + D3(2000) + D4(1500) = 3700W → 開 D6(3000) DELAYED → 關 D4 → 2200W (D6 R4 需 5200>4000 維持 DELAYED)
  // 手動對 D6 送 DEVICE_ON：剩 2800W，不，改開容量 5200W (5200*0.8=4160, 2200+3000=5200>4160 → R4 不自動恢復，但手動 R3 剩 3000 >= 3000 → ON！)
  let { state: s2 } = runSeq(createSeedState(), [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
    { type: 'DEVICE_ON', payload: { deviceId: 4 } },
    { type: 'DEVICE_ON', payload: { deviceId: 6 } }, // DELAYED
    { type: 'DEVICE_OFF', payload: { deviceId: 4 } }, // 2200W, D6 仍 DELAYED
    { type: 'SIM_SET_CAPACITY', payload: { capacityW: 5200 } }, // 2200+3000=5200 > 4160 → R4 跳過，D6 仍 DELAYED
  ]);
  assert.equal(getDevice(s2, 6).state, 'DELAYED');
  let res;
  ({ state: s2, result: res } = executeCommand(s2, { type: 'DEVICE_ON', payload: { deviceId: 6 } }, { now: FIXED_NOW }));
  assert.equal(res.outcome, 'ON');
  assert.equal(getDevice(s2, 6).state, 'ON');
  assert.equal(buildStateView(s2).usage.currentW, 5200);
});

