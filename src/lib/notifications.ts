import { useCallback, useMemo, useState } from 'react';

export type NotificationTone = 'info' | 'success' | 'warning' | 'danger';

export interface AppNotification {
  id: string;
  title: string;
  detail?: string;
  tone: NotificationTone;
  targetTab?: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationApi {
  items: AppNotification[];
  unreadCount: number;
  notify: (item: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & { id?: string; createdAt?: string }) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clearAll: () => void;
}

let nextNotifSeq = 0;

export function useNotifications(): NotificationApi {
  const [items, setItems] = useState<AppNotification[]>([]);

  const notify = useCallback(
    (item: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & { id?: string; createdAt?: string }) => {
      const id = item.id ?? `notif-${Date.now()}-${++nextNotifSeq}`;
      const createdAt = item.createdAt ?? new Date().toISOString();
      setItems((prev) => {
        if (prev.some((existing) => existing.id === id)) return prev;
        return [{ ...item, id, createdAt, read: false }, ...prev].slice(0, 30);
      });
    },
    [],
  );

  const markRead = useCallback((id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllRead = useCallback(() => {
    setItems((prev) => prev.map((n) => (n.read ? n : { ...n, read: true })));
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);

  return useMemo(
    () => ({ items, unreadCount, notify, markRead, markAllRead, clearAll }),
    [items, unreadCount, notify, markRead, markAllRead, clearAll],
  );
}
