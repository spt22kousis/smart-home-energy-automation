import {
  HIGH_TEMP_PROTECT_C,
  NOTIFICATION_KINDS,
  RESTORE_CAP_PCT,
  WARN_THRESHOLD_PCT,
} from './constants.js';
import { appendLog, appendLogWithNotification } from './log.js';

export function getDevicePowerW(device) {
  if (device.state === 'ON') return device.ratedW;
  if (device.state === 'REDUCED') return device.reducedW ?? 0;
  return 0;
}

export function getCurrentUsageW(state) {
  return state.devices.reduce((sum, device) => sum + getDevicePowerW(device), 0);
}

export function getEssentialTotalRatedW(state, excludeDeviceId = null) {
  return state.devices
    .filter((d) => d.type === 'essential' && d.id !== excludeDeviceId)
    .reduce((sum, d) => sum + d.ratedW, 0);
}

export function isWarningActive(currentW, capacityW, warnThresholdPct = WARN_THRESHOLD_PCT) {
  return currentW * 100 > capacityW * warnThresholdPct;
}

export function isWithinRestoreCap(projectedW, capacityW, restoreCapPct = RESTORE_CAP_PCT) {
  return projectedW * 100 <= capacityW * restoreCapPct;
}

export function calcUsagePercent(currentW, capacityW) {
  if (capacityW <= 0) return 0;
  return Math.round((currentW * 1000) / capacityW) / 10;
}

export function isHighTempProtected(state, device) {
  return (
    state.environment.tempC >= HIGH_TEMP_PROTECT_C &&
    Boolean(device.thermostatic) &&
    device.type === 'reducible'
  );
}

function compareCandidateReleaseOrder(a, b) {
  if (b.device.priority !== a.device.priority) {
    return b.device.priority - a.device.priority;
  }
  if (b.releasableW !== a.releasableW) {
    return b.releasableW - a.releasableW;
  }
  return a.device.id - b.device.id;
}

export function getCandidatesForR3(state, targetDevice) {
  const candidates = [];

  for (const device of state.devices) {
    if (device.id === targetDevice.id) continue;
    if (device.type === 'essential') continue; // R1
    if (device.priority <= targetDevice.priority) continue; // DEC-1
    if (device.state !== 'ON') continue;

    if (device.type === 'deferrable') {
      candidates.push({
        device,
        action: 'DELAY',
        releasableW: device.ratedW,
      });
    } else if (device.type === 'reducible') {
      if (isHighTempProtected(state, device)) continue; // E4 high-temp protection
      candidates.push({
        device,
        action: 'REDUCE',
        releasableW: device.ratedW - device.reducedW,
      });
    }
  }

  candidates.sort(compareCandidateReleaseOrder);
  return candidates;
}

export function getCandidatesForR5Stage1(state) {
  const candidates = [];

  for (const device of state.devices) {
    if (device.type === 'essential') continue; // R1
    if (device.state !== 'ON') continue;

    if (device.type === 'deferrable') {
      candidates.push({
        device,
        action: 'DELAY',
        releasableW: device.ratedW,
      });
    } else if (device.type === 'reducible') {
      if (isHighTempProtected(state, device)) continue; // E4 high-temp protection
      candidates.push({
        device,
        action: 'REDUCE',
        releasableW: device.ratedW - device.reducedW,
      });
    }
  }

  candidates.sort(compareCandidateReleaseOrder);
  return candidates;
}

function selectCandidatesUntilEnough(candidates, remainingW, neededW) {
  const selected = [];
  let releasedW = 0;

  if (remainingW >= neededW) {
    return { selected, releasedW };
  }

  for (const candidate of candidates) {
    selected.push(candidate);
    releasedW += candidate.releasableW;
    if (remainingW + releasedW >= neededW) {
      break;
    }
  }

  return { selected, releasedW };
}

