import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Menu, Mic, MicOff, LogOut, Radio, Bell, CheckCheck, Trash2, Globe2 } from 'lucide-react';
import type { AppUser } from '@/lib/types';
import { speechSupported } from '@/lib/useVoice';
import { timeAgo } from '@/lib/activity';
import { LANGUAGE_OPTIONS } from '@/lib/i18n';
import { useLanguage } from '@/lib/languageStore';
import type { NotificationApi, NotificationTone } from '@/lib/notifications';

export interface NavItem<T extends string = string> {
  id: T;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

const toneDot: Record<NotificationTone, string> = {
  info: 'bg-cyan-400',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  danger: 'bg-rose-500',
};

const roleBadgeGradient: Record<AppUser['role'], string> = {
  admin: 'from-rose-500 to-indigo-600',
  user: 'from-emerald-500 to-cyan-600',
  parent: 'from-violet-500 to-amber-500',
  child: 'from-cyan-500 to-sky-600',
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
  const { language, setLanguage, copy } = useLanguage();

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
    <nav className="flex flex-col gap-1.5 p-3">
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
            className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200 ${
              active
                ? 'bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-white border border-cyan-400/40 shadow-sm shadow-cyan-950/30'
                : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon size={18} className={active ? 'text-cyan-400 shrink-0' : 'shrink-0'} />
              <span className="truncate">{item.label}</span>
            </span>
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[11px] font-semibold">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen">
      {/* Top command bar */}
      <header className="fixed top-0 inset-x-0 z-40 h-16 bg-slate-950/80 backdrop-blur-xl border-b border-white/10 flex items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            className="lg:hidden p-2 text-slate-300 hover:text-white"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            <Menu size={22} />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white shadow-md shadow-cyan-950/50">
              <Radio size={17} />
            </div>
            <span className="font-display font-extrabold text-lg tracking-tight text-white">
              VOX<span className="text-cyan-400">ACT</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Language switcher */}
          <div className="hidden md:flex items-center gap-1 rounded-full bg-slate-900/90 border border-white/10 p-0.5">
            <Globe2 size={13} className="text-cyan-400 ml-2 mr-0.5" />
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLanguage(opt.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                  language === opt.id
                    ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="hidden sm:flex items-center gap-2 text-xs px-2.5 py-1 rounded-full bg-slate-900/80 border border-white/10"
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
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                <Mic size={13} className="text-rose-400" />
                <span className="text-rose-300 font-medium">{copy.voiceListening}</span>
              </>
            ) : voiceAvailable ? (
              <>
                <Mic size={13} className="text-emerald-400" />
                <span className="text-emerald-400">{copy.voiceReady}</span>
              </>
            ) : (
              <>
                <MicOff size={13} className="text-slate-500" />
                <span className="text-slate-500">{copy.voiceUnavailable}</span>
              </>
            )}
          </div>

          {notifications && (
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={18} />
                {notifications.unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.unreadCount > 9 ? '9+' : notifications.unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/70 overflow-hidden z-50 animate-fade-up">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                    <span className="font-display text-sm font-semibold text-white">
                      Notifications
                      {notifications.unreadCount > 0 && (
                        <span className="ml-2 text-xs font-normal text-cyan-400">
                          {notifications.unreadCount} unread
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      {notifications.unreadCount > 0 && (
                        <button
                          onClick={notifications.markAllRead}
                          className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                        >
                          <CheckCheck size={13} /> Read all
                        </button>
                      )}
                      {notifications.items.length > 0 && (
                        <button
                          onClick={notifications.clearAll}
                          className="text-xs text-slate-500 hover:text-slate-300 p-1"
                          aria-label="Clear notifications"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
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
                          className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-white/5 transition-colors ${
                            n.read ? 'opacity-60' : 'bg-cyan-500/5'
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
                          {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-2 shrink-0" />}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 bg-slate-900/90 border border-white/10 rounded-full pl-1 pr-3 py-1">
            <div className={`w-7 h-7 rounded-full bg-gradient-to-br ${roleBadgeGradient[user.role]} flex items-center justify-center text-xs font-bold text-white`}>
              {user.name.charAt(0)}
            </div>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-white">{user.name}</p>
              <p className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold">{user.role}</p>
            </div>
          </div>

          <button
            onClick={onSignOut}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Glass Sidebar */}
      <aside
        className={`fixed z-30 top-16 bottom-0 left-0 w-64 bg-slate-950/75 backdrop-blur-xl border-r border-white/10 transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-3 md:hidden border-b border-white/10 flex gap-1">
          {LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLanguage(opt.id)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-medium ${
                language === opt.id ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40' : 'text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {nav}
      </aside>
      {sidebarOpen && (
        <div className="fixed inset-0 z-20 bg-black/60 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Content */}
      <main className="pt-16 lg:pl-64">
        <div className="p-4 lg:p-8 max-w-6xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
