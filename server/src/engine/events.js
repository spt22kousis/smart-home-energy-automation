import {
  AUTO_COOL_TEMP_C,
  HIGH_TEMP_PROTECT_C,
  MAX_CAPACITY_W,
  MAX_TEMP_C,
  MIN_CAPACITY_W,
  MIN_TEMP_C,
  NOTIFICATION_KINDS,
} from './constants.js';
import { EngineError } from './errors.js';
import {
  appendLog,
  appendLogWithNotification,
  removeNotifications,
} from './log.js';
import {
  getCurrentUsageW,
  getEssentialTotalRatedW,
  requestDeviceOn,
  runR4Restore,
  runR5OverloadCorrection,
} from './power.js';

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

/**
 * E3: 手動開啟裝置（含 DEC-3、DEC-8、DEC-16）
 */
export function handleDeviceOn(state, payload = {}, ctx = {}) {
  const device = findDeviceOrThrow(state, payload.deviceId);

  if (device.state === 'FAILED') {
    throw new EngineError('DEVICE_FAILED', '裝置故障中，無法開啟', 409);
  }

  if (device.state === 'ON') {
    return {
      ok: true,
      message: `${device.name}目前已是開啟狀態`,
      outcome: 'NOOP',
      data: { deviceId: device.id, state: device.state },
    };
  }

  const { outcome, message } = requestDeviceOn(state, device, ctx);
  return {
    ok: true,
    message,
    outcome,
    data: { deviceId: device.id, state: device.state },
  };
}

/**
 * E3: 手動關閉裝置（含 R1、FAILED 保護、DEC-8、DEC-12）
 */
export function handleDeviceOff(state, payload = {}, ctx = {}) {
  const device = findDeviceOrThrow(state, payload.deviceId);

  if (device.type === 'essential') {
    throw new EngineError('ESSENTIAL_PROTECTED', '必要裝置不可手動關閉', 409);
  }

  if (device.state === 'FAILED') {
    throw new EngineError('DEVICE_FAILED', '裝置故障中，請先修復裝置', 409);
  }

  if (device.state === 'OFF') {
    return {
      ok: true,
      message: `${device.name}目前已是關閉狀態`,
      outcome: 'NOOP',
      data: { deviceId: device.id, state: device.state },
    };
  }

  const beforeW = getCurrentUsageW(state);
  device.state = 'OFF';
  const afterW = getCurrentUsageW(state);

  appendLog(
    state,
    {
      level: 'INFO',
      message: `已關閉${device.name}`,
      deviceId: device.id,
      usageBeforeW: beforeW,
      usageAfterW: afterW,
    },
    ctx,
  );

  // DEC-12：關閉後一律跑 R4（即使原本為 DELAYED）
  runR4Restore(state, ctx);

  return {
    ok: true,
    message: `已關閉${device.name}`,
    outcome: 'OFF',
    data: { deviceId: device.id, state: device.state },
  };
}

/**
 * E1: 回家事件（含 DEC-7）
 */
export function handleSimArrive(state, _payload = {}, ctx = {}) {
  if (state.environment.home === true) {
    throw new EngineError('ALREADY_HOME', '目前已經在家', 409);
  }

  const currentW = getCurrentUsageW(state);
  state.environment.home = true;

  appendLog(
    state,
    {
      level: 'INFO',
      message: '觸發回家事件',
      deviceId: null,
      usageBeforeW: currentW,
      usageAfterW: currentW,
    },
    ctx,
  );

  const targets = state.devices
    .filter((d) => d.autoOnArrive === true && d.state === 'OFF')
    .sort((a, b) => (a.priority - b.priority) || (a.id - b.id));

  const results = [];
  for (const device of targets) {
    const res = requestDeviceOn(state, device, ctx);
    results.push({ deviceId: device.id, state: device.state, outcome: res.outcome });
  }

  return {
    ok: true,
    message: '已觸發回家事件',
    outcome: 'OK',
    data: { results },
  };
}

/**
 * E2: 離家事件（含 DEC-7、FAILED 保護、DEC-12）
 */