function applySelectedCandidates(state, selected, targetDevice, isRestoreFull, beforeW, afterW, ctx) {
  const targetNeedW = isRestoreFull
    ? targetDevice.ratedW - targetDevice.reducedW
    : targetDevice.ratedW;
  const purpose = isRestoreFull
    ? `為恢復${targetDevice.name}全功率（+${targetNeedW}W）`
    : `為啟動${targetDevice.name}（${targetDevice.ratedW}W）`;

  for (const cand of selected) {
    if (cand.action === 'DELAY') {
      cand.device.state = 'DELAYED';
      const message = `${purpose}，${cand.device.name}已延後（優先等級 ${cand.device.priority}）。用電 ${beforeW}W → ${afterW}W`;
      appendLogWithNotification(
        state,
        {
          level: 'WARNING',
          message,
          deviceId: cand.device.id,
          usageBeforeW: beforeW,
          usageAfterW: afterW,
          kind: NOTIFICATION_KINDS.DECISION_WARNING,
          dismissible: true,
        },
        ctx,
      );
    } else {
      cand.device.state = 'REDUCED';
      const message = `${purpose}，${cand.device.name}已降載至 ${cand.device.reducedW}W（優先等級 ${cand.device.priority}）。用電 ${beforeW}W → ${afterW}W`;
      appendLogWithNotification(
        state,
        {
          level: 'WARNING',
          message,
          deviceId: cand.device.id,
          usageBeforeW: beforeW,
          usageAfterW: afterW,
          kind: NOTIFICATION_KINDS.DECISION_WARNING,
          dismissible: true,
        },
        ctx,
      );
    }
  }
}

/**
 * R3: 裝置開啟請求 / 已降載裝置恢復全功率請求
 * 前提：device.state !== 'FAILED' 且 device.state !== 'ON'
 */
