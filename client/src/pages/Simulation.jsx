import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { DEVICE_STATE_LABELS, DEVICE_TYPE_LABELS } from '../constants.js';
import { useSmartHome } from '../context/SmartHomeContext.jsx';
import { SCENARIOS } from '../scenarios.js';
import PowerGauge from '../components/PowerGauge.jsx';
import NotificationsPanel from '../components/NotificationsPanel.jsx';
import LogList from '../components/LogList.jsx';

const QUICK_TEMPS = [25, 28, 30, 33, 36];
const QUICK_CAPACITIES = [1000, 3000, 5000];
const LOG_LEVELS = [
  { key: 'ALL', label: '全部' },
  { key: 'INFO', label: 'INFO 資訊' },
  { key: 'WARNING', label: 'WARNING 警告' },
  { key: 'CRITICAL', label: 'CRITICAL 嚴重' },
];

export default function Simulation() {
  const { state, busy, mutationVersion, runAction, showFeedback } = useSmartHome();
  const { house, environment, usage, rooms = [], devices = [], recentLogs = [] } = state;

  const [tempInput, setTempInput] = useState(() => String(environment.tempC));
  const [capacityInput, setCapacityInput] = useState(() => String(house.capacityW));

  // Scenario guide state
  const [activeScenarioKey, setActiveScenarioKey] = useState('A');
  const [completedSteps, setCompletedSteps] = useState({});

  // Full logs state
  const [logLevel, setLogLevel] = useState('ALL');
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState(null);
  const logsAbortRef = useRef(null);

  const latestRecentSeq = recentLogs[0]?.seq ?? 0;
  const recentLogsLen = recentLogs.length;

  const fetchLogs = useCallback(async (level = logLevel) => {
    if (logsAbortRef.current) {
      logsAbortRef.current.abort();
    }
    const controller = new AbortController();
    logsAbortRef.current = controller;
    setLogsLoading(true);
    try {
      const res = await api.getLogs(
        { level: level === 'ALL' ? '' : level, limit: 200 },
        controller.signal
      );
      setLogs(res.logs || []);
      setLogsError(null);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setLogsError(err.message || '無法載入決策紀錄');
    } finally {
      if (logsAbortRef.current === controller) {
        setLogsLoading(false);
      }
    }
  }, [logLevel]);

  useEffect(() => {
    fetchLogs(logLevel);
    return () => {
      if (logsAbortRef.current) {
        logsAbortRef.current.abort();
      }
    };
  }, [logLevel, mutationVersion, latestRecentSeq, recentLogsLen, fetchLogs]);

  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const activeScenario =
    SCENARIOS.find((s) => s.key === activeScenarioKey) || SCENARIOS[0];

  // Quick Event Handlers
  const handleReset = async () => {
    const res = await runAction(() => api.simReset(), {
      fallbackSuccess: '系統已重置回初始狀態',
    });
    if (res.ok) {
      setCompletedSteps({});
      if (res.result?.state) {
        setTempInput(String(res.result.state.environment.tempC));
        setCapacityInput(String(res.result.state.house.capacityW));
      }
    }
  };

  const handleArrive = () => {
    runAction(() => api.simArrive(), { fallbackSuccess: '已觸發回家事件 (E1)' });
  };

  const handleLeave = () => {
    runAction(() => api.simLeave(), { fallbackSuccess: '已觸發離家事件 (E2)' });
  };

  const handleSetTemp = async (tempValue) => {
    const num = tempValue === '' ? null : Number(tempValue);
    const res = await runAction(() => api.simSetTemperature(num), {
      fallbackSuccess: `已將室外溫度設定為 ${tempValue}°C`,
    });
    if (res.ok && res.result?.state) {
      setTempInput(String(res.result.state.environment.tempC));
    }
  };

  const handleSetCapacity = async (capValue) => {
    const num = capValue === '' ? null : Number(capValue);
    const res = await runAction(() => api.simSetCapacity(num), {
      fallbackSuccess: `已將用電容量設定為 ${capValue}W`,
    });
    if (res.ok && res.result?.state) {
      setCapacityInput(String(res.result.state.house.capacityW));
    }
  };

  // Scenario Guide Handlers
  const handleLoadScenario = async (scenarioKey) => {
    const res = await runAction(() => api.simLoadScenario(scenarioKey), {
      fallbackSuccess: `已載入情境 ${scenarioKey} 初始條件`,
    });
    if (res.ok) {
      setCompletedSteps({});
      if (res.result?.state) {
        setTempInput(String(res.result.state.environment.tempC));
        setCapacityInput(String(res.result.state.house.capacityW));
      }
    }
  };

  const handleRunScenarioStep = async (step) => {
    const { action } = step;

    const findDeviceByCode = (code) =>
      devices.find((d) => d.code === code) || null;

    let res;
    if (action.type === 'arrive') {
      res = await runAction(() => api.simArrive());
    } else if (action.type === 'leave') {
      res = await runAction(() => api.simLeave());
    } else if (action.type === 'setTemp') {
      res = await runAction(() => api.simSetTemperature(action.tempC));
      if (res.ok && res.result?.state) {
        setTempInput(String(res.result.state.environment.tempC));
      }
    } else if (action.type === 'setCapacity') {
      res = await runAction(() => api.simSetCapacity(action.capacityW));
      if (res.ok && res.result?.state) {
        setCapacityInput(String(res.result.state.house.capacityW));
      }
    } else if (
      action.type === 'deviceOn' ||
      action.type === 'deviceOff' ||
      action.type === 'failDevice' ||
      action.type === 'repairDevice'
    ) {
      const target = findDeviceByCode(action.deviceCode);
      if (!target) {
        showFeedback({
          kind: 'error',
          title: '找不到指定裝置',
          message: `目前清單中找不到編號 ${action.deviceCode}，請先點擊上方「載入初始條件」。`,
        });
        return;
      }
      if (action.type === 'deviceOn') {
        res = await runAction(() => api.turnDeviceOn(target.id));
      } else if (action.type === 'deviceOff') {
        res = await runAction(() => api.turnDeviceOff(target.id));
      } else if (action.type === 'failDevice') {
        res = await runAction(() => api.simFailDevice(target.id));
      } else if (action.type === 'repairDevice') {
        res = await runAction(() => api.simRepairDevice(target.id));
      }
    }

    // Mark step executed (even when expected outcome is HTTP 400/409, e.g. D1-2 or D2-2)
    if (res) {
      setCompletedSteps((prev) => ({ ...prev, [step.id]: true }));
    }
  };

  return (
    <div className="page-stack" data-testid="simulation-page">
      {/* Compact Live Status & Notifications */}
      <div className="sim-top-grid">
        <section className="card">
          <div className="card__header">
            <div>
              <h2 className="card__title">即時負載快覽</h2>
              <p className="card__subtitle">
                目前：{environment.home ? '在家' : '不在家'} ｜ 室外 {environment.tempC}°C
                {environment.tempC >= 35 ? '（高溫保護啟用中）' : ''}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--danger"
              disabled={busy}
              onClick={handleReset}
              data-testid="sim-reset-btn"
            >
              系統重置（回初始狀態）
            </button>
          </div>
          <PowerGauge house={house} usage={usage} compact />
        </section>

        <NotificationsPanel compact />
      </div>

      {/* Quick Event Controls */}
      <section className="card" data-testid="sim-events-section">
        <div className="card__header">
          <div>
            <h2 className="card__title">快速事件控制</h2>
            <p className="card__subtitle">
              直接觸發居家狀態、室外溫度與總容量事件（所有驗證與決策均由後端處理）
            </p>
          </div>
        </div>

        <div className="form-grid-2">
          {/* Home / Away */}
          <div className="sim-control-block">
            <div className="sim-control-block__header">
              <h3 className="sim-control-block__title">居家事件（E1 回家 ／ E2 離家）</h3>
              <span
                className={`badge ${environment.home ? 'badge--state-ON' : 'badge--state-OFF'}`}
                data-testid="sim-home-badge"
              >
                目前：{environment.home ? '在家' : '不在家'}
              </span>
            </div>
            <div className="quick-btn-row">
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy}
                onClick={handleArrive}
                data-testid="sim-arrive-btn"
              >
                觸發回家 (E1)
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={handleLeave}
                data-testid="sim-leave-btn"
              >
                觸發離家 (E2)
              </button>
            </div>
            <span className="form-hint">
              重複觸發相同居家狀態將回傳 409 錯誤；離家僅關閉一般與可降載裝置並執行 R4。
            </span>
          </div>

          {/* Temperature */}
          <div className="sim-control-block">
            <div className="sim-control-block__header">
              <h3 className="sim-control-block__title">室外溫度調整（E4）</h3>
              <span className="chip" data-testid="sim-temp-badge">
                目前：{environment.tempC} °C
              </span>
            </div>
            <form
              className="inline-form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                handleSetTemp(tempInput);
              }}
            >
              <input
                type="number"
                className="input"
                aria-label="室外溫度（°C）"
                placeholder="-10 ～ 50"
                value={tempInput}
                onChange={(e) => setTempInput(e.target.value)}
                data-testid="sim-temp-input"
              />
              <button
                type="submit"
                className="btn btn--primary"
                disabled={busy}
                data-testid="sim-temp-submit"
              >
                設定溫度
              </button>
            </form>
            <div className="quick-btn-row">
              {QUICK_TEMPS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn btn--sm ${environment.tempC === t ? 'btn--active-filter' : 'btn--ghost'}`}
                  disabled={busy}
                  onClick={() => handleSetTemp(t)}
                  data-testid={`sim-temp-quick-${t}`}
                >
                  {t}°C
                </button>
              ))}
            </div>
            <span className="form-hint">
              允許範圍 −10～50°C；跨 28°C（在家）自動開冷氣，≥35°C 啟用高溫保護。
            </span>
          </div>

          {/* Capacity */}
          <div className="sim-control-block" style={{ gridColumn: '1 / -1' }}>
            <div className="sim-control-block__header">
              <h3 className="sim-control-block__title">全家用電容量調整（E6）</h3>
              <span className="chip" data-testid="sim-capacity-badge">
                目前容量：{house.capacityW} W
              </span>
            </div>
            <div className="form-grid-2">
              <form
                className="inline-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSetCapacity(capacityInput);
                }}
              >
                <input
                  type="number"
                  className="input"
                  aria-label="用電容量（W）"
                  placeholder="1000 ～ 10000"
                  value={capacityInput}
                  onChange={(e) => setCapacityInput(e.target.value)}
                  data-testid="sim-capacity-input"
                />
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={busy}
                  data-testid="sim-capacity-submit"
                >
                  設定容量
                </button>
              </form>
              <div className="quick-btn-row">
                {QUICK_CAPACITIES.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`btn btn--sm ${house.capacityW === cap ? 'btn--active-filter' : 'btn--ghost'}`}
                    disabled={busy}
                    onClick={() => handleSetCapacity(cap)}
                    data-testid={`sim-capacity-quick-${cap}`}
                  >
                    {cap}W
                  </button>
                ))}
              </div>
            </div>
            <span className="form-hint">
              允許範圍 1000–10000W 且不可低於必要裝置總額定功率；調低超載觸發 R5，調高觸發 R4。
            </span>
          </div>
        </div>
      </section>

      {/* Scenario Guide */}
      <section className="card" data-testid="scenario-guide-section">
        <div className="card__header">
          <div>
            <h2 className="card__title">情境導覽（可重現驗收測試）</h2>
            <p className="card__subtitle">
              一鍵載入初始條件，並依序點擊測試步驟對照右側預期結果
            </p>
          </div>
        </div>

        <div className="scenario-tabs" role="tablist" aria-label="預設測試情境">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.key}
              type="button"
              role="tab"
              aria-selected={activeScenario.key === sc.key}
              className={`scenario-tab ${activeScenario.key === sc.key ? 'scenario-tab--active' : ''}`}
              onClick={() => setActiveScenarioKey(sc.key)}
              data-testid={`scenario-tab-${sc.key}`}
            >
              {sc.shortLabel}
            </button>
          ))}
        </div>

        <div className="scenario-box" data-testid={`scenario-panel-${activeScenario.key}`}>
          <div className="scenario-box__header">
            <div>
              <h3 className="scenario-box__title">{activeScenario.title}</h3>
              <p className="scenario-box__given">
                <strong>初始條件（Given）：</strong>
                {activeScenario.givenSummary}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--success"
              disabled={busy}
              onClick={() => handleLoadScenario(activeScenario.key)}
              data-testid={`scenario-load-${activeScenario.key}`}
            >
              載入初始條件（情境 {activeScenario.key}）
            </button>
          </div>

          <ol className="scenario-steps">
            {activeScenario.steps.map((step, idx) => {
              const isDone = Boolean(completedSteps[step.id]);
              return (
                <li
                  key={step.id}
                  className={`scenario-step ${isDone ? 'scenario-step--done' : ''}`}
                  data-testid={`scenario-step-row-${step.id}`}
                >
                  <div className="scenario-step__action">
                    <span className="scenario-step__num">
                      步驟 {idx + 1} {isDone ? '✓ 已執行' : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={busy}
                      onClick={() => handleRunScenarioStep(step)}
                      data-testid={`scenario-step-${step.id}`}
                    >
                      {step.label}
                    </button>
                  </div>
                  <div className="scenario-step__expected">
                    <strong>預期結果（Then）：</strong>
                    {step.expected}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Device Simulation Table */}
      <section className="card" data-testid="sim-devices-section">
        <div className="card__header">
          <div>
            <h2 className="card__title">
              裝置模擬操作表
              <span className="count-pill">{devices.length}</span>
            </h2>
            <p className="card__subtitle">
              快速對任意裝置執行開啟、關閉、模擬故障或修復，即時檢視狀態與功率變化
            </p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table" data-testid="sim-devices-table">
            <thead>
              <tr>
                <th>編號</th>
                <th>名稱</th>
                <th>空間</th>
                <th>類型 / 優先</th>
                <th>目前狀態</th>
                <th>目前功率 / 額定（降載）</th>
                <th>模擬操作</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => {
                const roomName = roomMap.get(d.roomId)?.name || '—';
                return (
                  <tr
                    key={d.id}
                    data-testid={`sim-device-row-${d.code}`}
                    data-device-state={d.state}
                  >
                    <td>
                      <span className="device-code">{d.code}</span>
                    </td>
                    <td>
                      <strong>{d.name}</strong>
                    </td>
                    <td>{roomName}</td>
                    <td>
                      <div className="device-card__tags">
                        <span className={`chip chip--${d.type}`}>
                          {DEVICE_TYPE_LABELS[d.type] || d.type}
                        </span>
                        <span className="chip">優先 {d.priority}</span>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge badge--state-${d.state}`}
                        data-testid={`sim-device-state-${d.code}`}
                      >
                        {DEVICE_STATE_LABELS[d.state] || d.state}
                      </span>
                    </td>
                    <td>
                      <strong data-testid={`sim-device-power-${d.code}`}>
                        {d.currentPowerW} W
                      </strong>{' '}
                      <span className="form-hint">
                        / {d.ratedW}W{d.reducedW != null ? `（降載 ${d.reducedW}W）` : ''}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn--sm btn--primary"
                          disabled={busy}
                          onClick={() =>
                            runAction(() => api.turnDeviceOn(d.id), {
                              fallbackSuccess: `已送出 ${d.name} 開啟請求`,
                            })
                          }
                          data-testid={`sim-device-on-${d.code}`}
                        >
                          開啟
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={busy}
                          onClick={() =>
                            runAction(() => api.turnDeviceOff(d.id), {
                              fallbackSuccess: `已關閉 ${d.name}`,
                            })
                          }
                          data-testid={`sim-device-off-${d.code}`}
                        >
                          關閉
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--danger-outline"
                          disabled={busy}
                          onClick={() =>
                            runAction(() => api.simFailDevice(d.id), {
                              fallbackSuccess: `已模擬 ${d.name} 故障`,
                            })
                          }
                          data-testid={`sim-device-fail-${d.code}`}
                        >
                          模擬故障
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--success"
                          disabled={busy}
                          onClick={() =>
                            runAction(() => api.simRepairDevice(d.id), {
                              fallbackSuccess: `已修復 ${d.name}`,
                            })
                          }
                          data-testid={`sim-device-repair-${d.code}`}
                        >
                          修復
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full Decision Log Viewer */}
      <section className="card" data-testid="sim-logs-viewer">
        <div className="card__header">
          <div>
            <h2 className="card__title">
              完整決策紀錄檢視器
              <span className="count-pill" data-testid="sim-logs-count">
                {logs.length}
              </span>
            </h2>
            <p className="card__subtitle">
              從 GET /api/logs 查詢系統完整決策紀錄，支援依等級篩選與即時重新整理
            </p>
          </div>
          <div className="filter-bar">
            <div className="filter-group" role="group" aria-label="紀錄等級篩選">
              {LOG_LEVELS.map((lv) => (
                <button
                  key={lv.key}
                  type="button"
                  className={`btn btn--sm ${logLevel === lv.key ? 'btn--active-filter' : 'btn--ghost'}`}
                  onClick={() => setLogLevel(lv.key)}
                  data-testid={`log-filter-${lv.key}`}
                >
                  {lv.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              disabled={logsLoading}
              onClick={() => fetchLogs(logLevel)}
              data-testid="logs-refresh-btn"
            >
              {logsLoading ? '重新整理中…' : '重新整理'}
            </button>
          </div>
        </div>

        {logsError && (
          <div className="feedback-banner feedback-banner--error" role="alert">
            <span>載入紀錄失敗：{logsError}</span>
          </div>
        )}

        <LogList
          logs={logs}
          devices={devices}
          emptyText={
            logLevel === 'ALL'
              ? '目前尚無任何決策紀錄。'
              : `目前沒有等級為 ${logLevel} 的決策紀錄。`
          }
          testId="sim-full-logs"
        />
      </section>
    </div>
  );
}