export function handleSimLeave(state, _payload = {}, ctx = {}) {
  if (state.environment.home === false) {
    throw new EngineError('ALREADY_AWAY', '目前已經不在家', 409);
  }

  const currentW = getCurrentUsageW(state);
  state.environment.home = false;

  appendLog(
    state,
    {
      level: 'INFO',
      message: '觸發離家事件',
      deviceId: null,
      usageBeforeW: currentW,
      usageAfterW: currentW,
    },
    ctx,
  );

  // 一般與可降載裝置→OFF（FAILED 不得被改為 OFF；必要與可延後裝置維持不變）
  const targets = state.devices
    .filter(
      (d) =>
        (d.type === 'normal' || d.type === 'reducible') &&
        d.state !== 'OFF' &&
        d.state !== 'FAILED',
    )
    .sort((a, b) => a.id - b.id);

  for (const device of targets) {
    const beforeW = getCurrentUsageW(state);
    device.state = 'OFF';
    const afterW = getCurrentUsageW(state);
    appendLog(
      state,
      {
        level: 'INFO',
        message: `離家自動關閉${device.name}`,
        deviceId: device.id,
        usageBeforeW: beforeW,
        usageAfterW: afterW,
      },
      ctx,
    );
  }

  // DEC-12：離家後一律跑 R4
  runR4Restore(state, ctx);

  return {
    ok: true,
    message: '已觸發離家事件',
    outcome: 'OK',
  };
}

/**
 * E4: 室外溫度變更（含 DEC-6、DEC-11）
 */
export function handleSimSetTemp(state, payload = {}, ctx = {}) {
  const { tempC } = payload;
  if (
    typeof tempC !== 'number' ||
    !Number.isFinite(tempC) ||
    tempC < MIN_TEMP_C ||
    tempC > MAX_TEMP_C
  ) {
    throw new EngineError(
      'INVALID_TEMPERATURE',
      `室外溫度必須介於 ${MIN_TEMP_C}°C 至 ${MAX_TEMP_C}°C 之間`,
      400,
    );
  }

  const oldTempC = state.environment.tempC;
  const currentW = getCurrentUsageW(state);
  state.environment.tempC = tempC;

  appendLog(
    state,
    {
      level: 'INFO',
      message: `室外溫度變更：${oldTempC}°C → ${tempC}°C`,
      deviceId: null,
      usageBeforeW: currentW,
      usageAfterW: currentW,
    },
    ctx,
  );

  // DEC-6 第一步：在家且溫度由 <28°C 跨至 ≥28°C → 所有 OFF 的溫控裝置發出開啟請求
  if (state.environment.home === true && oldTempC < AUTO_COOL_TEMP_C && tempC >= AUTO_COOL_TEMP_C) {
    const autoCoolTargets = state.devices
      .filter((d) => d.thermostatic === true && d.state === 'OFF')
      .sort((a, b) => (a.priority - b.priority) || (a.id - b.id));

    for (const device of autoCoolTargets) {
      requestDeviceOn(state, device, ctx);
    }
  }

  // DEC-6 第二步 & DEC-11：溫度由 <35°C 跨至 ≥35°C（不限是否在家）→ REDUCED 的溫控裝置請求恢復全功率
  if (oldTempC < HIGH_TEMP_PROTECT_C && tempC >= HIGH_TEMP_PROTECT_C) {
    const restoreTargets = state.devices
      .filter((d) => d.thermostatic === true && d.state === 'REDUCED')
      .sort((a, b) => (a.priority - b.priority) || (a.id - b.id));

    for (const device of restoreTargets) {
      requestDeviceOn(state, device, ctx);
    }
  }

  return {
    ok: true,
    message: `室外溫度已設為 ${tempC}°C`,
    outcome: 'OK',
    data: { tempC },
  };
}

/**
 * E6: 容量變更（含 DEC-4、DEC-10）
 */
