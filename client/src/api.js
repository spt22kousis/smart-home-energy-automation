export class ApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK_ERROR', payload = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const options = {
    method,
    headers: {
      Accept: 'application/json',
    },
    signal,
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch (err) {
    if (err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError('無法連線至後端伺服器，請確認服務是否正常啟動。', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok || (data && data.ok === false)) {
    const errorMsg =
      data?.error?.message ||
      data?.message ||
      `請求失敗（HTTP ${response.status}）`;
    const errorCode = data?.error?.code || `HTTP_${response.status}`;
    throw new ApiError(errorMsg, {
      status: response.status,
      code: errorCode,
      payload: data,
    });
  }

  return data;
}

export const api = {
  getState(signal) {
    return request('/api/state', { signal });
  },

  getLogs({ level = '', limit = 200 } = {}, signal) {
    const params = new URLSearchParams();
    if (level && level !== 'ALL') {
      params.set('level', level);
    }
    if (limit) {
      params.set('limit', String(limit));
    }
    const qs = params.toString();
    return request(`/api/logs${qs ? `?${qs}` : ''}`, { signal });
  },

  // Rooms
  createRoom(name) {
    return request('/api/rooms', { method: 'POST', body: { name } });
  },
  updateRoom(id, name) {
    return request(`/api/rooms/${id}`, { method: 'PUT', body: { name } });
  },
  deleteRoom(id) {
    return request(`/api/rooms/${id}`, { method: 'DELETE' });
  },

  // Devices CRUD
  createDevice(payload) {
    return request('/api/devices', { method: 'POST', body: payload });
  },
  updateDevice(id, payload) {
    return request(`/api/devices/${id}`, { method: 'PUT', body: payload });
  },
  deleteDevice(id) {
    return request(`/api/devices/${id}`, { method: 'DELETE' });
  },

  // Device Controls
  turnDeviceOn(id) {
    return request(`/api/devices/${id}/on`, { method: 'POST' });
  },
  turnDeviceOff(id) {
    return request(`/api/devices/${id}/off`, { method: 'POST' });
  },

  // Notifications
  dismissNotification(id) {
    return request(`/api/notifications/${id}/dismiss`, { method: 'POST' });
  },

  // Simulation
  simArrive() {
    return request('/api/sim/arrive', { method: 'POST' });
  },
  simLeave() {
    return request('/api/sim/leave', { method: 'POST' });
  },
  simSetTemperature(tempC) {
    return request('/api/sim/temperature', { method: 'PUT', body: { tempC } });
  },
  simSetCapacity(capacityW) {
    return request('/api/sim/capacity', { method: 'PUT', body: { capacityW } });
  },
  simFailDevice(id) {
    return request(`/api/sim/devices/${id}/fail`, { method: 'POST' });
  },
  simRepairDevice(id) {
    return request(`/api/sim/devices/${id}/repair`, { method: 'POST' });
  },
  simLoadScenario(name) {
    return request(`/api/sim/scenarios/${encodeURIComponent(name)}`, { method: 'POST' });
  },
  simReset() {
    return request('/api/sim/reset', { method: 'POST' });
  },
};
