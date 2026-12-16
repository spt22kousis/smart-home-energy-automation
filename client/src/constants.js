export const DEVICE_TYPE_LABELS = {
  essential: '必要',
  normal: '一般',
  deferrable: '可延後',
  reducible: '可降載',
};

export const DEVICE_TYPE_OPTIONS = [
  { value: 'essential', label: '必要（不可自動關閉或降載，優先等級必為 1）' },
  { value: 'normal', label: '一般（容量不足時會拒絕開啟）' },
  { value: 'deferrable', label: '可延後（容量不足時進入延後等待）' },
  { value: 'reducible', label: '可降載（可降低功率運轉以節省容量）' },
];

export const DEVICE_STATE_LABELS = {
  ON: '開啟中',
  OFF: '已關閉',
  REDUCED: '降載中',
  DELAYED: '已延後',
  FAILED: '故障',
};

export const LEVEL_LABELS = {
  INFO: '資訊',
  WARNING: '警告',
  CRITICAL: '嚴重',
};

export function formatTime(isoString) {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return String(isoString);
    return date.toLocaleTimeString('zh-TW', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(isoString);
  }
}

export function formatPowerDelta(beforeW, afterW) {
  if (typeof beforeW !== 'number' || typeof afterW !== 'number') return null;
  const diff = afterW - beforeW;
  const sign = diff > 0 ? `+${diff}` : `${diff}`;
  return `${beforeW}W → ${afterW}W${diff !== 0 ? ` (${sign}W)` : ''}`;
}
