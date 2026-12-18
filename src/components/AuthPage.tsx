import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { UserRole } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

export const AuthPage: React.FC = () => {
  const { loginWithCredentials } = useAuth();
  const [role, setRole] = useState<UserRole>('student');

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginWithCredentials(identifier, password, role);
    } catch (err: any) {
      setError(err.message || 'Terjadi kesalahan saat memproses akun.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5FAFF] dark:bg-slate-950 flex flex-col justify-center py-8 px-4 sm:px-6">
      <div className="mx-auto w-full max-w-lg">
        {/* Clean Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-sky-600 text-white shadow-sm mb-3">
            <AppLogo className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tugas Akademikku
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sistem Manajemen Tugas, Jadwal Akademik, dan Pengumpulan Digital
          </p>
        </div>

        {/* Clean Login Card */}
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl shadow-sm p-6 sm:p-8">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Masuk Akun
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Silakan masuk menggunakan akun Siswa atau Guru yang telah terdaftar.
            </p>
          </div>

          {/* Role Selector */}
          <div className="mt-5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Masuk sebagai
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setRole('student');
                  setError(null);
                }}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  role === 'student'
                    ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                    : 'border-slate-200 dark:border-slate-700 hover:border-sky-300 text-slate-700 dark:text-slate-300'
                }`}
              >
                <User className={`h-4 w-4 shrink-0 ${role === 'student' ? 'text-sky-600' : 'text-slate-400'}`} />
                <div>
                  <div className="text-sm font-semibold">Siswa</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Kerjakan tugas</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRole('teacher');
                  setError(null);
                }}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  role === 'teacher'
                    ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                    : 'border-slate-200 dark:border-slate-700 hover:border-sky-300 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Users className={`h-4 w-4 shrink-0 ${role === 'teacher' ? 'text-sky-600' : 'text-slate-400'}`} />
                <div>
                  <div className="text-sm font-semibold">Guru</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Kelola &amp; nilai</div>
                </div>
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Nama Lengkap atau Username
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Masukkan nama lengkap atau username"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label="Tampilkan atau sembunyikan password"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : `Masuk sebagai ${role === 'teacher' ? 'Guru' : 'Siswa'}`}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
