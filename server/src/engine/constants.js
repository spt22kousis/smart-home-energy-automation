export const WARN_THRESHOLD_PCT = 80;
export const RESTORE_CAP_PCT = 80;
export const AUTO_COOL_TEMP_C = 28;
export const HIGH_TEMP_PROTECT_C = 35;

export const MIN_CAPACITY_W = 1000;
export const MAX_CAPACITY_W = 10000;
export const MIN_TEMP_C = -10;
export const MAX_TEMP_C = 50;

export const MIN_PRIORITY = 1;
export const MAX_PRIORITY = 5;

export const DEVICE_TYPES = Object.freeze([
  'essential',
  'normal',
  'deferrable',
  'reducible',
]);

export const DEVICE_STATES = Object.freeze([
  'OFF',
  'ON',
  'REDUCED',
  'DELAYED',
  'FAILED',
]);

export const LOG_LEVELS = Object.freeze([
  'INFO',
  'WARNING',
  'CRITICAL',
]);

export const NOTIFICATION_KINDS = Object.freeze({
  ESSENTIAL_FAILED: 'ESSENTIAL_FAILED',
  DEVICE_FAILED: 'DEVICE_FAILED',
  DECISION_WARNING: 'DECISION_WARNING',
  DECISION_REJECTED: 'DECISION_REJECTED',
  FORCE_OFF: 'FORCE_OFF',
});
