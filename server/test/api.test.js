import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/repository.js';
import { createApp } from '../src/app.js';

async function startTestServer(db, options = {}) {
  let tick = 0;
  const now =
    options.now ??
    (() => {
      tick += 1;
      return `2026-12-16T10:00:${String(tick).padStart(2, '0')}.000Z`;
    });

  const app = createApp(db, {
    now,
    serveStatic: false,
    silentErrors: true,
    ...options,
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request(method, urlPath, body) {
    const init = { method, headers: {} };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, init);
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
  }

  return { server, baseUrl, request, close };
}

function getDevice(state, code) {
  return state.devices.find((d) => d.code === code);
}

describe('REST API 整合測試', () => {
  let db;
  let client;

  beforeEach(async () => {
    db = openDb(':memory:');
    client = await startTestServer(db);
  });

  afterEach(async () => {
    await client.close();
    db.close();
  });

  it('GET /api/state、/api/rooms、/api/devices、/api/logs 回傳正確初始資料', async () => {
    const stateRes = await client.request('GET', '/api/state');
    assert.equal(stateRes.status, 200);
    assert.deepEqual(stateRes.json.house, {
      capacityW: 5000,
      warnThresholdPct: 80,
      restoreCapPct: 80,
    });
    assert.deepEqual(stateRes.json.environment, { tempC: 25, home: false });
    assert.deepEqual(stateRes.json.usage, {
      currentW: 200,
      percent: 4,
      warningActive: false,
    });
    assert.equal(stateRes.json.rooms.length, 4);
    assert.equal(stateRes.json.devices.length, 6);
    assert.equal(getDevice(stateRes.json, 'D1').state, 'ON');
    assert.equal(getDevice(stateRes.json, 'D1').currentPowerW, 200);
    for (const code of ['D2', 'D3', 'D4', 'D5', 'D6']) {
      assert.equal(getDevice(stateRes.json, code).state, 'OFF');
      assert.equal(getDevice(stateRes.json, code).currentPowerW, 0);
    }
    assert.deepEqual(stateRes.json.notifications, []);
    assert.deepEqual(stateRes.json.recentLogs, []);

    const roomsRes = await client.request('GET', '/api/rooms');
    assert.equal(roomsRes.status, 200);
    assert.equal(roomsRes.json.rooms.length, 4);

    const devicesRes = await client.request('GET', '/api/devices');
    assert.equal(devicesRes.status, 200);
    assert.equal(devicesRes.json.devices.length, 6);

    const logsRes = await client.request('GET', '/api/logs');
    assert.equal(logsRes.status, 200);
    assert.deepEqual(logsRes.json, { logs: [] });
  });

  it('房間 CRUD 與例外處理（POST 201、PUT/DELETE 200、仍有裝置 409）', async () => {
    const createRes = await client.request('POST', '/api/rooms', { name: '書房' });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.ok, true);
    const createdRoom = createRes.json.state.rooms.find((r) => r.name === '書房');
    assert.ok(createdRoom);

    const updateRes = await client.request('PUT', `/api/rooms/${createdRoom.id}`, {
      name: '書房二樓',
    });
    assert.equal(updateRes.status, 200);
    assert.equal(
      updateRes.json.state.rooms.find((r) => r.id === createdRoom.id).name,
      '書房二樓',
    );

    const delNonEmpty = await client.request('DELETE', '/api/rooms/1');
    assert.equal(delNonEmpty.status, 409);
    assert.equal(delNonEmpty.json.ok, false);
    assert.ok(delNonEmpty.json.error.code);

    const delEmpty = await client.request('DELETE', `/api/rooms/${createdRoom.id}`);
    assert.equal(delEmpty.status, 200);
    assert.equal(
      delEmpty.json.state.rooms.some((r) => r.id === createdRoom.id),
      false,
    );

    const badId = await client.request('DELETE', '/api/rooms/abc');
    assert.equal(badId.status, 400);

    const notFound = await client.request('DELETE', '/api/rooms/999');
    assert.equal(notFound.status, 404);
  });

  it('裝置 CRUD、輸入驗證 400 與非 OFF 禁止編輯/刪除 409', async () => {
    const createRes = await client.request('POST', '/api/devices', {
      name: '除濕機',
      roomId: 2,
      type: 'normal',
      ratedW: 400,
      reducedW: null,
      priority: 3,
      thermostatic: false,
      autoOnArrive: false,
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.ok, true);
    const created = createRes.json.state.devices.find((d) => d.name === '除濕機');
    assert.ok(created);
    assert.equal(created.state, 'OFF');
    assert.equal(created.code, `D${created.id}`);

    const updateRes = await client.request('PUT', `/api/devices/${created.id}`, {
      name: '客廳除濕機',
      roomId: 2,
      type: 'normal',
      ratedW: 450,
      reducedW: null,
      priority: 3,
      thermostatic: false,
      autoOnArrive: false,
    });
    assert.equal(updateRes.status, 200);
    assert.equal(
      updateRes.json.state.devices.find((d) => d.id === created.id).ratedW,
      450,
    );

    // 開啟後不可編輯或刪除
    const onRes = await client.request('POST', `/api/devices/${created.id}/on`);
    assert.equal(onRes.status, 200);
    assert.equal(
      onRes.json.state.devices.find((d) => d.id === created.id).state,
      'ON',
    );

    const editWhileOn = await client.request('PUT', `/api/devices/${created.id}`, {
      name: '不該成功',
      roomId: 2,
      type: 'normal',
      ratedW: 500,
      reducedW: null,
      priority: 3,
      thermostatic: false,
      autoOnArrive: false,
    });
    assert.equal(editWhileOn.status, 409);

    const delWhileOn = await client.request('DELETE', `/api/devices/${created.id}`);
    assert.equal(delWhileOn.status, 409);

    // 關閉後即可刪除
    await client.request('POST', `/api/devices/${created.id}/off`);
    const delAfterOff = await client.request('DELETE', `/api/devices/${created.id}`);
    assert.equal(delAfterOff.status, 200);
    assert.equal(
      delAfterOff.json.state.devices.some((d) => d.id === created.id),
      false,
    );

    // 不合法設定回 400
    const badCases = [
      {
        name: '功率零',
        roomId: 1,
        type: 'normal',
        ratedW: 0,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: false,
      },
      {
        name: '降載等於額定',
        roomId: 1,
        type: 'reducible',
        ratedW: 1000,
        reducedW: 1000,
        priority: 3,
        thermostatic: false,
        autoOnArrive: false,
      },
      {
        name: '優先越界',
        roomId: 1,
        type: 'normal',
        ratedW: 500,
        reducedW: null,
        priority: 6,
        thermostatic: false,
        autoOnArrive: false,
      },
      {
        name: '必要非優先1',
        roomId: 1,
        type: 'essential',
        ratedW: 300,
        reducedW: null,
        priority: 2,
        thermostatic: false,
        autoOnArrive: false,
      },
    ];
    for (const payload of badCases) {
      const r = await client.request('POST', '/api/devices', payload);
      assert.equal(r.status, 400, `Expected 400 for ${payload.name}`);
      assert.equal(r.json.ok, false);
    }
  });

  it('R1 必要裝置保護與必要裝置故障通知不可關閉、修復自動移除', async () => {
    const offEssential = await client.request('POST', '/api/devices/1/off');
    assert.equal(offEssential.status, 409);

    const failRes = await client.request('POST', '/api/sim/devices/1/fail');
    assert.equal(failRes.status, 200);
    assert.equal(failRes.json.state.usage.currentW, 0);
    const critNotif = failRes.json.state.notifications.find(
      (n) => n.deviceId === 1 && n.dismissible === false,
    );
    assert.ok(critNotif);

    const dismissBlocked = await client.request(
      'POST',
      `/api/notifications/${critNotif.id}/dismiss`,
    );
    assert.equal(dismissBlocked.status, 409);

    const repairRes = await client.request('POST', '/api/sim/devices/1/repair');
    assert.equal(repairRes.status, 200);
    assert.equal(getDevice(repairRes.json.state, 'D1').state, 'OFF');
    assert.equal(
      repairRes.json.state.notifications.some((n) => n.id === critNotif.id),
      false,
    );

    const onRes = await client.request('POST', '/api/devices/1/on');
    assert.equal(onRes.status, 200);
    assert.equal(getDevice(onRes.json.state, 'D1').state, 'ON');
    assert.equal(onRes.json.state.usage.currentW, 200);
  });

  it('情境 A：回家尖峰完整流程與重複回家 409', async () => {
    const initRes = await client.request('POST', '/api/sim/scenarios/A');
    assert.equal(initRes.status, 200);
    assert.equal(initRes.json.state.usage.currentW, 3700);
    assert.equal(initRes.json.state.usage.warningActive, false);

    const arriveRes = await client.request('POST', '/api/sim/arrive');
    assert.equal(arriveRes.status, 200);
    assert.equal(arriveRes.json.state.usage.currentW, 4900);
    assert.equal(arriveRes.json.state.usage.warningActive, true);
    assert.equal(getDevice(arriveRes.json.state, 'D2').state, 'ON');
    assert.equal(getDevice(arriveRes.json.state, 'D3').state, 'ON');
    assert.equal(getDevice(arriveRes.json.state, 'D4').state, 'REDUCED');
    assert.equal(getDevice(arriveRes.json.state, 'D5').state, 'ON');
    assert.equal(getDevice(arriveRes.json.state, 'D6').state, 'DELAYED');

    // 重複回家應回 409
    const dupArrive = await client.request('POST', '/api/sim/arrive');
    assert.equal(dupArrive.status, 409);

    // 關閉 D2
    const offD2 = await client.request('POST', '/api/devices/2/off');
    assert.equal(offD2.status, 200);
    assert.equal(offD2.json.state.usage.currentW, 3400);
    assert.equal(offD2.json.state.usage.warningActive, false);
    assert.equal(getDevice(offD2.json.state, 'D4').state, 'REDUCED');
    assert.equal(getDevice(offD2.json.state, 'D6').state, 'DELAYED');

    // 離家
    const leaveRes = await client.request('POST', '/api/sim/leave');
    assert.equal(leaveRes.status, 200);
    assert.equal(getDevice(leaveRes.json.state, 'D3').state, 'OFF');
    assert.equal(getDevice(leaveRes.json.state, 'D4').state, 'OFF');
    assert.equal(getDevice(leaveRes.json.state, 'D6').state, 'ON');
    assert.equal(leaveRes.json.state.usage.currentW, 3700);
  });

  it('情境 B：高溫保護下 R3 拒絕回 HTTP 200 且 outcome 為 REJECTED', async () => {
    const initRes = await client.request('POST', '/api/sim/scenarios/B');
    assert.equal(initRes.status, 200);
    assert.equal(initRes.json.state.usage.currentW, 3700);

    const onD2 = await client.request('POST', '/api/devices/2/on');
    assert.equal(onD2.status, 200);
    assert.equal(getDevice(onD2.json.state, 'D3').state, 'REDUCED');
    assert.equal(getDevice(onD2.json.state, 'D2').state, 'ON');
    assert.equal(onD2.json.state.usage.currentW, 4200);

    const offD2 = await client.request('POST', '/api/devices/2/off');
    assert.equal(offD2.status, 200);
    assert.equal(getDevice(offD2.json.state, 'D3').state, 'ON');
    assert.equal(offD2.json.state.usage.currentW, 3700);

    const tempRes = await client.request('PUT', '/api/sim/temperature', { tempC: 36 });
    assert.equal(tempRes.status, 200);

    const rejectedRes = await client.request('POST', '/api/devices/2/on');
    assert.equal(rejectedRes.status, 200);
    assert.equal(rejectedRes.json.ok, true);
    assert.equal(rejectedRes.json.outcome, 'REJECTED');
    assert.equal(getDevice(rejectedRes.json.state, 'D2').state, 'OFF');
    assert.equal(rejectedRes.json.state.usage.currentW, 3700);

    const critNotif = rejectedRes.json.state.notifications.find(
      (n) => n.level === 'CRITICAL' && n.dismissible === true,
    );
    assert.ok(critNotif);

    // 可關閉的 CRITICAL 通知應能透過 API 關閉
    const dismissRes = await client.request(
      'POST',
      `/api/notifications/${critNotif.id}/dismiss`,
    );
    assert.equal(dismissRes.status, 200);
    assert.equal(
      dismissRes.json.state.notifications.some((n) => n.id === critNotif.id),
      false,
    );
  });

  it('情境 C、D1、D2 與 GET /api/logs 篩選與排序', async () => {
    // 情境 C
    const initC = await client.request('POST', '/api/sim/scenarios/C');
    assert.equal(initC.status, 200);
    const t30Away = await client.request('PUT', '/api/sim/temperature', { tempC: 30 });
    assert.equal(t30Away.status, 200);
    assert.equal(getDevice(t30Away.json.state, 'D3').state, 'OFF');
    await client.request('PUT', '/api/sim/temperature', { tempC: 25 });
    await client.request('POST', '/api/sim/arrive');
    await client.request('POST', '/api/devices/2/off');
    await client.request('POST', '/api/devices/3/off');
    await client.request('POST', '/api/devices/4/off');
    const t30Home = await client.request('PUT', '/api/sim/temperature', { tempC: 30 });
    assert.equal(getDevice(t30Home.json.state, 'D3').state, 'ON');
    assert.equal(getDevice(t30Home.json.state, 'D4').state, 'ON');
    await client.request('POST', '/api/devices/4/off');
    const t33Home = await client.request('PUT', '/api/sim/temperature', { tempC: 33 });
    assert.equal(getDevice(t33Home.json.state, 'D4').state, 'OFF');

    // 情境 D1
    const initD1 = await client.request('POST', '/api/sim/scenarios/D1');
    assert.equal(initD1.status, 200);
    assert.equal(initD1.json.state.usage.currentW, 2700);
    const failD3 = await client.request('POST', '/api/sim/devices/3/fail');
    assert.equal(failD3.status, 200);
    assert.equal(getDevice(failD3.json.state, 'D3').state, 'FAILED');
    assert.equal(getDevice(failD3.json.state, 'D6').state, 'ON');
    assert.equal(failD3.json.state.usage.currentW, 3700);
    const onFailed = await client.request('POST', '/api/devices/3/on');
    assert.equal(onFailed.status, 409);
    assert.match(onFailed.json.error.message, /裝置故障中/);
    const repairD3 = await client.request('POST', '/api/sim/devices/3/repair');
    assert.equal(repairD3.status, 200);
    assert.equal(getDevice(repairD3.json.state, 'D3').state, 'OFF');

    // 情境 D2
    const initD2 = await client.request('POST', '/api/sim/scenarios/D2');
    assert.equal(initD2.status, 200);
    assert.equal(initD2.json.state.usage.currentW, 4200);
    const cap3000 = await client.request('PUT', '/api/sim/capacity', { capacityW: 3000 });
    assert.equal(cap3000.status, 200);
    assert.equal(cap3000.json.state.usage.currentW, 2700);
    assert.equal(getDevice(cap3000.json.state, 'D5').state, 'DELAYED');
    assert.equal(getDevice(cap3000.json.state, 'D3').state, 'REDUCED');
    const cap800 = await client.request('PUT', '/api/sim/capacity', { capacityW: 800 });
    assert.equal(cap800.status, 400);
    const cap5000 = await client.request('PUT', '/api/sim/capacity', { capacityW: 5000 });
    assert.equal(cap5000.status, 200);
    assert.equal(getDevice(cap5000.json.state, 'D3').state, 'ON');
    assert.equal(getDevice(cap5000.json.state, 'D5').state, 'DELAYED');
    assert.equal(cap5000.json.state.usage.currentW, 3700);

    // 驗證 GET /api/logs 降冪與篩選
    const allLogs = await client.request('GET', '/api/logs');
    assert.equal(allLogs.status, 200);
    assert.ok(allLogs.json.logs.length > 2);
    for (let i = 1; i < allLogs.json.logs.length; i += 1) {
      assert.ok(allLogs.json.logs[i - 1].seq > allLogs.json.logs[i].seq);
    }

    const warnLogs = await client.request('GET', '/api/logs?level=WARNING');
    assert.equal(warnLogs.status, 200);
    assert.ok(warnLogs.json.logs.length >= 1);
    assert.ok(warnLogs.json.logs.every((l) => l.level === 'WARNING'));

    const limitedLogs = await client.request('GET', '/api/logs?limit=2');
    assert.equal(limitedLogs.status, 200);
    assert.equal(limitedLogs.json.logs.length, 2);

    const badLevel = await client.request('GET', '/api/logs?level=NOPE');
    assert.equal(badLevel.status, 400);
    const badLimit = await client.request('GET', '/api/logs?limit=0');
    assert.equal(badLimit.status, 400);
  });

  it('重置、未知情境不破壞狀態、非法 JSON 與 404 錯誤處理', async () => {
    await client.request('POST', '/api/sim/arrive');

    const badScenario = await client.request('POST', '/api/sim/scenarios/NOT_EXIST');
    assert.equal(badScenario.status, 404);
    assert.equal(badScenario.json.ok, false);

    // 確認未知情境未把狀態重置
    const afterBad = await client.request('GET', '/api/state');
    assert.equal(afterBad.json.environment.home, true);

    // 非法 JSON 回 400
    const badJson = await client.request('POST', '/api/rooms', '{not-valid-json');
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.ok, false);
    assert.equal(badJson.json.error.code, 'INVALID_JSON');

    // 不存在的 API 路徑回 JSON 404
    const notFoundApi = await client.request('GET', '/api/nonexistent-route');
    assert.equal(notFoundApi.status, 404);
    assert.equal(notFoundApi.json.ok, false);

    // 重置回初始狀態
    const resetRes = await client.request('POST', '/api/sim/reset');
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.json.state.environment.home, false);
    assert.equal(resetRes.json.state.usage.currentW, 200);
    assert.deepEqual(resetRes.json.state.recentLogs, []);
    assert.deepEqual(resetRes.json.state.notifications, []);
  });

  it('SQLite 檔案資料庫重啟持久化驗證', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-home-db-'));
    const dbFile = path.join(tmpDir, 'test.db');

    try {
      const db1 = openDb(dbFile);
      const srv1 = await startTestServer(db1);
      try {
        const roomRes = await srv1.request('POST', '/api/rooms', { name: '陽台' });
        assert.equal(roomRes.status, 201);
        const arriveRes = await srv1.request('POST', '/api/sim/arrive');
        assert.equal(arriveRes.status, 200);
      } finally {
        await srv1.close();
        db1.close();
      }

      // 重新開啟同一份 SQLite 檔案與新的 app 實例
      const db2 = openDb(dbFile);
      const srv2 = await startTestServer(db2);
      try {
        const stateRes = await srv2.request('GET', '/api/state');
        assert.equal(stateRes.status, 200);
        assert.equal(stateRes.json.environment.home, true);
        assert.equal(
          stateRes.json.rooms.some((r) => r.name === '陽台'),
          true,
        );
        assert.equal(stateRes.json.usage.currentW, 4400);

        const logsRes = await srv2.request('GET', '/api/logs');
        assert.equal(logsRes.status, 200);
        assert.ok(logsRes.json.logs.length > 0);
      } finally {
        await srv2.close();
        db2.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('T2 R5 第二階段強制關閉、T3 恢復被拒不發通知、T7 容量下限與 T8 邊界值驗證', async () => {
    // T2: 回家 (4400W: D1 200, D2 1500, D3 2000, D4 700) -> 容量改 1000
    await client.request('POST', '/api/sim/arrive');
    const cap1000 = await client.request('PUT', '/api/sim/capacity', { capacityW: 1000 });
    assert.equal(cap1000.status, 200);
    assert.equal(cap1000.json.state.usage.currentW, 200);
    assert.equal(cap1000.json.state.usage.warningActive, false);
    assert.equal(getDevice(cap1000.json.state, 'D1').state, 'ON');
    assert.equal(getDevice(cap1000.json.state, 'D2').state, 'OFF');
    assert.equal(getDevice(cap1000.json.state, 'D3').state, 'OFF');
    assert.equal(getDevice(cap1000.json.state, 'D4').state, 'OFF');

    // T3: 重置 -> 回家 (D4 REDUCED, 4400W) -> 溫度 25 -> 36，D4 恢復失敗不產生新通知
    await client.request('POST', '/api/sim/reset');
    const arrive2 = await client.request('POST', '/api/sim/arrive');
    const notifCountBefore = arrive2.json.state.notifications.length;
    const hot = await client.request('PUT', '/api/sim/temperature', { tempC: 36 });
    assert.equal(hot.status, 200);
    assert.equal(getDevice(hot.json.state, 'D4').state, 'REDUCED');
    assert.equal(hot.json.state.notifications.length, notifCountBefore);

    // T7: DEC-4 必要裝置容量下限
    await client.request('POST', '/api/sim/reset');
    const addEssential = await client.request('POST', '/api/devices', {
      name: '醫療設備',
      roomId: 3,
      type: 'essential',
      ratedW: 900,
      reducedW: null,
      priority: 1,
      thermostatic: false,
      autoOnArrive: false,
    });
    assert.equal(addEssential.status, 201);
    const capTooLow = await client.request('PUT', '/api/sim/capacity', { capacityW: 1000 });
    assert.equal(capTooLow.status, 400);
    assert.equal(capTooLow.json.ok, false);

    // T8: 溫度/容量邊界與非法 body 結構
    for (const tempC of [51, -11, 'abc']) {
      const r = await client.request('PUT', '/api/sim/temperature', { tempC });
      assert.equal(r.status, 400);
    }
    for (const capacityW of [999, 10001, 'xyz']) {
      const r = await client.request('PUT', '/api/sim/capacity', { capacityW });
      assert.equal(r.status, 400);
    }
    const arrayBody = await client.request('POST', '/api/rooms', '[]');
    assert.equal(arrayBody.status, 400);

    // 未在家時離家、對非 FAILED 修復回 409
    const leaveWhenAway = await client.request('POST', '/api/sim/leave');
    assert.equal(leaveWhenAway.status, 409);
    const repairNormal = await client.request('POST', '/api/sim/devices/2/repair');
    assert.equal(repairNormal.status, 409);
  });

  it('T13 可重現性：情境 A 執行兩次產生一致狀態與紀錄訊息序列', async () => {
    async function runScenarioA() {
      await client.request('POST', '/api/sim/scenarios/A');
      await client.request('POST', '/api/sim/arrive');
      await client.request('POST', '/api/devices/2/off');
      const finalRes = await client.request('POST', '/api/sim/leave');
      const logsRes = await client.request('GET', '/api/logs');
      return {
        usage: finalRes.json.state.usage,
        devices: finalRes.json.state.devices.map((d) => ({
          code: d.code,
          state: d.state,
          currentPowerW: d.currentPowerW,
        })),
        logSeqMessages: logsRes.json.logs.map((l) => ({
          seq: l.seq,
          level: l.level,
          message: l.message,
          usageBeforeW: l.usageBeforeW,
          usageAfterW: l.usageAfterW,
        })),
      };
    }

    const first = await runScenarioA();
    const second = await runScenarioA();
    assert.deepEqual(second, first);
  });

  it('靜態檔與 SPA fallback 正常運作，且未知 /api/* 維持 JSON 404', async () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-home-dist-'));
    fs.writeFileSync(
      path.join(tmpDist, 'index.html'),
      '<!doctype html><html><body>SPA_INDEX_OK</body></html>',
      'utf8',
    );

    const staticDb = openDb(':memory:');
    const staticSrv = await startTestServer(staticDb, {
      serveStatic: true,
      clientDistDir: tmpDist,
    });

    try {
      const rootRes = await staticSrv.request('GET', '/');
      assert.equal(rootRes.status, 200);
      assert.match(rootRes.text, /SPA_INDEX_OK/);

      const simRouteRes = await staticSrv.request('GET', '/sim');
      assert.equal(simRouteRes.status, 200);
      assert.match(simRouteRes.text, /SPA_INDEX_OK/);

      const apiStateRes = await staticSrv.request('GET', '/api/state');
      assert.equal(apiStateRes.status, 200);
      assert.equal(apiStateRes.json.house.capacityW, 5000);

      const unknownApiRes = await staticSrv.request('GET', '/api/not-found');
      assert.equal(unknownApiRes.status, 404);
      assert.equal(unknownApiRes.json.ok, false);
      assert.equal(unknownApiRes.json.error.code, 'NOT_FOUND');
    } finally {
      await staticSrv.close();
      staticDb.close();
      fs.rmSync(tmpDist, { recursive: true, force: true });
    }
  });
});
