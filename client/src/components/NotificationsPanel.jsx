import React from 'react';
import { api } from '../api.js';
import { LEVEL_LABELS, formatTime } from '../constants.js';
import { useSmartHome } from '../context/SmartHomeContext.jsx';

export default function NotificationsPanel({ compact = false }) {
  const { state, busy, runAction } = useSmartHome();

  if (!state) return null;

  const { house, usage, notifications = [], devices = [] } = state;
  const deviceMap = new Map(devices.map((d) => [d.id, d]));

  const handleDismiss = (notificationId) => {
    runAction(() => api.dismissNotification(notificationId), {
      fallbackSuccess: '已關閉通知',
      silentSuccess: true,
    });
  };

  const hasAny = usage.warningActive || notifications.length > 0;

  return (
    <section
      className={`card notifications-panel ${compact ? 'notifications-panel--compact' : ''}`}
      data-testid="notifications-section"
    >
      <div className="card__header">
        <h2 className="card__title">
          系統警告與通知
          {notifications.length > 0 && (
            <span className="count-pill count-pill--alert" data-testid="notifications-count">
              {notifications.length}
            </span>
          )}
        </h2>
      </div>

      {usage.warningActive && (
        <div className="banner banner--warning" role="alert" data-testid="high-usage-warning-banner">
          <div className="banner__content">
            <span className="badge badge--warning">高用電警告</span>
            <span>
              目前用電量為 <strong>{usage.currentW} W</strong>（{Number(usage.percent).toFixed(1)}%），已超過{' '}
              {house.warnThresholdPct}% 警戒線！
            </span>
          </div>
        </div>
      )}

      {!hasAny ? (
        <div className="empty-state empty-state--inline" data-testid="notifications-empty">
          目前沒有待處理通知，全家用電正常。
        </div>
      ) : (
        notifications.length > 0 && (
          <ul className="notification-list" data-testid="notifications-list">
            {notifications.map((n) => {
              const isCritical = n.level === 'CRITICAL';
              const dev = n.deviceId ? deviceMap.get(n.deviceId) : null;
              return (
                <li
                  key={n.id}
                  className={`notification-item ${isCritical ? 'notification-item--critical' : 'notification-item--warning'}`}
                  data-testid={`notification-item-${n.id}`}
                  data-level={n.level}
                >
                  <div className="notification-item__body">
                    <div className="notification-item__meta">
                      <span className={`badge ${isCritical ? 'badge--critical' : 'badge--warning'}`}>
                        {n.level} {LEVEL_LABELS[n.level] || ''}
                      </span>
                      {dev && (
                        <span className="chip chip--subtle">
                          {dev.code} {dev.name}
                        </span>
                      )}
                      <span className="notification-item__time">{formatTime(n.time)}</span>
                    </div>
                    <p className="notification-item__message">{n.message}</p>
                  </div>

                  <div className="notification-item__actions">
                    {n.dismissible ? (
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        disabled={busy}
                        onClick={() => handleDismiss(n.id)}
                        data-testid={`dismiss-notification-${n.id}`}
                      >
                        關閉通知
                      </button>
                    ) : (
                      <span
                        className="notification-item__locked"
                        data-testid={`notification-locked-${n.id}`}
                      >
                        必要裝置故障，修復後自動解除
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}
    </section>
  );
}
