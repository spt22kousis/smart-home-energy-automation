import {
  RESTORE_CAP_PCT,
  WARN_THRESHOLD_PCT,
} from './constants.js';
import { EngineError } from './errors.js';
import {
  handleDeviceCreate,
  handleDeviceDelete,
  handleDeviceUpdate,
  handleRoomCreate,
  handleRoomDelete,
  handleRoomUpdate,
} from './config.js';
import {
  handleDeviceOff,
  handleDeviceOn,
  handleDismissNotification,
  handleSimArrive,
  handleSimFailDevice,
  handleSimLeave,
  handleSimRepairDevice,
  handleSimSetCapacity,
  handleSimSetTemp,
} from './events.js';
import { reconcileWarningThreshold } from './log.js';
import {
  calcUsagePercent,
  getCurrentUsageW,
  getDevicePowerW,
  isWarningActive,
} from './power.js';

export { EngineError };
export * from './constants.js';

function extractPayload(command) {
  if (command.payload && typeof command.payload === 'object') {
    return command.payload;
  }
  // 向下相容扁平傳參（DEVICE_CREATE / DEVICE_UPDATE 須透過 payload.type 或 deviceType 避免與 command.type 衝突）
  const { type: _cmdType, deviceType, ...rest } = command;
  if (deviceType !== undefined) {
    return { ...rest, type: deviceType };
  }
  return rest;
}

const COMMAND_HANDLERS = {
  DEVICE_ON: handleDeviceOn,
  DEVICE_OFF: handleDeviceOff,
  SIM_ARRIVE: handleSimArrive,
  SIM_LEAVE: handleSimLeave,
  SIM_SET_TEMP: handleSimSetTemp,
  SIM_SET_CAPACITY: handleSimSetCapacity,
  SIM_FAIL_DEVICE: handleSimFailDevice,
  SIM_REPAIR_DEVICE: handleSimRepairDevice,
  DISMISS_NOTIFICATION: handleDismissNotification,
  ROOM_CREATE: handleRoomCreate,
  ROOM_UPDATE: handleRoomUpdate,
  ROOM_DELETE: handleRoomDelete,
  DEVICE_CREATE: handleDeviceCreate,
  DEVICE_UPDATE: handleDeviceUpdate,
  DEVICE_DELETE: handleDeviceDelete,
};

export function executeCommand(state, command, ctx = {}) {
  if (!command || typeof command !== 'object' || typeof command.type !== 'string') {
    throw new EngineError('INVALID_COMMAND', '無效的指令格式', 400);
  }

  const handler = COMMAND_HANDLERS[command.type];
  if (!handler) {
    throw new EngineError('UNKNOWN_COMMAND', `不支援的指令類型：${command.type}`, 400);
  }

  // 先 deep clone，確保任何錯誤都不會汙染原始 state
  const nextState = structuredClone(state);
  const prevWarningActive = Boolean(nextState.warningActive);
  const cmdUsageBeforeW = getCurrentUsageW(nextState);
  const payload = extractPayload(command);

  const result = handler(nextState, payload, ctx);

  // DEC-5：每個指令結束時比較前後 warningActive，跨越 80% 門檻才記一次 WARNING / INFO
  reconcileWarningThreshold(nextState, prevWarningActive, cmdUsageBeforeW, ctx);

  return {
    state: nextState,
    result,
  };
}

export function buildStateView(state) {
  const capacityW = state.house.capacityW;
  const warnThresholdPct = state.house.warnThresholdPct ?? WARN_THRESHOLD_PCT;
  const restoreCapPct = state.house.restoreCapPct ?? RESTORE_CAP_PCT;
  const currentW = getCurrentUsageW(state);
  const percent = calcUsagePercent(currentW, capacityW);
  const warningActive = isWarningActive(currentW, capacityW, warnThresholdPct);

  return {
    house: {
      capacityW,
      warnThresholdPct,
      restoreCapPct,
    },
    environment: {
      tempC: state.environment.tempC,
      home: Boolean(state.environment.home),
    },
    usage: {
      currentW,
      percent,
      warningActive,
    },
    rooms: state.rooms.map((room) => ({
      id: room.id,
      name: room.name,
    })),
    devices: state.devices.map((device) => ({
      id: device.id,
      code: device.code,
      name: device.name,
      roomId: device.roomId,
      type: device.type,
      ratedW: device.ratedW,
      reducedW: device.reducedW,
      priority: device.priority,
      thermostatic: Boolean(device.thermostatic),
      autoOnArrive: Boolean(device.autoOnArrive),
      state: device.state,
      currentPowerW: getDevicePowerW(device),
    })),
    notifications: [...state.notifications]
      .sort((a, b) => (b.seq - a.seq) || (b.id - a.id))
      .map((n) => ({
        id: n.id,
        level: n.level,
        message: n.message,
        deviceId: n.deviceId ?? null,
        kind: n.kind,
        dismissible: Boolean(n.dismissible),
        seq: n.seq,
        time: n.time,
      })),
    recentLogs: [...state.logs]
      .sort((a, b) => b.seq - a.seq)
      .slice(0, 20)
      .map((entry) => ({
        seq: entry.seq,
        time: entry.time,
        level: entry.level,
        message: entry.message,
        deviceId: entry.deviceId ?? null,
        usageBeforeW: entry.usageBeforeW,
        usageAfterW: entry.usageAfterW,
      })),
  };
}

const SCENARIO_TEMPLATES = Object.freeze({
  // 情境 A：回家尖峰 — Given 開啟 D5、D6 → 3700W
  A: [
    { type: 'DEVICE_ON', payload: { deviceId: 5 } },
    { type: 'DEVICE_ON', payload: { deviceId: 6 } },
  ],
  // 情境 B：高功率電器與高溫保護 — Given 開啟 D3、D4 → 3700W
  B: [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
    { type: 'DEVICE_ON', payload: { deviceId: 4 } },
  ],
  // 情境 C：室外溫度自動開冷氣 — 直接從重置初始狀態開始
  C: [],
  // 情境 D-1：裝置故障 — Given 開啟 D5、D6、D3 → D6 DELAYED, D3 ON, 2700W
  D1: [
    { type: 'DEVICE_ON', payload: { deviceId: 5 } },
    { type: 'DEVICE_ON', payload: { deviceId: 6 } },
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
  ],
  // 情境 D-2：容量下修 — Given 開啟 D3、D4、D5 → 4200W (84%)
  D2: [
    { type: 'DEVICE_ON', payload: { deviceId: 3 } },
    { type: 'DEVICE_ON', payload: { deviceId: 4 } },
    { type: 'DEVICE_ON', payload: { deviceId: 5 } },
  ],
});

export function getScenarioCommands(name) {
  const key = typeof name === 'string' ? name.trim().toUpperCase() : '';
  const template = SCENARIO_TEMPLATES[key];
  if (!template) {
    throw new EngineError('SCENARIO_NOT_FOUND', '找不到指定情境', 404);
  }
  return structuredClone(template);
}
