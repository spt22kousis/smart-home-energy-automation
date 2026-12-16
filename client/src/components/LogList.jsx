import React from 'react';
import { LEVEL_LABELS, formatPowerDelta, formatTime } from '../constants.js';

export default function LogList({ logs = [], devices = [], emptyText = '目前尚無決策紀錄。', testId = 'logs-list' }) {
  const deviceMap = new Map(devices.map((d) => [d.id, d]));

  if (!logs || logs.length === 0) {
    return (
      <div className="empty-state" data-testid={`${testId}-empty`}>
        {emptyText}
      </div>
    );
  }

  return (
    <ul className="log-list" data-testid={testId}>
      {logs.map((log) => {
        const levelKey = (log.level || 'INFO').toUpperCase();
        const levelClass =
          levelKey === 'CRITICAL'
            ? 'critical'
            : levelKey === 'WARNING'
              ? 'warning'
              : 'info';
        const dev = log.deviceId ? deviceMap.get(log.deviceId) : null;
        const delta = formatPowerDelta(log.usageBeforeW, log.usageAfterW);

        return (
          <li
            key={log.seq}
            className={`log-item log-item--${levelClass}`}
            data-testid={`log-entry-${log.seq}`}
            data-level={levelKey}
          >
            <div className="log-item__top">
              <div className="log-item__badges">
                <span className="log-item__seq">#{log.seq}</span>
                <span className={`badge badge--${levelClass}`}>
                  {levelKey} {LEVEL_LABELS[levelKey] || ''}
                </span>
                {dev && (
                  <span className="chip chip--subtle">
                    {dev.code} {dev.name}
                  </span>
                )}
              </div>
              <div className="log-item__right">
                {delta && <span className="log-item__delta">{delta}</span>}
                <span className="log-item__time">{formatTime(log.time)}</span>
              </div>
            </div>
            <p className="log-item__message">{log.message}</p>
          </li>
        );
      })}
    </ul>
  );
}
