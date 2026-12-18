import React, { useState } from 'react';
import { Bell, CheckCircle2, LogOut, Moon, Sun, User as UserIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';

export const ProfileSettings: React.FC = () => {
  const { user, darkMode, toggleDarkModeLocal, updateProfile, logout } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [studentNumber, setStudentNumber] = useState(user?.studentNumber || '');
  const [notifyBeforeHours, setNotifyBeforeHours] = useState(user?.notifyBeforeHours || 24);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  if (!user) return null;

  const isTeacher = user.role === 'teacher' || user.role === 'admin';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateProfile({
        fullName,
        studentNumber: !isTeacher ? studentNumber : undefined,
        notifyBeforeHours,
      });
      setSavedMsg('Pengaturan profil berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPerm('unsupported');
      return;
    }
    const result = await Notification.requestPermission();
    setNotifPerm(result);
    await updateProfile({ notifyBrowser: result === 'granted' });
    if (result === 'granted') {
      new Notification('Tugas Akademikku', {
        body: 'Pengingat jadwal pengerjaan dan deadline kini aktif di browser Anda.',
      });
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Identity Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt={user.fullName}
            referrerPolicy="no-referrer"
            className="h-20 w-20 rounded-2xl object-cover border border-sky-100 dark:border-slate-700 shrink-0"
          />
        ) : (
          <div className="h-20 w-20 rounded-2xl bg-sky-100 dark:bg-slate-800 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <UserIcon className="h-9 w-9" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
            {isTeacher ? 'Akun Guru' : 'Akun Siswa'} · {user.school?.name || 'SMA Nusantara Cendekia'}
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
            {user.fullName}
          </h2>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 space-x-2">
            <span>@{user.username}</span>
            <span aria-hidden="true">·</span>
            <span>{user.email}</span>
          </div>
          <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            {isTeacher ? (
              <span>
                Mata pelajaran:{' '}
                {user.teachingSubjects.length > 0
                  ? Array.from(new Set(user.teachingSubjects.map((t) => t.subjectName))).join(', ')
                  : 'Semua mata pelajaran sekolah'}
              </span>
            ) : (
              <span>
                Kelas: {user.classes.map((c) => c.name).join(', ') || '-'} · NIS:{' '}
                <span className="font-mono-num">{user.studentNumber || '-'}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Account Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 space-y-4"
      >
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Pengaturan Akun
        </h3>

        {savedMsg && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          {!isTeacher ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nomor Induk Siswa (NIS)
              </label>
              <input
                type="text"
                value={studentNumber}
                onChange={(e) => setStudentNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Zona Waktu Perangkat
              </label>
              <input
                type="text"
                disabled
                value={Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-500"
              />
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Pengingat Otomatis Sebelum Deadline (Jam)
          </label>
          <select
            value={notifyBeforeHours}
            onChange={(e) => setNotifyBeforeHours(Number(e.target.value))}
            className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value={1}>1 jam sebelum deadline</option>
            <option value={6}>6 jam sebelum deadline</option>
            <option value={24}>1 hari (24 jam) sebelum deadline</option>
            <option value={48}>2 hari sebelum deadline</option>
          </select>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>

      {/* Theme & Notification Settings */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Tampilan &amp; Notifikasi
        </h3>

        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Mode Tampilan ({darkMode ? 'Mode Gelap' : 'Mode Terang'})
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Sesuaikan kenyamanan mata saat belajar di siang atau malam hari.
            </div>
          </div>
          <button
            type="button"
            onClick={toggleDarkModeLocal}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4 text-sky-600" />}
            <span>{darkMode ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Notifikasi Browser (Pengingat Jadwal &amp; Deadline)
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Status izin browser saat ini:{' '}
                <span className="font-semibold">
                  {notifPerm === 'granted'
                    ? 'Diizinkan'
                    : notifPerm === 'denied'
                      ? 'Diblokir oleh browser'
                      : notifPerm === 'unsupported'
                        ? 'Tidak didukung perangkat'
                        : 'Belum diaktifkan'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={requestBrowserNotifications}
                className="px-4 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-200 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Bell className="h-4 w-4" />
                <span>{notifPerm === 'granted' ? 'Kirim Notifikasi Tes' : 'Aktifkan Notifikasi Browser'}</span>
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Saat izin diaktifkan, notifikasi akan muncul sebagai popup sistem perangkat dan banner di dalam aplikasi setiap ada tugas baru, jadwal pengerjaan tiba, pengumpulan masuk, atau nilai dari guru. Keterbatasan: notifikasi browser memerlukan tab aplikasi terbuka di browser perangkat Anda; bila perangkat/browser tertutup penuh, seluruh pemberitahuan tetap tersimpan otomatis di ikon lonceng.
          </p>
        </div>
      </div>

      {/* Logout Card */}
      <div className="bg-white dark:bg-slate-900 border border-rose-100 dark:border-slate-800 rounded-2xl p-6 flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white">Keluar dari Akun</div>
          <div className="text-xs text-slate-500">Akhiri sesi aktif Anda pada perangkat ini.</div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );
};