export function handleSimSetCapacity(state, payload = {}, ctx = {}) {
  const { capacityW } = payload;
  if (
    typeof capacityW !== 'number' ||
    !Number.isInteger(capacityW) ||
    capacityW < MIN_CAPACITY_W ||
    capacityW > MAX_CAPACITY_W
  ) {
    throw new EngineError(
      'INVALID_CAPACITY',
      `用電容量必須為 ${MIN_CAPACITY_W}W 至 ${MAX_CAPACITY_W}W 之間的整數`,
      400,
    );
  }

  // DEC-4：容量不得低於所有必要裝置（不論狀態）的額定功率總和
  const essentialTotalW = getEssentialTotalRatedW(state);
  if (capacityW < essentialTotalW) {
    throw new EngineError(
      'CAPACITY_BELOW_ESSENTIAL',
      `用電容量不得低於必要裝置總額定功率（${essentialTotalW}W）`,
      400,
    );
  }

  const oldCapacityW = state.house.capacityW;
  const currentW = getCurrentUsageW(state);
  state.house.capacityW = capacityW;

  appendLog(
    state,
    {
      level: 'INFO',
      message: `用電容量變更：${oldCapacityW}W → ${capacityW}W`,
      deviceId: null,
      usageBeforeW: currentW,
      usageAfterW: currentW,
    },
    ctx,
  );

  if (capacityW < oldCapacityW) {
    if (currentW > capacityW) {
      runR5OverloadCorrection(state, ctx);
    }
    // DEC-10：R5 之後不跑 R4；調低但未超載也不做額外動作
  } else if (capacityW > oldCapacityW) {
    runR4Restore(state, ctx);
  }

  return {
    ok: true,
    message: `用電容量已設為 ${capacityW}W`,
    outcome: 'OK',
    data: { capacityW },
  };
}

/**
 * E5: 模擬故障（含 DEC-12、DEC-13、DEC-14）
 */
export function handleSimFailDevice(state, payload = {}, ctx = {}) {
  const device = findDeviceOrThrow(state, payload.deviceId);

  if (device.state === 'FAILED') {
    throw new EngineError('ALREADY_FAILED', '裝置已在故障狀態', 409);
  }

  const beforeW = getCurrentUsageW(state);
  device.state = 'FAILED';
  const afterW = getCurrentUsageW(state);

  const isEssential = device.type === 'essential';
  const message = isEssential
    ? `必要裝置故障：${device.name}發生故障，修復前無法關閉此通知`
    : `${device.name}發生故障`;

  appendLogWithNotification(
    state,
    {
      level: 'CRITICAL',
      message,
      deviceId: device.id,
      usageBeforeW: beforeW,
      usageAfterW: afterW,
      kind: isEssential
        ? NOTIFICATION_KINDS.ESSENTIAL_FAILED
        : NOTIFICATION_KINDS.DEVICE_FAILED,
      dismissible: !isEssential,
    },
    ctx,
  );

  // E5 & DEC-12：故障後一律跑 R4
  runR4Restore(state, ctx);

  return {
    ok: true,
    message,
    outcome: 'FAILED',
    data: { deviceId: device.id, state: device.state },
  };
}

/**
 * E5: 模擬修復（含 DEC-13、DEC-14）
 */
export function handleSimRepairDevice(state, payload = {}, ctx = {}) {
  const device = findDeviceOrThrow(state, payload.deviceId);

  if (device.state !== 'FAILED') {
    throw new EngineError('DEVICE_NOT_FAILED', '裝置目前未故障，無需修復', 409);
  }

  const currentW = getCurrentUsageW(state);
  device.state = 'OFF';

  // DEC-14：必要裝置修復時自動移除不可關閉故障通知
  if (device.type === 'essential') {
    removeNotifications(
      state,
      (n) => n.kind === NOTIFICATION_KINDS.ESSENTIAL_FAILED && n.deviceId === device.id,
    );
  }

  const message = `${device.name}已修復（目前為關閉狀態）`;
  appendLog(
    state,
    {
      level: 'INFO',
      message,
      deviceId: device.id,
      usageBeforeW: currentW,
      usageAfterW: currentW,
    },
    ctx,
  );

  return {
    ok: true,
    message,
    outcome: 'OFF',
    data: { deviceId: device.id, state: device.state },
  };
}

/**
 * 關閉通知（不可關閉回 409）
 */
export function handleDismissNotification(state, payload = {}) {
  const notificationId = payload.notificationId;
  if (!Number.isInteger(notificationId)) {
    throw new EngineError('NOTIFICATION_NOT_FOUND', '找不到指定通知', 404);
  }

  const index = state.notifications.findIndex((n) => n.id === notificationId);
  if (index === -1) {
    throw new EngineError('NOTIFICATION_NOT_FOUND', '找不到指定通知', 404);
  }

  const notification = state.notifications[index];
  if (!notification.dismissible) {
    throw new EngineError(
      'NOTIFICATION_NOT_DISMISSIBLE',
      '此通知不可關閉，必要裝置修復後將自動解除',
      409,
    );
  }

  state.notifications.splice(index, 1);

  return {
    ok: true,
    message: '已關閉通知',
    outcome: 'DISMISSED',
    data: { notificationId },
  };
}
