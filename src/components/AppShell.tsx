import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellRing,
  CalendarDays,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  Home,
  LogOut,
  Moon,
  Plus,
  StickyNote,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatIndonesianDateTime } from '../lib/formatters.ts';
import { NotificationItem } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

export type NavTab =
  | 'dashboard'
  | 'assignments'
  | 'submissions'
  | 'tasks'
  | 'calendar'
  | 'analytics'
  | 'notes'
  | 'school_manage'
  | 'profile';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickCreateAssignment?: () => void;
  onNavigateLink?: (linkPath: string) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  onQuickCreateAssignment,
  onNavigateLink,
  children,
}) => {
  const { user, darkMode, toggleDarkModeLocal, updateProfile, logout } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toastQueue, setToastQueue] = useState<NotificationItem[]>([]);
  const [browserPerm, setBrowserPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const seenIdsRef = useRef<Set<number>>(new Set());
  const initialLoadRef = useRef<boolean>(true);

  const isTeacher = user?.role === 'teacher' || user?.role === 'admin';

  const navItems: {
    id: NavTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = isTeacher
    ? [
        { id: 'dashboard', label: 'Beranda', mobileLabel: 'Beranda', icon: Home },
        { id: 'assignments', label: 'Kelola Tugas', mobileLabel: 'Tugas', icon: ClipboardList },
        { id: 'submissions', label: 'Pengumpulan', mobileLabel: 'Masuk', icon: ClipboardCheck },
        { id: 'calendar', label: 'Kalender', mobileLabel: 'Kalender', icon: CalendarDays },
        { id: 'analytics', label: 'Rekapitulasi', mobileLabel: 'Rekap', icon: BarChart3 },
        { id: 'school_manage', label: 'Kelola Data', mobileLabel: 'Kelola', icon: Users },
        { id: 'profile', label: 'Profil', mobileLabel: 'Profil', icon: UserIcon },
      ]
    : [
        { id: 'dashboard', label: 'Beranda', mobileLabel: 'Beranda', icon: Home },
        { id: 'tasks', label: 'Tugas', mobileLabel: 'Tugas', icon: ClipboardList },
        { id: 'calendar', label: 'Kalender', mobileLabel: 'Kalender', icon: CalendarDays },
        { id: 'analytics', label: 'Statistik', mobileLabel: 'Statistik', icon: BarChart3 },
        { id: 'notes', label: 'Catatan', mobileLabel: 'Catatan', icon: StickyNote },
        { id: 'profile', label: 'Profil', mobileLabel: 'Profil', icon: UserIcon },
      ];

  const triggerPopupForItems = (items: NotificationItem[]) => {
    if (items.length === 0) return;

    setToastQueue((prev) => [...items.slice(0, 2), ...prev].slice(0, 3));
    items.slice(0, 2).forEach((item) => {
      setTimeout(() => {
        setToastQueue((prev) => prev.filter((x) => x.id !== item.id));
      }, 6500);
    });

    if (
      user?.notifyBrowser &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      items.slice(0, 2).forEach((item) => {
        const nativeNotif = new Notification(item.title, {
          body: item.message,
        });
        nativeNotif.onclick = () => {
          window.focus();
          if (item.linkPath && onNavigateLink) {
            onNavigateLink(item.linkPath);
          }
        };
      });
    }
  };

  const loadNotifications = async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);

      if (initialLoadRef.current) {
        initialLoadRef.current = false;
        const latestUnread = res.notifications.filter((n) => !n.isRead).slice(0, 1);
        res.notifications.forEach((n) => seenIdsRef.current.add(n.id));
        if (latestUnread.length > 0) {
          triggerPopupForItems(latestUnread);
        }
        return;
      }

      const newlyArrived = res.notifications.filter(
        (n) => !n.isRead && !seenIdsRef.current.has(n.id)
      );
      res.notifications.forEach((n) => seenIdsRef.current.add(n.id));

      if (newlyArrived.length > 0) {
        triggerPopupForItems(newlyArrived);
      }
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    initialLoadRef.current = true;
    seenIdsRef.current.clear();
    loadNotifications();
    const timer = setInterval(loadNotifications, 15000);
    return () => clearInterval(timer);
  }, [user?.id]);

  const requestPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPerm('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserPerm(perm);
    await updateProfile({ notifyBrowser: perm === 'granted' });
    if (perm === 'granted') {
      await sendTestNotification();
    }
  };

  const sendTestNotification = async () => {
    const res = await apiRequest<{ notification: NotificationItem }>('/api/notifications/test', {
      method: 'POST',
    });
    seenIdsRef.current.add(res.notification.id);
    setNotifications((prev) => [res.notification, ...prev]);
    triggerPopupForItems([res.notification]);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (n: NotificationItem) => {
    if (!n.isRead) {
      await apiRequest(`/api/notifications/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    }
    setNotifOpen(false);
    setToastQueue((prev) => prev.filter((x) => x.id !== n.id));
    if (n.linkPath && onNavigateLink) {
      onNavigateLink(n.linkPath);
    }
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
    setNotifications((prev) => prev.map((x) => ({ ...x, isRead: true })));
  };

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Beranda';

  return (
    <div className="min-h-screen bg-[#F5FAFF] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Live Floating Toast Notifications (Like Native App Push Popups) */}
      {toastQueue.length > 0 && (
        <div className="fixed top-20 right-4 z-50 w-80 sm:w-96 space-y-2.5 pointer-events-none">
          {toastQueue.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-2xl shadow-lg p-4 flex items-start gap-3 transition-transform"
            >
              <div className="h-9 w-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                <BellRing className="h-4 w-4" />
              </div>
              <button
                type="button"
                onClick={() => markRead(toast)}
                className="flex-1 text-left min-w-0 cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {toast.title}
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                  {toast.message}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setToastQueue((prev) => prev.filter((x) => x.id !== toast.id))}
                aria-label="Tutup notifikasi"
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-sky-100 dark:border-slate-800 z-30">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-sky-100 dark:border-slate-800">
          <div className="h-9 w-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
            <AppLogo className="h-5 w-5" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Tugas Akademikku
          </span>
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between overflow-y-auto">
          <div>
            {isTeacher && onQuickCreateAssignment && (
              <button
                type="button"
                onClick={onQuickCreateAssignment}
                className="w-full mb-5 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Tugas</span>
              </button>
            )}

            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-600 dark:text-sky-300' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Account Summary Footer */}
          <div className="pt-4 border-t border-sky-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-3 px-2 py-1.5">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover border border-sky-100 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="h-9 w-9 rounded-full bg-sky-100 dark:bg-slate-800 text-sky-700 dark:text-sky-300 font-semibold text-xs flex items-center justify-center shrink-0">
                  {user?.fullName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user?.fullName}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {isTeacher
                    ? 'Akun Guru'
                    : `Siswa · ${user?.classes?.[0]?.name || 'Umum'}`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-sky-100 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden h-8 w-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
              <AppLogo className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {activeNavLabel}
              </h2>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {user?.school?.name || 'SMA Nusantara Cendekia'} · {isTeacher ? 'Portal Guru' : 'Portal Siswa'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {browserPerm === 'default' && (
              <button
                type="button"
                onClick={requestPermission}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-200 text-xs font-semibold hover:bg-sky-100 cursor-pointer whitespace-nowrap"
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>Aktifkan Notifikasi</span>
              </button>
            )}

            {isTeacher && onQuickCreateAssignment && (
              <button
                type="button"
                onClick={onQuickCreateAssignment}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Tugas</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleDarkModeLocal}
              aria-label="Ubah tema terang atau gelap"
              className="h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Buka pemberitahuan"
                className="relative h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-sky-600 text-white text-[11px] font-mono-num font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotifOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 shadow-lg z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        Pemberitahuan ({unreadCount} baru)
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={sendTestNotification}
                          className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          Tes Popup
                        </button>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllRead}
                            className="text-xs text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            <span>Baca semua</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {browserPerm !== 'granted' && (
                      <div className="px-4 py-2.5 bg-sky-50/70 dark:bg-sky-950/30 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          Aktifkan notifikasi perangkat agar muncul di layar.
                        </span>
                        <button
                          type="button"
                          onClick={requestPermission}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          Izinkan
                        </button>
                      </div>
                    )}

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          Belum ada pemberitahuan terbaru.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => markRead(n)}
                            className={`w-full text-left px-4 py-3 hover:bg-sky-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                              !n.isRead ? 'bg-sky-50/40 dark:bg-sky-950/20' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                {n.title}
                              </span>
                              {!n.isRead && (
                                <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400 shrink-0">
                                  Baru
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {n.message}
                            </p>
                            <div className="mt-1 text-[11px] text-slate-400 font-mono-num">
                              {formatIndonesianDateTime(n.createdAt)}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-slate-900 border-t border-sky-100 dark:border-slate-800 grid ${
          isTeacher ? 'grid-cols-7' : 'grid-cols-6'
        }`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[56px] py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-sky-600 dark:text-sky-300 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
