import { WARN_THRESHOLD_PCT } from './constants.js';

function calcDevicePowerW(device) {
  if (device.state === 'ON') return device.ratedW;
  if (device.state === 'REDUCED') return device.reducedW ?? 0;
  return 0;
}

function calcCurrentUsageW(state) {
  return state.devices.reduce((sum, device) => sum + calcDevicePowerW(device), 0);
}

function calcPercent(currentW, capacityW) {
  if (capacityW <= 0) return 0;
  return Math.round((currentW * 1000) / capacityW) / 10;
}

export function resolveTime(ctx = {}) {
  if (typeof ctx?.now === 'function') {
    return String(ctx.now());
  }
  if (typeof ctx?.now === 'string' && ctx.now.length > 0) {
    return ctx.now;
  }
  return new Date().toISOString();
}

export function allocateSeq(state) {
  if (!Number.isInteger(state.nextSeq) || state.nextSeq < 1) {
    const maxLogSeq = state.logs.reduce((max, entry) => Math.max(max, entry.seq || 0), 0);
    const maxNotifSeq = state.notifications.reduce((max, entry) => Math.max(max, entry.seq || 0), 0);
    state.nextSeq = Math.max(maxLogSeq, maxNotifSeq) + 1;
  }
  const seq = state.nextSeq;
  state.nextSeq += 1;
  return seq;
}

export function allocateNotificationId(state) {
  if (!Number.isInteger(state.nextNotificationId) || state.nextNotificationId < 1) {
    const maxId = state.notifications.reduce((max, entry) => Math.max(max, entry.id || 0), 0);
    state.nextNotificationId = maxId + 1;
  }
  const id = state.nextNotificationId;
  state.nextNotificationId += 1;
  return id;
}

export function appendLog(
  state,
  { level, message, deviceId = null, usageBeforeW, usageAfterW },
  ctx = {},
) {
  const entry = {
    seq: allocateSeq(state),
    time: resolveTime(ctx),
    level,
    message,
    deviceId: deviceId ?? null,
    usageBeforeW,
    usageAfterW,
  };
  state.logs.push(entry);
  return entry;
}

export function appendNotification(
  state,
  { level, message, deviceId = null, kind, dismissible = true, seq, time },
  ctx = {},
) {
  const notification = {
    id: allocateNotificationId(state),
    level,
    message,
    deviceId: deviceId ?? null,
    kind,
    dismissible: Boolean(dismissible),
    seq: seq ?? allocateSeq(state),
    time: time ?? resolveTime(ctx),
  };
  state.notifications.push(notification);
  return notification;
}

export function appendLogWithNotification(
  state,
  {
    level,
    message,
    deviceId = null,
    usageBeforeW,
    usageAfterW,
    kind,
    dismissible = true,
  },
  ctx = {},
) {
  const logEntry = appendLog(
    state,
    { level, message, deviceId, usageBeforeW, usageAfterW },
    ctx,
  );
  const notification = appendNotification(
    state,
    {
      level,
      message,
      deviceId,
      kind,
      dismissible,
      seq: logEntry.seq,
      time: logEntry.time,
    },
    ctx,
  );
  return { logEntry, notification };
}

export function removeNotifications(state, predicate) {
  state.notifications = state.notifications.filter((n) => !predicate(n));
}

export function reconcileWarningThreshold(state, prevWarningActive, cmdUsageBeforeW, ctx = {}) {
  const currentW = calcCurrentUsageW(state);
  const capacityW = state.house.capacityW;
  const warnPct = state.house.warnThresholdPct ?? WARN_THRESHOLD_PCT;
  const nextWarningActive = currentW * 100 > capacityW * warnPct;

  state.warningActive = nextWarningActive;

  if (!prevWarningActive && nextWarningActive) {
    const pct = calcPercent(currentW, capacityW);
    appendLog(
      state,
      {
        level: 'WARNING',
        message: `高用電警告：目前用電率超過 ${warnPct}%（${currentW}W / ${capacityW}W，${pct}%）`,
        deviceId: null,
        usageBeforeW: cmdUsageBeforeW,
        usageAfterW: currentW,
      },
      ctx,
    );
  } else if (prevWarningActive && !nextWarningActive) {
    const pct = calcPercent(currentW, capacityW);
    appendLog(
      state,
      {
        level: 'INFO',
        message: `高用電警告解除：目前用電率已降至 ${warnPct}% 以下（${currentW}W / ${capacityW}W，${pct}%）`,
        deviceId: null,
        usageBeforeW: cmdUsageBeforeW,
        usageAfterW: currentW,
      },
      ctx,
    );
  }
}
