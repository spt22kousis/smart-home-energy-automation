import { Router } from 'express';
import {
  EngineError,
  buildStateView,
  executeCommand,
  getScenarioCommands,
} from '../engine/index.js';
import { loadState, resetDb, saveState } from '../db/repository.js';

const VALID_LOG_LEVELS = new Set(['INFO', 'WARNING', 'CRITICAL']);

function parsePositiveIntId(raw, label) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new EngineError('INVALID_ID', `無效的${label}`, 400);
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 1) {
    throw new EngineError('INVALID_ID', `無效的${label}`, 400);
  }
  return num;
}

function requireJsonObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new EngineError('INVALID_BODY', '請求內容必須為 JSON 物件', 400);
  }
  return body;
}

export function createApiRouter(db, options = {}) {
  const router = Router();
  const getNow = typeof options.now === 'function' ? options.now : () => new Date().toISOString();

  let currentState = loadState(db);

  function executeAndPersist(command, res, statusCode = 200) {
    const { state: nextState, result } = executeCommand(currentState, command, { now: getNow });
    saveState(db, nextState);
    currentState = nextState;

    const payload = {
      ok: true,
      message: result.message,
      outcome: result.outcome,
      state: buildStateView(currentState),
    };
    if (result.data !== undefined) {
      payload.data = result.data;
    }
    return res.status(statusCode).json(payload);
  }

  // --- State & Logs ---

  router.get('/state', (_req, res) => {
    res.status(200).json(buildStateView(currentState));
  });

  router.get('/logs', (req, res) => {
    const { level, limit } = req.query;

    let logs = [...currentState.logs].sort((a, b) => b.seq - a.seq);

    if (level !== undefined && String(level).trim() !== '') {
      const normalized = String(level).trim().toUpperCase();
      if (normalized !== 'ALL') {
        if (!VALID_LOG_LEVELS.has(normalized)) {
          throw new EngineError('INVALID_QUERY', 'level 參數必須為 INFO、WARNING 或 CRITICAL', 400);
        }
        logs = logs.filter((entry) => entry.level === normalized);
      }
    }

    if (limit !== undefined && String(limit).trim() !== '') {
      const rawLimit = String(limit).trim();
      if (!/^\d+$/.test(rawLimit)) {
        throw new EngineError('INVALID_QUERY', 'limit 參數必須為正整數', 400);
      }
      const parsedLimit = Number(rawLimit);
      if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1) {
        throw new EngineError('INVALID_QUERY', 'limit 參數必須為正整數', 400);
      }
      logs = logs.slice(0, parsedLimit);
    }

    res.status(200).json({ logs });
  });

  // --- Rooms CRUD ---

  router.get('/rooms', (_req, res) => {
    res.status(200).json({ rooms: buildStateView(currentState).rooms });
  });

  router.post('/rooms', (req, res) => {
    const body = requireJsonObject(req.body);
    return executeAndPersist({ type: 'ROOM_CREATE', payload: { name: body.name } }, res, 201);
  });

  router.put('/rooms/:id', (req, res) => {
    const roomId = parsePositiveIntId(req.params.id, '房間編號');
    const body = requireJsonObject(req.body);
    return executeAndPersist(
      { type: 'ROOM_UPDATE', payload: { roomId, name: body.name } },
      res,
      200,
    );
  });

  router.delete('/rooms/:id', (req, res) => {
    const roomId = parsePositiveIntId(req.params.id, '房間編號');
    return executeAndPersist({ type: 'ROOM_DELETE', payload: { roomId } }, res, 200);
  });

  // --- Devices CRUD & Manual Control ---

  router.get('/devices', (_req, res) => {
    res.status(200).json({ devices: buildStateView(currentState).devices });
  });

  router.post('/devices', (req, res) => {
    const body = requireJsonObject(req.body);
    return executeAndPersist(
      {
        type: 'DEVICE_CREATE',
        payload: {
          name: body.name,
          roomId: body.roomId,
          type: body.type,
          ratedW: body.ratedW,
          reducedW: body.reducedW,
          priority: body.priority,
          thermostatic: body.thermostatic,
          autoOnArrive: body.autoOnArrive,
        },
      },
      res,
      201,
    );
  });

  router.put('/devices/:id', (req, res) => {
    const deviceId = parsePositiveIntId(req.params.id, '裝置編號');
    const body = requireJsonObject(req.body);
    return executeAndPersist(
      {
        type: 'DEVICE_UPDATE',
        payload: {
          deviceId,
          name: body.name,
          roomId: body.roomId,
          type: body.type,
          ratedW: body.ratedW,
          reducedW: body.reducedW,
          priority: body.priority,
          thermostatic: body.thermostatic,
          autoOnArrive: body.autoOnArrive,
        },
      },
      res,
      200,
    );
  });

  router.delete('/devices/:id', (req, res) => {
    const deviceId = parsePositiveIntId(req.params.id, '裝置編號');
    return executeAndPersist({ type: 'DEVICE_DELETE', payload: { deviceId } }, res, 200);
  });

  router.post('/devices/:id/on', (req, res) => {
    const deviceId = parsePositiveIntId(req.params.id, '裝置編號');
    return executeAndPersist({ type: 'DEVICE_ON', payload: { deviceId } }, res, 200);
  });

  router.post('/devices/:id/off', (req, res) => {
    const deviceId = parsePositiveIntId(req.params.id, '裝置編號');
    return executeAndPersist({ type: 'DEVICE_OFF', payload: { deviceId } }, res, 200);
  });

  // --- Notifications ---

  router.post('/notifications/:id/dismiss', (req, res) => {
    const notificationId = parsePositiveIntId(req.params.id, '通知編號');
    return executeAndPersist(
      { type: 'DISMISS_NOTIFICATION', payload: { notificationId } },
      res,
      200,
    );
  });

  // --- Simulation Controls ---

  router.post('/sim/arrive', (_req, res) => {
    return executeAndPersist({ type: 'SIM_ARRIVE', payload: {} }, res, 200);
  });

  router.post('/sim/leave', (_req, res) => {
    return executeAndPersist({ type: 'SIM_LEAVE', payload: {} }, res, 200);
  });

  router.put('/sim/temperature', (req, res) => {
    const body = requireJsonObject(req.body);
    return executeAndPersist({ type: 'SIM_SET_TEMP', payload: { tempC: body.tempC } }, res, 200);
  });

  router.put('/sim/capacity', (req, res) => {
    const body = requireJsonObject(req.body);
    return executeAndPersist(
      { type: 'SIM_SET_CAPACITY', payload: { capacityW: body.capacityW } },
      res,
      200,
    );
  });

  router.post('/sim/devices/:id/fail', (req, res) => {
    const deviceId = parsePositiveIntId(req.params.id, '裝置編號');
    return executeAndPersist({ type: 'SIM_FAIL_DEVICE', payload: { deviceId } }, res, 200);
  });

  router.post('/sim/devices/:id/repair', (req, res) => {
    const deviceId = parsePositiveIntId(req.params.id, '裝置編號');
    return executeAndPersist({ type: 'SIM_REPAIR_DEVICE', payload: { deviceId } }, res, 200);
  });

  router.post('/sim/scenarios/:name', (req, res) => {
    const scenarioName = String(req.params.name ?? '').trim().toUpperCase();
    // Validate scenario name BEFORE resetting database so invalid names do not wipe state
    const commands = getScenarioCommands(scenarioName);

    let nextState = resetDb(db);
    for (const cmd of commands) {
      const out = executeCommand(nextState, cmd, { now: getNow });
      nextState = out.state;
    }

    saveState(db, nextState);
    currentState = nextState;

    return res.status(200).json({
      ok: true,
      message: `已載入情境 ${scenarioName} 初始條件`,
      outcome: 'OK',
      data: {
        scenario: scenarioName,
        stepsExecuted: commands.length,
      },
      state: buildStateView(currentState),
    });
  });

  router.post('/sim/reset', (_req, res) => {
    const nextState = resetDb(db);
    currentState = nextState;
    return res.status(200).json({
      ok: true,
      message: '系統已重置為初始狀態',
      outcome: 'OK',
      state: buildStateView(currentState),
    });
  });

  return router;
}