export function requestDeviceOn(state, targetDevice, ctx = {}) {
  const isRestoreFull = targetDevice.state === 'REDUCED';
  const wasDelayed = targetDevice.state === 'DELAYED';
  const beforeW = getCurrentUsageW(state);
  const capacityW = state.house.capacityW;
  const remainingW = capacityW - beforeW;
  const needFullW = isRestoreFull
    ? targetDevice.ratedW - targetDevice.reducedW
    : targetDevice.ratedW;

  const candidates = getCandidatesForR3(state, targetDevice);
  const totalReleasableW = candidates.reduce((sum, c) => sum + c.releasableW, 0);

  // R3 步驟 1：剩餘容量直接足夠全功率
  if (needFullW <= remainingW) {
    targetDevice.state = 'ON';
    const afterW = getCurrentUsageW(state);
    const message = isRestoreFull
      ? `${targetDevice.name}已恢復全功率開啟（${targetDevice.ratedW}W）`
      : `${targetDevice.name}已開啟（${targetDevice.ratedW}W）`;
    appendLog(
      state,
      {
        level: 'INFO',
        message,
        deviceId: targetDevice.id,
        usageBeforeW: beforeW,
        usageAfterW: afterW,
      },
      ctx,
    );
    return {
      outcome: isRestoreFull ? 'RESTORED' : 'ON',
      message,
    };
  }

  // R3 步驟 2：透過延後/降載較低優先候選裝置後，容量足夠全功率
  if (needFullW <= remainingW + totalReleasableW) {
    const { selected, releasedW } = selectCandidatesUntilEnough(
      candidates,
      remainingW,
      needFullW,
    );
    const afterW = beforeW - releasedW + needFullW;

    applySelectedCandidates(
      state,
      selected,
      targetDevice,
      isRestoreFull,
      beforeW,
      afterW,
      ctx,
    );

    targetDevice.state = 'ON';
    const actualAfterW = getCurrentUsageW(state);
    const message = isRestoreFull
      ? `${targetDevice.name}已恢復全功率開啟（${targetDevice.ratedW}W）`
      : `${targetDevice.name}已開啟（${targetDevice.ratedW}W）`;
    appendLog(
      state,
      {
        level: 'INFO',
        message,
        deviceId: targetDevice.id,
        usageBeforeW: beforeW,
        usageAfterW: actualAfterW,
      },
      ctx,
    );
    return {
      outcome: isRestoreFull ? 'RESTORED' : 'ON',
      message,
    };
  }

  // R3 步驟 3：僅限非恢復全功率請求且為可降載裝置，嘗試以降載功率啟動
  if (!isRestoreFull && targetDevice.type === 'reducible') {
    const needReducedW = targetDevice.reducedW;
    if (needReducedW <= remainingW + totalReleasableW) {
      const { selected, releasedW } = selectCandidatesUntilEnough(
        candidates,
        remainingW,
        needReducedW,
      );
      const afterW = beforeW - releasedW + needReducedW;

      applySelectedCandidates(
        state,
        selected,
        targetDevice,
        false,
        beforeW,
        afterW,
        ctx,
      );

      targetDevice.state = 'REDUCED';
      const actualAfterW = getCurrentUsageW(state);
      const message = `容量不足以全功率啟動，${targetDevice.name}已以降載模式開啟（${targetDevice.reducedW}W）。用電 ${beforeW}W → ${actualAfterW}W`;
      // DEC-9：自身以降載啟動 → WARNING log + 可關閉黃色通知
      appendLogWithNotification(
        state,
        {
          level: 'WARNING',
          message,
          deviceId: targetDevice.id,
          usageBeforeW: beforeW,
          usageAfterW: actualAfterW,
          kind: NOTIFICATION_KINDS.DECISION_WARNING,
          dismissible: true,
        },
        ctx,
      );
      return {
        outcome: 'REDUCED',
        message,
      };
    }
  }

  // R3 步驟 4：僅限非恢復全功率請求且為可延後裝置，進入/維持 DELAYED（不影響其他裝置）
  if (!isRestoreFull && targetDevice.type === 'deferrable') {
    targetDevice.state = 'DELAYED';
    if (wasDelayed) {
      // DEC-3：原本已是 DELAYED，重試仍放不下 → 維持 DELAYED 並記 INFO
      const message = `容量仍不足，${targetDevice.name}維持延後狀態（需求 ${targetDevice.ratedW}W，剩餘 ${remainingW}W）`;
      appendLog(
        state,
        {
          level: 'INFO',
          message,
          deviceId: targetDevice.id,
          usageBeforeW: beforeW,
          usageAfterW: beforeW,
        },
        ctx,
      );
      return {
        outcome: 'DELAYED',
        message,
      };
    }

    // DEC-9：原本為 OFF，自身被延後 → WARNING log + 可關閉黃色通知
    const message = `容量不足，${targetDevice.name}已延後啟動（需求 ${targetDevice.ratedW}W，剩餘 ${remainingW}W）`;
    appendLogWithNotification(
      state,
      {
        level: 'WARNING',
        message,
        deviceId: targetDevice.id,
        usageBeforeW: beforeW,
        usageAfterW: beforeW,
        kind: NOTIFICATION_KINDS.DECISION_WARNING,
        dismissible: true,
      },
      ctx,
    );
    return {
      outcome: 'DELAYED',
      message,
    };
  }

  // R3 步驟 5：均不成立
  if (isRestoreFull) {
    // 恢復全功率請求被拒 → 維持 REDUCED，只記 INFO，不產生通知（T3）
    const message = `容量不足，${targetDevice.name}無法恢復全功率，維持降載模式（${targetDevice.reducedW}W）`;
    appendLog(
      state,
      {
        level: 'INFO',
        message,
        deviceId: targetDevice.id,
        usageBeforeW: beforeW,
        usageAfterW: beforeW,
      },
      ctx,
    );
    return {
      outcome: 'UNCHANGED',
      message,
    };
  }

  // 一般 / 必要（DEC-16）/ 連降載都放不下的可降載裝置 → 拒絕，發 CRITICAL log + 通知（DEC-8）
  const message = `容量不足，拒絕開啟${targetDevice.name}（需求 ${targetDevice.ratedW}W，目前用電 ${beforeW}W / ${capacityW}W）`;
  appendLogWithNotification(
    state,
    {
      level: 'CRITICAL',
      message,
      deviceId: targetDevice.id,
      usageBeforeW: beforeW,
      usageAfterW: beforeW,
      kind: NOTIFICATION_KINDS.DECISION_REJECTED,
      dismissible: true,
    },
    ctx,
  );
  return {
    outcome: 'REJECTED',
    message,
  };
}

/**
 * R4: 容量釋放後恢復 DELAYED / REDUCED 裝置（恢復後用電 <= 容量 * 80%）
 */
