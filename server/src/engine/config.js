import {
  DEVICE_TYPES,
  MAX_PRIORITY,
  MIN_PRIORITY,
} from './constants.js';
import { EngineError } from './errors.js';
import { getEssentialTotalRatedW } from './power.js';

function validateRoomName(name) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new EngineError('INVALID_ROOM_NAME', '房間名稱不可為空', 400);
  }
  return name.trim();
}

function findRoomOrThrow(state, roomId) {
  if (!Number.isInteger(roomId)) {
    throw new EngineError('ROOM_NOT_FOUND', '找不到指定房間', 404);
  }
  const room = state.rooms.find((r) => r.id === roomId);
  if (!room) {
    throw new EngineError('ROOM_NOT_FOUND', '找不到指定房間', 404);
  }
  return room;
}

function findDeviceOrThrow(state, deviceId) {
  if (!Number.isInteger(deviceId)) {
    throw new EngineError('DEVICE_NOT_FOUND', '找不到指定裝置', 404);
  }
  const device = state.devices.find((d) => d.id === deviceId);
  if (!device) {
    throw new EngineError('DEVICE_NOT_FOUND', '找不到指定裝置', 404);
  }
  return device;
}

function validateDeviceSpec(state, spec, excludeDeviceId = null) {
  if (typeof spec.name !== 'string' || spec.name.trim().length === 0) {
    throw new EngineError('INVALID_DEVICE_NAME', '裝置名稱不可為空', 400);
  }
  const name = spec.name.trim();

  if (!Number.isInteger(spec.roomId) || !state.rooms.some((r) => r.id === spec.roomId)) {
    throw new EngineError('INVALID_ROOM_ID', '指定的房間不存在', 400);
  }
  const roomId = spec.roomId;

  if (!DEVICE_TYPES.includes(spec.type)) {
    throw new EngineError('INVALID_DEVICE_TYPE', '不合法的裝置類型', 400);
  }
  const type = spec.type;

  if (typeof spec.ratedW !== 'number' || !Number.isInteger(spec.ratedW) || spec.ratedW <= 0) {
    throw new EngineError('INVALID_RATED_W', '額定功率必須為大於 0 的整數', 400);
  }
  const ratedW = spec.ratedW;

  let reducedW = null;
  if (type === 'reducible') {
    if (
      typeof spec.reducedW !== 'number' ||
      !Number.isInteger(spec.reducedW) ||
      spec.reducedW <= 0 ||
      spec.reducedW >= ratedW
    ) {
      throw new EngineError(
        'INVALID_REDUCED_W',
        '可降載裝置的降載功率必須大於 0 且小於額定功率',
        400,
      );
    }
    reducedW = spec.reducedW;
  } else {
    reducedW = null;
  }

  if (
    typeof spec.priority !== 'number' ||
    !Number.isInteger(spec.priority) ||
    spec.priority < MIN_PRIORITY ||
    spec.priority > MAX_PRIORITY
  ) {
    throw new EngineError(
      'INVALID_PRIORITY',
      `優先等級必須為 ${MIN_PRIORITY} 至 ${MAX_PRIORITY} 之間的整數`,
      400,
    );
  }
  const priority = spec.priority;

  if (type === 'essential' && priority !== 1) {
    throw new EngineError(
      'INVALID_ESSENTIAL_PRIORITY',
      '必要裝置的優先等級必須為 1',
      400,
    );
  }

  const thermostatic = spec.thermostatic === undefined ? false : spec.thermostatic;
  if (typeof thermostatic !== 'boolean') {
    throw new EngineError('INVALID_THERMOSTATIC', '溫控設定必須為布林值', 400);
  }

  const autoOnArrive = spec.autoOnArrive === undefined ? false : spec.autoOnArrive;
  if (typeof autoOnArrive !== 'boolean') {
    throw new EngineError('INVALID_AUTO_ON_ARRIVE', '回家自動開啟設定必須為布林值', 400);
  }

  // DEC-4：必要裝置總額定功率不得超過目前用電容量
  if (type === 'essential') {
    const otherEssentialW = getEssentialTotalRatedW(state, excludeDeviceId);
    if (otherEssentialW + ratedW > state.house.capacityW) {
      throw new EngineError(
        'CAPACITY_BELOW_ESSENTIAL',
        `必要裝置總額定功率（${otherEssentialW + ratedW}W）超過目前用電容量（${state.house.capacityW}W）`,
        400,
      );
    }
  }

  return {
    name,
    roomId,
    type,
    ratedW,
    reducedW,
    priority,
    thermostatic,
    autoOnArrive,
  };
}

