import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';

const SmartHomeContext = createContext(null);

const POLL_INTERVAL_MS = 1000;

export function SmartHomeProvider({ children }) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [mutationVersion, setMutationVersion] = useState(0);

  const mountedRef = useRef(true);
  const mutationEpochRef = useRef(0);
  const inFlightMutationsRef = useRef(0);
  const pollSeqRef = useRef(0);
  const pollAbortRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const feedbackIdRef = useRef(0);

  const clearFeedback = useCallback(() => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedback(null);
  }, []);

  const showFeedback = useCallback((nextFeedback, { autoHideMs = 0 } = {}) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    const id = ++feedbackIdRef.current;
    setFeedback({ id, ...nextFeedback });
    if (autoHideMs > 0) {
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback((prev) => (prev && prev.id === id ? null : prev));
        feedbackTimerRef.current = null;
      }, autoHideMs);
    }
  }, []);

  const fetchState = useCallback(async ({ isInitial = false } = {}) => {
    if (inFlightMutationsRef.current > 0) {
      return;
    }

    if (pollAbortRef.current) {
      pollAbortRef.current.abort();
    }

    const controller = new AbortController();
    pollAbortRef.current = controller;
    const startEpoch = mutationEpochRef.current;
    const myPollSeq = ++pollSeqRef.current;

    try {
      const data = await api.getState(controller.signal);
      if (
        !mountedRef.current ||
        inFlightMutationsRef.current > 0 ||
        mutationEpochRef.current !== startEpoch ||
        pollSeqRef.current !== myPollSeq
      ) {
        return;
      }
      setState(data);
      setConnectionError(null);
      if (isInitial) {
        setLoading(false);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || !mountedRef.current) {
        return;
      }
      if (
        inFlightMutationsRef.current > 0 ||
        mutationEpochRef.current !== startEpoch ||
        pollSeqRef.current !== myPollSeq
      ) {
        return;
      }
      setConnectionError(err.message || '無法取得系統狀態');
      if (isInitial) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    fetchState({ isInitial: true });

    const intervalId = setInterval(() => {
      fetchState();
    }, POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      clearInterval(intervalId);
      if (pollAbortRef.current) {
        pollAbortRef.current.abort();
        pollAbortRef.current = null;
      }
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, [fetchState]);

  const runAction = useCallback(
    async (actionFn, { fallbackSuccess = '操作已完成', silentSuccess = false } = {}) => {
      if (pollAbortRef.current) {
        pollAbortRef.current.abort();
        pollAbortRef.current = null;
      }

      inFlightMutationsRef.current += 1;
      mutationEpochRef.current += 1;
      setBusy(true);

      try {
        const res = await actionFn();
        mutationEpochRef.current += 1;

        if (!mountedRef.current) {
          return { ok: true, result: res };
        }

        if (res && res.state) {
          setState(res.state);
          setConnectionError(null);
          setLoading(false);
        }
        setMutationVersion((v) => v + 1);

        const msg = res?.message || fallbackSuccess;
        if (res?.outcome === 'REJECTED') {
          showFeedback({
            kind: 'error',
            title: '容量不足，請求已拒絕',
            message: msg,
            outcome: res.outcome,
          });
        } else if (res?.outcome === 'DELAYED' || res?.outcome === 'REDUCED') {
          showFeedback({
            kind: 'warning',
            title: res.outcome === 'DELAYED' ? '裝置已進入延後狀態' : '裝置以降載模式運轉',
            message: msg,
            outcome: res.outcome,
          });
        } else if (!silentSuccess) {
          showFeedback(
            {
              kind: 'success',
              title: '執行成功',
              message: msg,
              outcome: res?.outcome || null,
            },
            { autoHideMs: 6000 }
          );
        }

        return { ok: true, result: res };
      } catch (err) {
        mutationEpochRef.current += 1;
        if (mountedRef.current) {
          const statusText = err?.status ? `（HTTP ${err.status}）` : '';
          showFeedback({
            kind: 'error',
            title: `操作失敗${statusText}`,
            message: err?.message || '發生未知錯誤',
            code: err?.code || null,
          });
        }
        return { ok: false, error: err };
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        if (mountedRef.current && inFlightMutationsRef.current === 0) {
          setBusy(false);
        }
      }
    },
    [showFeedback]
  );

  const value = useMemo(
    () => ({
      state,
      loading,
      connectionError,
      busy,
      feedback,
      mutationVersion,
      clearFeedback,
      showFeedback,
      runAction,
      refreshState: () => fetchState(),
    }),
    [
      state,
      loading,
      connectionError,
      busy,
      feedback,
      mutationVersion,
      clearFeedback,
      showFeedback,
      runAction,
      fetchState,
    ]
  );

  return <SmartHomeContext.Provider value={value}>{children}</SmartHomeContext.Provider>;
}

export function useSmartHome() {
  const ctx = useContext(SmartHomeContext);
  if (!ctx) {
    throw new Error('useSmartHome 必須在 SmartHomeProvider 內部使用');
  }
  return ctx;
}
