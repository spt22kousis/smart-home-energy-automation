import React from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { DEVICE_STATE_LABELS, DEVICE_TYPE_LABELS } from '../constants.js';
import { useSmartHome } from '../context/SmartHomeContext.jsx';
import PowerGauge from '../components/PowerGauge.jsx';
import NotificationsPanel from '../components/NotificationsPanel.jsx';
import LogList from '../components/LogList.jsx';

export default function Dashboard() {
  const { state, busy, runAction } = useSmartHome();
  const { house, environment, usage, rooms = [], devices = [], recentLogs = [] } = state;

  const isHighTemp = environment.tempC >= 35;

  const stateCounts = devices.reduce(
    (acc, d) => {
      acc[d.state] = (acc[d.state] || 0) + 1;
      return acc;
    },
    { ON: 0, OFF: 0, REDUCED: 0, DELAYED: 0, FAILED: 0 }
  );

  const devicesByRoom = new Map();
  for (const room of rooms) {
    devicesByRoom.set(room.id, []);
  }
  const unassignedDevices = [];
  for (const device of devices) {
    if (devicesByRoom.has(device.roomId)) {
      devicesByRoom.get(device.roomId).push(device);
    } else {
      unassignedDevices.push(device);
    }
  }

  const handleTurnOn = (device) => {
    runAction(() => api.turnDeviceOn(device.id), {
      fallbackSuccess: `已送出 ${device.name} 開啟請求`,
    });
  };

  const handleTurnOff = (device) => {
    runAction(() => api.turnDeviceOff(device.id), {
      fallbackSuccess: `已關閉 ${device.name}`,
    });
  };

  const renderDeviceCard = (d) => {
    return (
      <article
        key={d.id}
        className={`device-card device-card--${d.state}`}
        data-testid={`device-card-${d.code}`}
        data-device-id={d.id}
        data-device-state={d.state}
      >
        <div className="device-card__top">
          <div className="device-card__title-wrap">
            <span className="device-code">{d.code}</span>
            <span className="device-name">{d.name}</span>
          </div>
          <span
            className={`badge badge--state-${d.state}`}
            data-testid={`device-state-${d.code}`}
          >
            {DEVICE_STATE_LABELS[d.state] || d.state}
          </span>
        </div>

        <div className="device-card__tags">
          <span className={`chip chip--${d.type}`}>
            {DEVICE_TYPE_LABELS[d.type] || d.type}
          </span>
          <span className="chip">優先 {d.priority}</span>
          {d.thermostatic && <span className="chip chip--feature">溫控</span>}
          {d.autoOnArrive && <span className="chip chip--feature">回家自動開</span>}
        </div>

        <div className="device-card__footer">
          <div className="device-power-info">
            <span className="device-power-current" data-testid={`device-power-${d.code}`}>
              {d.currentPowerW} W
            </span>
            <span className="device-power-spec">
              額定 {d.ratedW}W
              {d.reducedW != null ? ` ／ 降載 ${d.reducedW}W` : ''}
            </span>
          </div>

          <div className="device-card__actions">
            {d.state === 'OFF' && (
              <button
                type="button"
                className="btn btn--sm btn--primary"
                disabled={busy}
                onClick={() => handleTurnOn(d)}
                data-testid={`device-on-${d.code}`}
              >
                開啟
              </button>
            )}

            {d.state === 'ON' && (
              <button
                type="button"
                className={`btn btn--sm ${d.type === 'essential' ? 'btn--ghost' : 'btn--danger-outline'}`}
                disabled={busy}
                onClick={() => handleTurnOff(d)}
                title={d.type === 'essential' ? '必要裝置受保護，關閉請求將由系統拒絕' : `關閉 ${d.name}`}
                data-testid={`device-off-${d.code}`}
              >
                關閉{d.type === 'essential' ? '（必要）' : ''}
              </button>
            )}

            {d.state === 'REDUCED' && (
              <>
                <button
                  type="button"
                  className="btn btn--sm btn--primary"
                  disabled={busy}
                  onClick={() => handleTurnOn(d)}
                  data-testid={`device-on-${d.code}`}
                >
                  嘗試全功率開啟
                </button>
                <button
                  type="button"
                  className="btn btn--sm btn--danger-outline"
                  disabled={busy}
                  onClick={() => handleTurnOff(d)}
                  data-testid={`device-off-${d.code}`}
                >
                  關閉
                </button>
              </>
            )}

            {d.state === 'DELAYED' && (
              <>
                <button
                  type="button"
                  className="btn btn--sm btn--primary"
                  disabled={busy}
                  onClick={() => handleTurnOn(d)}
                  data-testid={`device-on-${d.code}`}
                >
                  重新嘗試開啟
                </button>
                <button
                  type="button"
                  className="btn btn--sm btn--danger-outline"
                  disabled={busy}
                  onClick={() => handleTurnOff(d)}
                  data-testid={`device-off-${d.code}`}
                >
                  關閉
                </button>
              </>
            )}

            {d.state === 'FAILED' && (
              <>
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  disabled={busy}
                  onClick={() => handleTurnOn(d)}
                  title="故障裝置無法開啟，點擊可檢視系統拒絕訊息"
                  data-testid={`device-on-${d.code}`}
                >
                  嘗試開啟
                </button>
                <span className="device-card__hint">請至模擬面板修復</span>
              </>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="page-stack" data-testid="dashboard-page">
      <div className="dashboard-top-grid">
        <section className="card">
          <div className="card__header">
            <div>
              <h2 className="card__title">全家用電總覽</h2>
              <p className="card__subtitle">
                所有電力決策皆由後端引擎統一判定，畫面每秒同步最新狀態
              </p>
            </div>
            <Link to="/sim" className="btn btn--sm btn--ghost">
              前往模擬面板
            </Link>
          </div>

          <PowerGauge house={house} usage={usage} />

          <div className="quick-stats-row">
            <div className="stat-box">
              <span className="stat-box__label">開啟中</span>
              <span className="stat-box__value" data-testid="stat-on-count">
                {stateCounts.ON}
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-box__label">降載中</span>
              <span className="stat-box__value" data-testid="stat-reduced-count">
                {stateCounts.REDUCED}
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-box__label">已延後</span>
              <span className="stat-box__value" data-testid="stat-delayed-count">
                {stateCounts.DELAYED}
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-box__label">故障中</span>
              <span className="stat-box__value" data-testid="stat-failed-count">
                {stateCounts.FAILED}
              </span>
            </div>
          </div>
        </section>

        <section className="card" data-testid="environment-card">
          <div className="card__header">
            <div>
              <h2 className="card__title">環境狀態與保護機制</h2>
              <p className="card__subtitle">可於模擬控制面板切換在家與室外溫度</p>
            </div>
          </div>

          <div className="env-metrics">
            <div className="env-tile">
              <div className="env-tile__label">居家狀態</div>
              <div className="env-tile__value" data-testid="env-home-status">
                {environment.home ? '在家' : '不在家'}
              </div>
            </div>
            <div className="env-tile">
              <div className="env-tile__label">室外溫度</div>
              <div className="env-tile__value" data-testid="env-temp">
                {environment.tempC} °C
              </div>
            </div>
          </div>

          <div className="env-status-row">
            <div
              className={`protection-alert ${isHighTemp ? 'protection-alert--active' : 'protection-alert--inactive'}`}
              data-testid="high-temp-protection-badge"
              data-active={isHighTemp ? 'true' : 'false'}
            >
              {isHighTemp
                ? '高溫保護啟用中（≥35°C）：溫控裝置不參與降載讓位'
                : '高溫保護：未啟用（室外溫度達 35°C 時自動啟用）'}
            </div>
            <p className="env-hint">
              自動溫控規則：在家且室外溫度由 &lt;28°C 跨越至 ≥28°C 時，自動開啟關閉中的溫控裝置。
            </p>
            <div className="quick-btn-row">
              <Link to="/sim" className="btn btn--sm btn--primary" data-testid="goto-sim-btn">
                開啟模擬控制面板
              </Link>
              <Link to="/settings" className="btn btn--sm btn--ghost" data-testid="goto-settings-btn">
                管理房間與裝置
              </Link>
            </div>
          </div>
        </section>
      </div>

      <NotificationsPanel />

      <section>
        <div className="card__header">
          <div>
            <h2 className="card__title">
              各空間裝置狀態
              <span className="count-pill">{devices.length}</span>
            </h2>
          </div>
        </div>

        <div className="rooms-grid" data-testid="rooms-grid">
          {rooms.map((room) => {
            const roomDevices = devicesByRoom.get(room.id) || [];
            const roomPowerW = roomDevices.reduce((sum, d) => sum + (d.currentPowerW || 0), 0);

            return (
              <div
                key={room.id}
                className="card room-card"
                data-testid={`room-section-${room.id}`}
              >
                <div className="card__header">
                  <h3 className="card__title">
                    {room.name}
                    <span className="count-pill">{roomDevices.length}</span>
                  </h3>
                  <span className="room-card__power">目前用電 {roomPowerW} W</span>
                </div>

                {roomDevices.length === 0 ? (
                  <div className="empty-state empty-state--inline">此空間尚無裝置</div>
                ) : (
                  <div className="device-cards-list">
                    {roomDevices.map(renderDeviceCard)}
                  </div>
                )}
              </div>
            );
          })}

          {unassignedDevices.length > 0 && (
            <div className="card room-card">
              <div className="card__header">
                <h3 className="card__title">未分類空間</h3>
              </div>
              <div className="device-cards-list">
                {unassignedDevices.map(renderDeviceCard)}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="card" data-testid="recent-logs-section">
        <div className="card__header">
          <div>
            <h2 className="card__title">最近決策紀錄</h2>
            <p className="card__subtitle">顯示最新 20 筆系統決策與事件紀錄（依序號降冪排列）</p>
          </div>
          <Link to="/sim" className="btn btn--sm btn--ghost">
            檢視完整紀錄與篩選
          </Link>
        </div>

        <LogList
          logs={recentLogs}
          devices={devices}
          emptyText="目前尚無決策紀錄。請操作裝置或至模擬面板觸發事件。"
          testId="dashboard-recent-logs"
        />
      </section>
    </div>
  );
}
