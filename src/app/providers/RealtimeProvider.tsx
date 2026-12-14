import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AppAlert } from '../../shared/components/feedback/appAlertStore';
import { AppState } from 'react-native';
import { baseApi } from '../../core/api/baseApi';
import { axiosClient } from '../../core/api/axiosClient';
import { API_ENDPOINTS } from '../../core/api/endpoints';
import { createRealtime, type RealtimeEvent, type RefreshSignal, type RoomType } from '../../core/api/realtime';
import { ENV } from '../../core/config/env';
import { useAppDispatch, useAppSelector } from '../store/hooks';

const RealtimeContext = createContext<ReturnType<typeof createRealtime> | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const token = useAppSelector(state => state.auth.status === 'authenticated' && state.auth.tokens?.accessToken);
  const client = useMemo(() => token && ENV.apiUrl ? createRealtime(ENV.apiUrl, token) : null, [token]);

  useEffect(() => {
    if (!client) return;
    const { socket } = client;
    const refreshBadge = () => dispatch(baseApi.util.invalidateTags(['Notification']));
    const refreshShipment = ({ orderId }: RefreshSignal) => {
      if (orderId) dispatch(baseApi.util.invalidateTags([{ type: 'Shipment', id: orderId }]));
    };
    const onConnect = () => dispatch(baseApi.util.invalidateTags(['Notification', 'Shipment']));
    socket.on('order:updated', refreshShipment);
    socket.on('notification:new', refreshBadge);
    const showAutoFault = (event: RefreshSignal) => {
      if (event.status === 'FAULT') {
        AppAlert.alert(`Auto đã dừng (ID tầng ${event.floorId})`, event.reason || 'Kiểm tra nhật ký tự động của tầng.');
      }
    };
    socket.on('iot:auto.updated', showAutoFault);
    socket.on('connect', onConnect);
    let retry: ReturnType<typeof setTimeout> | undefined;
    function onConnectError(error: Error) {
      if (socket.active) return; // Transport failures use Socket.IO backoff.
      if (['Invalid or expired token', 'Invalid or inactive user'].includes(error.message)) {
        // The existing REST interceptor handles a confirmed expired session.
        void axiosClient.get(API_ENDPOINTS.AUTH.ME).catch(() => {});
      }
      retry = setTimeout(() => socket.connect(), 15000);
    }
    socket.on('connect_error', onConnectError);
    const subscription = AppState.addEventListener('change', state => {
      clearTimeout(retry);
      if (state === 'active') socket.connect();
      else socket.disconnect();
    });
    if (!AppState.currentState || AppState.currentState === 'active') socket.connect();
    return () => {
      subscription.remove();
      clearTimeout(retry);
      socket.off('connect', onConnect);
      socket.off('order:updated', refreshShipment);
      socket.off('iot:auto.updated', showAutoFault);
      socket.off('notification:new', refreshBadge);
      socket.off('connect_error', onConnectError);
      socket.disconnect();
    };
  }, [dispatch, client]);

  return <RealtimeContext.Provider value={client}>{children}</RealtimeContext.Provider>;
}

interface RefreshOptions {
  enabled?: boolean;
  roomType?: RoomType;
  ids?: readonly (number | null | undefined)[];
  accepts?: (signal: RefreshSignal) => boolean;
}

/** Subscribe only while focused. Batch bursts and replay a refresh after joining or reconnecting. */
export function useRealtimeRefresh(event: RealtimeEvent, refresh: () => unknown, options: RefreshOptions = {}) {
  const client = useContext(RealtimeContext);
  const { enabled = true, roomType, accepts } = options;
  const idsKey = [...new Set(options.ids?.filter((id): id is number => !!id && Number.isSafeInteger(id) && id > 0))]
    .sort((a, b) => a - b).join(',');
  const latest = useRef({ refresh, accepts });
  useEffect(() => { latest.current = { refresh, accepts }; }, [refresh, accepts]);

  useFocusEffect(useCallback(() => {
    if (!enabled || !client || (roomType && !idsKey)) return;
    const ids = new Set(idsKey ? idsKey.split(',').map(Number) : []);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    let running = false;
    let pending = false;
    function schedule() {
      pending = true;
      if (disposed || running || timer) return;
      timer = setTimeout(async () => {
        timer = undefined;
        pending = false;
        running = true;
        try { await latest.current.refresh(); }
        catch { /* The REST consumer retains its normal error and retry UI. */ }
        finally {
          running = false;
          if (pending) schedule();
        }
      }, 300);
    }
    function onEvent(signal: RefreshSignal) {
      if (roomType === 'consultation' && (!signal.consultationId || !ids.has(signal.consultationId))) return;
      if (roomType === 'session' && (!signal.sessionId || !ids.has(signal.sessionId))) return;
      if (!latest.current.accepts || latest.current.accepts(signal)) schedule();
    }
    client.socket.on(event, onEvent);
    if (!roomType) client.socket.on('connect', schedule);
    const releases = roomType ? [...ids].map(id => client.watchRoom(roomType, id, schedule)) : [];
    return () => {
      disposed = true;
      clearTimeout(timer);
      client.socket.off(event, onEvent);
      client.socket.off('connect', schedule);
      releases.forEach(release => release());
    };
  }, [client, enabled, event, idsKey, roomType]));
}
