import React from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { SmartHomeProvider, useSmartHome } from './context/SmartHomeContext.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Settings from './pages/Settings.jsx';
import Simulation from './pages/Simulation.jsx';

function Layout() {
  const { state, loading, connectionError, feedback, clearFeedback } = useSmartHome();

  const usage = state?.usage;
  const house = state?.house;
  const env = state?.environment;
  const isWarning = Boolean(usage?.warningActive);
  const isHighTemp = env ? env.tempC >= 35 : false;
  const pct = usage ? Math.min(100, Math.max(0, Number(usage.percent || 0))) : 0;

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="top-header__inner">
          <div className="brand">
            <div className="brand__icon" aria-hidden="true">⚡</div>
            <div>
              <h1 className="brand__title">智慧家庭能源與舒適度自動化系統</h1>
              <p className="brand__subtitle">Group 15 電力決策與負載模擬平台</p>
            </div>
          </div>

          <nav className="main-nav" aria-label="主要導覽">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
              data-testid="nav-dashboard"
            >
              儀表板
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
              data-testid="nav-settings"
            >
              設定
            </NavLink>
            <NavLink
              to="/sim"
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
              data-testid="nav-sim"
            >
              模擬控制面板
            </NavLink>
          </nav>
        </div>

        <div className="summary-strip" data-testid="global-power-summary">
          <div className="summary-strip__inner">
            {state ? (
              <>
                <div className="summary-power">
                  <span className="summary-label">全家用電</span>
                  <strong className="summary-value" data-testid="header-power-value">
                    {usage.currentW} W / {house.capacityW} W
                  </strong>
                  <span
                    className={`summary-pct ${isWarning ? 'summary-pct--warning' : 'summary-pct--safe'}`}
                    data-testid="header-power-percent"
                  >
                    {Number(usage.percent).toFixed(1)}%
                  </span>
                  <div className="mini-bar" aria-hidden="true">
                    <div
                      className={`mini-bar__fill ${isWarning ? 'mini-bar__fill--warning' : 'mini-bar__fill--safe'}`}
                      style={{ width: `${pct}%` }}
                    />
                    <div
                      className="mini-bar__threshold"
                      style={{ left: `${house.warnThresholdPct ?? 80}%` }}
                    />
                  </div>
                </div>

                <div className="summary-pills">
                  <span
                    className={`status-pill ${env.home ? 'status-pill--home' : 'status-pill--away'}`}
                    data-testid="header-home-status"
                  >
                    {env.home ? '在家' : '不在家'}
                  </span>
                  <span className="status-pill status-pill--temp" data-testid="header-temp">
                    室外 {env.tempC}°C
                  </span>
                  {isHighTemp && (
                    <span className="status-pill status-pill--hot" data-testid="header-high-temp">
                      高溫保護中 (≥35°C)
                    </span>
                  )}
                  {isWarning && (
                    <span className="status-pill status-pill--warn" data-testid="header-warning-pill">
                      高用電警告
                    </span>
                  )}
                  <span
                    className={`sync-indicator ${connectionError ? 'sync-indicator--error' : ''}`}
                    title={connectionError || '每秒自動同步後端狀態'}
                  >
                    <span className="sync-dot" />
                    {connectionError ? '連線異常' : '即時同步'}
                  </span>
                </div>
              </>
            ) : (
              <div className="summary-loading">
                {loading ? '正在載入智慧家庭狀態…' : '等待伺服器連線…'}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">
        {connectionError && (
          <div className="feedback-banner feedback-banner--error" role="alert" data-testid="connection-error-banner">
            <div className="feedback-banner__body">
              <strong>伺服器連線異常：</strong>
              <span>{connectionError}</span>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`feedback-banner feedback-banner--${feedback.kind}`}
            role="status"
            aria-live="polite"
            data-testid="action-feedback"
            data-kind={feedback.kind}
          >
            <div className="feedback-banner__body">
              <strong>{feedback.title}：</strong>
              <span>{feedback.message}</span>
            </div>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={clearFeedback}
              data-testid="dismiss-feedback-btn"
            >
              關閉
            </button>
          </div>
        )}

        {loading && !state ? (
          <div className="card loading-card" data-testid="app-loading">
            正在從後端載入系統狀態，請稍候…
          </div>
        ) : !state ? (
          <div className="card loading-card" data-testid="app-error">
            無法取得系統資料，請確認後端服務（port 3000）是否已啟動。
          </div>
        ) : (
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/sim" element={<Simulation />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SmartHomeProvider>
        <Layout />
      </SmartHomeProvider>
    </BrowserRouter>
  );
}
