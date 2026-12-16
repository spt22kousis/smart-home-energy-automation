import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  DEVICE_STATE_LABELS,
  DEVICE_TYPE_LABELS,
  DEVICE_TYPE_OPTIONS,
} from '../constants.js';
import { useSmartHome } from '../context/SmartHomeContext.jsx';

function createEmptyDeviceForm(defaultRoomId = '') {
  return {
    name: '',
    roomId: defaultRoomId ? String(defaultRoomId) : '',
    type: 'normal',
    ratedW: '',
    reducedW: '',
    priority: '3',
    thermostatic: false,
    autoOnArrive: false,
  };
}

export default function Settings() {
  const { state, busy, runAction } = useSmartHome();
  const { rooms = [], devices = [], house } = state;

  // Room state
  const [newRoomName, setNewRoomName] = useState('');
  const [editingRoomId, setEditingRoomId] = useState(null);
  const [editingRoomName, setEditingRoomName] = useState('');

  // Device form state
  const [editingDeviceId, setEditingDeviceId] = useState(null);
  const [deviceForm, setDeviceForm] = useState(() =>
    createEmptyDeviceForm(rooms[0]?.id ?? '')
  );

  // Keep default roomId valid if rooms list changes while creating
  useEffect(() => {
    if (!editingDeviceId && rooms.length > 0) {
      const exists = rooms.some((r) => String(r.id) === String(deviceForm.roomId));
      if (!exists) {
        setDeviceForm((prev) => ({ ...prev, roomId: String(rooms[0].id) }));
      }
    }
  }, [rooms, editingDeviceId, deviceForm.roomId]);

  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const deviceCountByRoom = rooms.reduce((acc, r) => {
    acc[r.id] = 0;
    return acc;
  }, {});
  for (const d of devices) {
    deviceCountByRoom[d.roomId] = (deviceCountByRoom[d.roomId] || 0) + 1;
  }

  const editingDeviceLive = editingDeviceId
    ? devices.find((d) => d.id === editingDeviceId) || null
    : null;

  // Room Handlers
  const handleAddRoom = async (e) => {
    e.preventDefault();
    const res = await runAction(() => api.createRoom(newRoomName.trim()), {
      fallbackSuccess: '已新增房間',
    });
    if (res.ok) {
      setNewRoomName('');
    }
  };

  const handleStartEditRoom = (room) => {
    setEditingRoomId(room.id);
    setEditingRoomName(room.name);
  };

  const handleSaveEditRoom = async (e, roomId) => {
    e.preventDefault();
    const res = await runAction(() => api.updateRoom(roomId, editingRoomName.trim()), {
      fallbackSuccess: '已更新房間名稱',
    });
    if (res.ok) {
      setEditingRoomId(null);
      setEditingRoomName('');
    }
  };

  const handleDeleteRoom = async (room) => {
    const res = await runAction(() => api.deleteRoom(room.id), {
      fallbackSuccess: `已刪除房間「${room.name}」`,
    });
    if (res.ok && editingRoomId === room.id) {
      setEditingRoomId(null);
      setEditingRoomName('');
    }
  };

  // Device Form Handlers
  const handleTypeChange = (nextType) => {
    setDeviceForm((prev) => {
      const next = { ...prev, type: nextType };
      if (nextType === 'essential') {
        next.priority = '1';
      }
      if (nextType !== 'reducible') {
        next.reducedW = '';
      }
      return next;
    });
  };

  const handleStartEditDevice = (device) => {
    setEditingDeviceId(device.id);
    setDeviceForm({
      name: device.name,
      roomId: String(device.roomId),
      type: device.type,
      ratedW: String(device.ratedW),
      reducedW: device.reducedW != null ? String(device.reducedW) : '',
      priority: String(device.priority),
      thermostatic: Boolean(device.thermostatic),
      autoOnArrive: Boolean(device.autoOnArrive),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetDeviceForm = () => {
    setEditingDeviceId(null);
    setDeviceForm(createEmptyDeviceForm(rooms[0]?.id ?? ''));
  };

  const handleSubmitDevice = async (e) => {
    e.preventDefault();
    const payload = {
      name: deviceForm.name.trim(),
      roomId: deviceForm.roomId === '' ? null : Number(deviceForm.roomId),
      type: deviceForm.type,
      ratedW: deviceForm.ratedW === '' ? null : Number(deviceForm.ratedW),
      reducedW:
        deviceForm.type === 'reducible'
          ? deviceForm.reducedW === ''
            ? null
            : Number(deviceForm.reducedW)
          : null,
      priority: deviceForm.priority === '' ? null : Number(deviceForm.priority),
      thermostatic: Boolean(deviceForm.thermostatic),
      autoOnArrive: Boolean(deviceForm.autoOnArrive),
    };

    if (editingDeviceId != null) {
      const res = await runAction(() => api.updateDevice(editingDeviceId, payload), {
        fallbackSuccess: '已更新裝置設定',
      });
      if (res.ok) {
        handleResetDeviceForm();
      }
    } else {
      const res = await runAction(() => api.createDevice(payload), {
        fallbackSuccess: '已新增裝置（初始狀態為已關閉）',
      });
      if (res.ok) {
        handleResetDeviceForm();
      }
    }
  };

  const handleDeleteDevice = async (device) => {
    const res = await runAction(() => api.deleteDevice(device.id), {
      fallbackSuccess: `已刪除裝置 ${device.code} ${device.name}`,
    });
    if (res.ok && editingDeviceId === device.id) {
      handleResetDeviceForm();
    }
  };

  return (
    <div className="page-stack" data-testid="settings-page">
      <div className="settings-grid">
        {/* Room Management */}
        <section className="card" data-testid="room-management-section">
          <div className="card__header">
            <div>
              <h2 className="card__title">
                房間管理
                <span className="count-pill">{rooms.length}</span>
              </h2>
              <p className="card__subtitle">新增、重新命名或刪除空房間（含裝置的房間不可刪除）</p>
            </div>
          </div>

          <form
            className="inline-form"
            onSubmit={handleAddRoom}
            noValidate
            data-testid="add-room-form"
          >
            <input
              type="text"
              className="input"
              placeholder="輸入新房間名稱（例如：書房）"
              aria-label="新房間名稱"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              data-testid="new-room-name-input"
            />
            <button
              type="submit"
              className="btn btn--primary"
              disabled={busy}
              data-testid="add-room-submit"
            >
              新增房間
            </button>
          </form>

          <ul className="room-list" data-testid="rooms-list">
            {rooms.map((room) => {
              const count = deviceCountByRoom[room.id] || 0;
              const isEditing = editingRoomId === room.id;

              return (
                <li
                  key={room.id}
                  className="room-list-item"
                  data-testid={`room-item-${room.id}`}
                >
                  {isEditing ? (
                    <form
                      className="inline-form"
                      style={{ width: '100%' }}
                      onSubmit={(e) => handleSaveEditRoom(e, room.id)}
                      noValidate
                    >
                      <input
                        type="text"
                        className="input"
                        aria-label="編輯房間名稱"
                        value={editingRoomName}
                        onChange={(e) => setEditingRoomName(e.target.value)}
                        data-testid={`room-edit-input-${room.id}`}
                      />
                      <button
                        type="submit"
                        className="btn btn--sm btn--primary"
                        disabled={busy}
                        data-testid={`room-save-${room.id}`}
                      >
                        儲存
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        onClick={() => {
                          setEditingRoomId(null);
                          setEditingRoomName('');
                        }}
                        data-testid={`room-cancel-${room.id}`}
                      >
                        取消
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="room-list-item__info">
                        <span className="room-list-item__name">{room.name}</span>
                        <span className="chip">{count} 個裝置</span>
                      </div>
                      <div className="room-list-item__actions">
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={busy}
                          onClick={() => handleStartEditRoom(room)}
                          data-testid={`room-edit-${room.id}`}
                        >
                          改名
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--danger-outline"
                          disabled={busy}
                          onClick={() => handleDeleteRoom(room)}
                          title={count > 0 ? '此房間仍有裝置，刪除將被後端拒絕（409）' : `刪除 ${room.name}`}
                          data-testid={`room-delete-${room.id}`}
                        >
                          刪除
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Device Create / Edit Form */}
        <section className="card" data-testid="device-form-section">
          <div className="card__header">
            <div>
              <h2 className="card__title">
                {editingDeviceLive
                  ? `編輯裝置：${editingDeviceLive.code} ${editingDeviceLive.name}`
                  : '新增裝置'}
              </h2>
              <p className="card__subtitle">
                {editingDeviceLive
                  ? '修改裝置參數（裝置必須先處於「已關閉」狀態才可儲存修改）'
                  : `新增後的裝置預設為已關閉（OFF）；必要裝置總額定功率不可超過目前容量（${house.capacityW}W）`}
              </p>
            </div>
            {editingDeviceId != null && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={handleResetDeviceForm}
                data-testid="device-form-cancel-top"
              >
                切換回新增模式
              </button>
            )}
          </div>

          {editingDeviceLive && editingDeviceLive.state !== 'OFF' && (
            <div className="banner banner--warning" data-testid="device-edit-non-off-warning">
              <div className="banner__content">
                <span className="badge badge--warning">不可修改狀態</span>
                <span>
                  此裝置目前為「{DEVICE_STATE_LABELS[editingDeviceLive.state] || editingDeviceLive.state}」，
                  需先關閉才能修改設定（直接送出將顯示後端 409 錯誤）。
                </span>
              </div>
            </div>
          )}

          <form
            className="form-stack"
            onSubmit={handleSubmitDevice}
            noValidate
            data-testid="device-form"
          >
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label" htmlFor="device-name">
                  裝置名稱
                </label>
                <input
                  id="device-name"
                  type="text"
                  className="input"
                  placeholder="例如：除濕機、烘衣機"
                  value={deviceForm.name}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, name: e.target.value }))}
                  data-testid="device-form-name"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="device-room">
                  所屬空間
                </label>
                <select
                  id="device-room"
                  className="select"
                  value={deviceForm.roomId}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, roomId: e.target.value }))}
                  data-testid="device-form-room"
                >
                  {rooms.length === 0 && <option value="">請先新增房間</option>}
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label" htmlFor="device-type">
                  裝置類型
                </label>
                <select
                  id="device-type"
                  className="select"
                  value={deviceForm.type}
                  onChange={(e) => handleTypeChange(e.target.value)}
                  data-testid="device-form-type"
                >
                  {DEVICE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="device-priority">
                  優先等級（1 最高 ～ 5 最低）
                </label>
                <input
                  id="device-priority"
                  type="number"
                  className="input"
                  value={deviceForm.priority}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, priority: e.target.value }))}
                  data-testid="device-form-priority"
                />
                {deviceForm.type === 'essential' ? (
                  <span className="form-hint form-hint--warn">
                    必要裝置的優先等級必須為 1（已自動建議設為 1）。
                  </span>
                ) : (
                  <span className="form-hint">數字越小優先權越高，範圍為 1 至 5。</span>
                )}
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label" htmlFor="device-ratedW">
                  額定功率（W）
                </label>
                <input
                  id="device-ratedW"
                  type="number"
                  className="input"
                  placeholder="例如：1200"
                  value={deviceForm.ratedW}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, ratedW: e.target.value }))}
                  data-testid="device-form-ratedW"
                />
                <span className="form-hint">必須為大於 0 的正數。</span>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="device-reducedW">
                  降載功率（W）
                </label>
                <input
                  id="device-reducedW"
                  type="number"
                  className="input"
                  placeholder={
                    deviceForm.type === 'reducible'
                      ? '必須大於 0 且小於額定功率'
                      : '僅「可降載」類型啟用'
                  }
                  disabled={deviceForm.type !== 'reducible'}
                  value={deviceForm.reducedW}
                  onChange={(e) => setDeviceForm((p) => ({ ...p, reducedW: e.target.value }))}
                  data-testid="device-form-reducedW"
                />
                <span className="form-hint">
                  {deviceForm.type === 'reducible'
                    ? '須滿足 0 < 降載功率 < 額定功率。'
                    : '非可降載類型無需設定降載功率。'}
                </span>
              </div>
            </div>

            <div className="checkbox-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={deviceForm.thermostatic}
                  onChange={(e) =>
                    setDeviceForm((p) => ({ ...p, thermostatic: e.target.checked }))
                  }
                  data-testid="device-form-thermostatic"
                />
                <span>溫控裝置（跨 28°C 自動開、≥35°C 受高溫保護）</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={deviceForm.autoOnArrive}
                  onChange={(e) =>
                    setDeviceForm((p) => ({ ...p, autoOnArrive: e.target.checked }))
                  }
                  data-testid="device-form-autoOnArrive"
                />
                <span>回家時自動開啟（E1 觸發）</span>
              </label>
            </div>

            <div className="quick-btn-row">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={busy}
                data-testid="device-form-submit"
              >
                {editingDeviceId != null ? '儲存裝置變更' : '新增裝置'}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={handleResetDeviceForm}
                data-testid="device-form-cancel"
              >
                {editingDeviceId != null ? '取消編輯' : '清空表單'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Device List Table */}
      <section className="card" data-testid="device-management-section">
        <div className="card__header">
          <div>
            <h2 className="card__title">
              裝置清單
              <span className="count-pill">{devices.length}</span>
            </h2>
            <p className="card__subtitle">
              非「已關閉」狀態的裝置不可修改或刪除；點擊操作仍會由後端驗證並回報明確原因
            </p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table" data-testid="settings-device-list">
            <thead>
              <tr>
                <th>編號</th>
                <th>名稱</th>
                <th>空間</th>
                <th>類型</th>
                <th>優先</th>
                <th>額定 / 降載</th>
                <th>自動化屬性</th>
                <th>目前狀態</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => {
                const roomName = roomMap.get(d.roomId)?.name || '—';
                const isNonOff = d.state !== 'OFF';

                return (
                  <tr key={d.id} data-testid={`settings-device-row-${d.code}`}>
                    <td>
                      <span className="device-code">{d.code}</span>
                    </td>
                    <td>
                      <strong>{d.name}</strong>
                    </td>
                    <td>{roomName}</td>
                    <td>
                      <span className={`chip chip--${d.type}`}>
                        {DEVICE_TYPE_LABELS[d.type] || d.type}
                      </span>
                    </td>
                    <td>{d.priority}</td>
                    <td>
                      {d.ratedW} W{d.reducedW != null ? ` / ${d.reducedW} W` : ''}
                    </td>
                    <td>
                      <div className="device-card__tags">
                        {d.thermostatic && <span className="chip chip--feature">溫控</span>}
                        {d.autoOnArrive && <span className="chip chip--feature">回家自動開</span>}
                        {!d.thermostatic && !d.autoOnArrive && (
                          <span className="form-hint">—</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className={`badge badge--state-${d.state}`}>
                        {DEVICE_STATE_LABELS[d.state] || d.state}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={busy}
                          onClick={() => handleStartEditDevice(d)}
                          data-testid={`device-edit-${d.code}`}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--danger-outline"
                          disabled={busy}
                          onClick={() => handleDeleteDevice(d)}
                          data-testid={`device-delete-${d.code}`}
                        >
                          刪除
                        </button>
                      </div>
                      {isNonOff && (
                        <span className="lock-note" data-testid={`device-lock-hint-${d.code}`}>
                          需先關閉才能編輯/刪除
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
