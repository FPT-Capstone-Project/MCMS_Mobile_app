import { io } from 'socket.io-client';

export type RealtimeEvent = 'consultation:updated' | 'consultation:queue.updated' | 'notification:new' | 'payment:status.updated' | 'cultivation:session.updated'
  | 'complaint:updated' | 'order:updated' | 'consultation:created' | 'iot:auto.updated'
  | 'iot:sensor.updated' | 'iot:master.status.updated' | 'iot:ssr.state.updated';
export interface RefreshSignal {
  floorId?: number;
  status?: string;
  reason?: string | null;
  consultationId?: number;
  sessionId?: number;
  orderId?: number;
  masterId?: string;
  changeType?: string;
}
export type RoomType = 'session' | 'room' | 'consultation';
type Room = { type: RoomType; id: number };

export function createRealtime(apiUrl: string, token: string) {
  const socket = io(new URL(apiUrl).origin, { autoConnect: false, forceNew: true, auth: { token }, transports: ['websocket'] });
  const rooms = new Map<string, { room: Room; listeners: Set<() => void> }>();

  function join(key: string, entry: NonNullable<ReturnType<typeof rooms.get>>) {
    socket.emit('room:join', entry.room, (ack: { ok: boolean }) => {
      if (!socket.connected || !ack?.ok) return;
      if (!rooms.has(key)) socket.emit('room:leave', entry.room);
      else if (rooms.get(key) === entry) entry.listeners.forEach(refresh => refresh());
    });
  }

  socket.on('connect', () => rooms.forEach((entry, key) => join(key, entry)));
  return {
    socket,
    watchRoom(type: RoomType, id: number, refresh: () => void) {
      const key = type + ':' + id;
      let entry = rooms.get(key);
      if (entry) entry.listeners.add(refresh);
      else {
        entry = { room: { type, id }, listeners: new Set([refresh]) };
        rooms.set(key, entry);
        if (socket.connected) join(key, entry);
      }
      return () => {
        entry.listeners.delete(refresh);
        if (entry.listeners.size > 0) return;
        rooms.delete(key);
        if (socket.connected) socket.emit('room:leave', entry.room);
      };
    },
  };
}
