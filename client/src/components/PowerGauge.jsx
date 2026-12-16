import React from 'react';

export default function PowerGauge({ house, usage, compact = false }) {
  if (!house || !usage) return null;

  const warnPct = house.warnThresholdPct ?? 80;
  const percent = Number(usage.percent ?? 0);
  const clampedWidth = Math.min(100, Math.max(0, percent));
  const isWarning = Boolean(usage.warningActive);
  const remainingW = house.capacityW - usage.currentW;

  return (
    <div
      className={`power-gauge ${compact ? 'power-gauge--compact' : ''}`}
      data-testid={compact ? 'power-gauge-compact' : 'power-summary-card'}
    >
      <div className="power-gauge__header">
        <div className="power-gauge__numbers">
          <span className="power-gauge__current" data-testid="power-current-w">
            {usage.currentW} W
          </span>
          <span className="power-gauge__divider">/</span>
          <span className="power-gauge__capacity" data-testid="power-capacity-w">
            {house.capacityW} W
          </span>
        </div>
        <div className="power-gauge__meta">
          <span
            className={`power-gauge__percent ${isWarning ? 'text-warning' : 'text-safe'}`}
            data-testid="power-percent"
          >
            {percent.toFixed(1)}%
          </span>
          <span className="power-gauge__remaining">
            {remainingW >= 0 ? `剩餘 ${remainingW} W` : `超載 ${Math.abs(remainingW)} W`}
          </span>
        </div>
      </div>

      <div
        className="power-bar-track"
        role="progressbar"
        aria-label="全家用電使用率"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        data-testid="power-progress-bar"
        data-status={isWarning ? 'warning' : 'normal'}
      >
        <div
          className={`power-bar-fill ${isWarning ? 'power-bar-fill--warning' : 'power-bar-fill--safe'}`}
          style={{ width: `${clampedWidth}%` }}
        />
        <div
          className="power-bar-threshold"
          style={{ left: `${warnPct}%` }}
          title={`警戒線 ${warnPct}%`}
          data-testid="power-threshold-marker"
        >
          {!compact && <span className="power-bar-threshold__label">{warnPct}% 警戒線</span>}
        </div>
      </div>

      {!compact && (
        <div className="power-gauge__legend">
          <span className="legend-item">
            <span className="legend-dot legend-dot--safe" />
            ≤ {warnPct}% 正常（綠色）
          </span>
          <span className="legend-item">
            <span className="legend-dot legend-dot--warning" />
            &gt; {warnPct}% 高用電警告（黃色）
          </span>
          <span className="legend-item">
            自動恢復上限：{house.restoreCapPct ?? 80}%（{Math.floor((house.capacityW * (house.restoreCapPct ?? 80)) / 100)} W）
          </span>
        </div>
      )}
    </div>
  );
}
