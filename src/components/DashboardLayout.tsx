import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Menu, Mic, MicOff, LogOut, Radio, Bell, CheckCheck, Trash2 } from 'lucide-react';
import type { AppUser } from '@/lib/types';
import { speechSupported } from '@/lib/useVoice';
import { timeAgo } from '@/lib/activity';
import type { NotificationApi, NotificationTone } from '@/lib/notifications';

export interface NavItem<T extends string = string> {
  id: T;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

const toneDot: Record<NotificationTone, string> = {
  info: 'bg-sky-400',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  danger: 'bg-red-500',
};

export function DashboardLayout<T extends string = string>({
  user,
  navItems,
  activeId,
  onNavigate,
  onSignOut,
  notifications,
  voiceListening = false,
  children,
}: {
  user: AppUser;
  navItems: NavItem<T>[];
  activeId: T;
  onNavigate: (id: T) => void;
  onSignOut: () => void;
  notifications?: NotificationApi;
  voiceListening?: boolean;
  children: ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const voiceAvailable = speechSupported();

  useEffect(() => {
    if (!notifOpen) return;
    function handleOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const nav = (
    <nav className="flex flex-col gap-1 p-3">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            onClick={() => {
              onNavigate(item.id);
              setSidebarOpen(false);
            }}
            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
              active
                ? 'bg-sky-600/20 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-100 hover:bg-navy-800 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon size={18} className={active ? 'text-sky-400 shrink-0' : 'shrink-0'} />
              <span className="truncate">{item.label}</span>
            </span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 text-[11px] font-semibold">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-navy-950">
      {/* Top bar */}
      <header className="fixed top-0 inset-x-0 z-40 h-16 bg-navy-900/90 backdrop-blur border-b border-navy-700/60 flex items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            className="lg:hidden p-2 text-slate-300 hover:text-white"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            <Menu size={22} />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-sky-600/20 border border-sky-500/40">
              <Radio size={18} className="text-sky-400" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-white">VOXACT</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="hidden sm:flex items-center gap-2 text-xs"
            title={
              voiceListening
                ? 'Microphone is actively listening'
                : voiceAvailable
                  ? 'Voice recognition available'
                  : 'Voice recognition not supported in this browser'
            }
          >
            {voiceListening ? (
              <>
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                <Mic size={14} className="text-red-400" />
                <span className="text-red-300 font-medium">Listening</span>
              </>
            ) : voiceAvailable ? (
              <>
                <Mic size={14} className="text-emerald-400" />
                <span className="text-emerald-400">Voice ready</span>
              </>
            ) : (
              <>
                <MicOff size={14} className="text-slate-500" />
                <span className="text-slate-500">Voice unavailable</span>
              </>
            )}
          </div>

          {notifications && (
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={18} />
                {notifications.unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.unreadCount > 9 ? '9+' : notifications.unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-navy-900 border border-navy-700 shadow-2xl shadow-black/60 overflow-hidden z-50 animate-fade-up">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-navy-700/70">
                    <span className="font-display text-sm font-semibold text-white">
                      Notifications
                      {notifications.unreadCount > 0 && (
                        <span className="ml-2 text-xs font-normal text-sky-400">
                          {notifications.unreadCount} unread
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      {notifications.unreadCount > 0 && (
                        <button
                          onClick={notifications.markAllRead}
                          className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1"
                          title="Mark all as read"
                        >
                          <CheckCheck size={13} /> Read all
                        </button>
                      )}
                      {notifications.items.length > 0 && (
                        <button
                          onClick={notifications.clearAll}
                          className="text-xs text-slate-500 hover:text-slate-300 p-1"
                          title="Clear notifications"
                          aria-label="Clear notifications"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-navy-800">
                    {notifications.items.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8 px-4">
                        No notifications yet. Live updates will appear here.
                      </p>
                    ) : (
                      notifications.items.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            notifications.markRead(n.id);
                            if (n.targetTab && navItems.some((item) => item.id === n.targetTab)) {
                              onNavigate(n.targetTab as T);
                            }
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-navy-800/70 transition-colors ${
                            n.read ? 'opacity-65' : 'bg-navy-800/30'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${toneDot[n.tone]}`} />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white leading-snug">{n.title}</p>
                            {n.detail && (
                              <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{n.detail}</p>
                            )}
                            <p className="text-[11px] text-slate-600 mt-1">{timeAgo(n.createdAt)}</p>
                          </div>
                          {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-2 shrink-0" />}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 bg-navy-800 border border-navy-600 rounded-full pl-1 pr-3 py-1">
            <div className="w-7 h-7 rounded-full bg-sky-600 flex items-center justify-center text-xs font-bold text-white">
              {user.name.charAt(0)}
            </div>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-white">{user.name}</p>
              <p className="text-[10px] uppercase tracking-wide text-sky-400">{user.role}</p>
            </div>
          </div>
          <button
            onClick={onSignOut}
            className="p-2 text-slate-400 hover:text-white transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`fixed z-30 top-16 bottom-0 left-0 w-60 bg-navy-900 border-r border-navy-700/60 transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {nav}
      </aside>
      {sidebarOpen && (
        <div className="fixed inset-0 z-20 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Content */}
      <main className="pt-16 lg:pl-60">
        <div className="p-4 lg:p-8 max-w-6xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