export function runR4Restore(state, ctx = {}) {
  const capacityW = state.house.capacityW;
  const restoreCapPct = state.house.restoreCapPct ?? RESTORE_CAP_PCT;

  const waiting = state.devices
    .filter((d) => d.state === 'DELAYED' || d.state === 'REDUCED')
    .sort((a, b) => (a.priority - b.priority) || (a.id - b.id));

  const restored = [];

  for (const device of waiting) {
    const beforeW = getCurrentUsageW(state);
    const needW = device.state === 'DELAYED'
      ? device.ratedW
      : device.ratedW - device.reducedW;

    if (isWithinRestoreCap(beforeW + needW, capacityW, restoreCapPct)) {
      const prevState = device.state;
      device.state = 'ON';
      const afterW = getCurrentUsageW(state);
      const actionText = prevState === 'DELAYED' ? '自延後狀態恢復開啟' : '自降載模式恢復全功率';
      appendLog(
        state,
        {
          level: 'INFO',
          message: `${device.name}已${actionText}（${device.ratedW}W）。用電 ${beforeW}W → ${afterW}W`,
          deviceId: device.id,
          usageBeforeW: beforeW,
          usageAfterW: afterW,
        },
        ctx,
      );
      restored.push(device.id);
    }
  }

  return restored;
}

/**
 * R5: 超載校正（僅在容量調低且目前用電 > 容量時觸發）
 * 第一階段：依 R3 順序延後或降載所有非必要裝置（受高溫保護之溫控可降載裝置除外）
 * 第二階段：若仍超載，依優先等級由低到高（同級依目前功率由大到小、再依 id）強制關閉非必要裝置
 */
export function runR5OverloadCorrection(state, ctx = {}) {
  const capacityW = state.house.capacityW;

  // 第一階段
  const stage1Candidates = getCandidatesForR5Stage1(state);
  for (const cand of stage1Candidates) {
    const beforeW = getCurrentUsageW(state);
    if (beforeW <= capacityW) break;

    if (cand.action === 'DELAY') {
      cand.device.state = 'DELAYED';
      const afterW = getCurrentUsageW(state);
      appendLogWithNotification(
        state,
        {
          level: 'WARNING',
          message: `超載校正：容量降至 ${capacityW}W，${cand.device.name}已延後（優先等級 ${cand.device.priority}）。用電 ${beforeW}W → ${afterW}W`,
          deviceId: cand.device.id,
          usageBeforeW: beforeW,
          usageAfterW: afterW,
          kind: NOTIFICATION_KINDS.DECISION_WARNING,
          dismissible: true,
        },
        ctx,
      );
    } else {
      cand.device.state = 'REDUCED';
      const afterW = getCurrentUsageW(state);
      appendLogWithNotification(
        state,
        {
          level: 'WARNING',
          message: `超載校正：容量降至 ${capacityW}W，${cand.device.name}已降載至 ${cand.device.reducedW}W（優先等級 ${cand.device.priority}）。用電 ${beforeW}W → ${afterW}W`,
          deviceId: cand.device.id,
          usageBeforeW: beforeW,
          usageAfterW: afterW,
          kind: NOTIFICATION_KINDS.DECISION_WARNING,
          dismissible: true,
        },
        ctx,
      );
    }
  }

  // 第二階段：若仍超載，強制關閉非必要裝置
  if (getCurrentUsageW(state) > capacityW) {
    const stage2Targets = state.devices
      .filter((d) => d.type !== 'essential' && (d.state === 'ON' || d.state === 'REDUCED'))
      .map((device) => ({ device, powerW: getDevicePowerW(device) }))
      .sort((a, b) => {
        if (b.device.priority !== a.device.priority) {
          return b.device.priority - a.device.priority;
        }
        if (b.powerW !== a.powerW) {
          return b.powerW - a.powerW;
        }
        return a.device.id - b.device.id;
      });

    for (const target of stage2Targets) {
      const beforeW = getCurrentUsageW(state);
      if (beforeW <= capacityW) break;

      target.device.state = 'OFF';
      const afterW = getCurrentUsageW(state);
      appendLogWithNotification(
        state,
        {
          level: 'CRITICAL',
          message: `超載強制關閉：容量降至 ${capacityW}W 仍超載，已強制關閉${target.device.name}（原功率 ${target.powerW}W，優先等級 ${target.device.priority}）。用電 ${beforeW}W → ${afterW}W`,
          deviceId: target.device.id,
          usageBeforeW: beforeW,
          usageAfterW: afterW,
          kind: NOTIFICATION_KINDS.FORCE_OFF,
          dismissible: true,
        },
        ctx,
      );
    }
  }
}