export function handleRoomCreate(state, payload = {}) {
  const name = validateRoomName(payload.name);
  const id = state.rooms.reduce((max, r) => Math.max(max, r.id), 0) + 1;
  const room = { id, name };
  state.rooms.push(room);

  return {
    ok: true,
    message: `已新增房間「${name}」`,
    outcome: 'CREATED',
    data: { room: { ...room } },
  };
}

export function handleRoomUpdate(state, payload = {}) {
  const room = findRoomOrThrow(state, payload.roomId);
  const name = validateRoomName(payload.name);
  room.name = name;

  return {
    ok: true,
    message: `已更新房間「${name}」`,
    outcome: 'UPDATED',
    data: { room: { ...room } },
  };
}

export function handleRoomDelete(state, payload = {}) {
  const room = findRoomOrThrow(state, payload.roomId);
  const hasDevices = state.devices.some((d) => d.roomId === room.id);
  if (hasDevices) {
    throw new EngineError('ROOM_HAS_DEVICES', '該房間仍有裝置，無法刪除', 409);
  }

  state.rooms = state.rooms.filter((r) => r.id !== room.id);

  return {
    ok: true,
    message: `已刪除房間「${room.name}」`,
    outcome: 'DELETED',
    data: { roomId: room.id },
  };
}

export function handleDeviceCreate(state, payload = {}) {
  const validated = validateDeviceSpec(state, payload, null);
  const id = state.devices.reduce((max, d) => Math.max(max, d.id), 0) + 1;

  // DEC-15：新增裝置一律為 OFF
  const device = {
    id,
    code: `D${id}`,
    ...validated,
    state: 'OFF',
  };
  state.devices.push(device);

  return {
    ok: true,
    message: `已新增裝置「${device.name}」（${device.code}）`,
    outcome: 'CREATED',
    data: { device: { ...device } },
  };
}

export function handleDeviceUpdate(state, payload = {}) {
  const device = findDeviceOrThrow(state, payload.deviceId);

  if (device.state !== 'OFF') {
    throw new EngineError(
      'DEVICE_NOT_OFF',
      '只能修改已關閉（OFF）的裝置，請先關閉裝置',
      409,
    );
  }

  const merged = {
    name: payload.name !== undefined ? payload.name : device.name,
    roomId: payload.roomId !== undefined ? payload.roomId : device.roomId,
    type: payload.type !== undefined ? payload.type : device.type,
    ratedW: payload.ratedW !== undefined ? payload.ratedW : device.ratedW,
    reducedW: payload.reducedW !== undefined ? payload.reducedW : device.reducedW,
    priority: payload.priority !== undefined ? payload.priority : device.priority,
    thermostatic:
      payload.thermostatic !== undefined ? payload.thermostatic : device.thermostatic,
    autoOnArrive:
      payload.autoOnArrive !== undefined ? payload.autoOnArrive : device.autoOnArrive,
  };

  const validated = validateDeviceSpec(state, merged, device.id);
  Object.assign(device, validated);

  return {
    ok: true,
    message: `已更新裝置「${device.name}」（${device.code}）`,
    outcome: 'UPDATED',
    data: { device: { ...device } },
  };
}

export function handleDeviceDelete(state, payload = {}) {
  const device = findDeviceOrThrow(state, payload.deviceId);

  if (device.state !== 'OFF') {
    throw new EngineError(
      'DEVICE_NOT_OFF',
      '只能刪除已關閉（OFF）的裝置，請先關閉裝置',
      409,
    );
  }

  state.devices = state.devices.filter((d) => d.id !== device.id);

  return {
    ok: true,
    message: `已刪除裝置「${device.name}」（${device.code}）`,
    outcome: 'DELETED',
    data: { deviceId: device.id },
  };
}
