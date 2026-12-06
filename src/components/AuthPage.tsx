import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  School,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { ClassOption, SchoolInfo, SubjectOption, UserRole } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface DemoAccountHint {
  id: number;
  fullName: string;
  email: string;
  username: string;
  role: UserRole;
  studentNumber: string | null;
}

export const AuthPage: React.FC = () => {
  const { loginWithCredentials, registerAccount } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<UserRole>('student');

  // Login state (Nama Lengkap atau Username + Password 12345)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('12345');
  const [showPass, setShowPass] = useState(false);

  // Register state (tanpa wajib email)
  const [fullName, setFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('12345');
  const [schoolName, setSchoolName] = useState('SMA Nusantara Cendekia');
  const [subjectName, setSubjectName] = useState('Matematika Wajib');
  const [className, setClassName] = useState('XI IPA 1');
  const [studentNumber, setStudentNumber] = useState('');

  // Meta & demo hints
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountHint[]>([]);
  const [schoolsList, setSchoolsList] = useState<SchoolInfo[]>([]);
  const [classesList, setClassesList] = useState<ClassOption[]>([]);
  const [subjectsList, setSubjectsList] = useState<SubjectOption[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ accounts: DemoAccountHint[] }>('/api/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});

    apiRequest<{
      schools: SchoolInfo[];
      classes: ClassOption[];
      subjects: SubjectOption[];
    }>('/api/meta/school-options')
      .then((res) => {
        setSchoolsList(res.schools);
        setClassesList(res.classes);
        setSubjectsList(res.subjects);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginWithCredentials(identifier, password, role);
      } else {
        await registerAccount({
          role,
          fullName,
          email: '',
          username: regUsername,
          password: regPassword,
          schoolName,
          subjectName: role === 'teacher' ? subjectName : undefined,
          className,
          studentNumber: role === 'student' ? studentNumber : undefined,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Terjadi kesalahan saat memproses akun.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (acc: DemoAccountHint) => {
    setMode('login');
    setRole(acc.role);
    setIdentifier(acc.fullName);
    setPassword('12345');
    setError(null);
  };

  const filteredDemos = demoAccounts.filter((a) => a.role === role);

  return (
    <div className="min-h-screen bg-[#F5FAFF] dark:bg-slate-950 flex flex-col justify-center py-8 px-4 sm:px-6">
      <div className="mx-auto w-full max-w-lg">
        {/* Clean Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-sky-600 text-white shadow-sm mb-3">
            <AppLogo className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tugas Sekolahku
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sistem Manajemen Tugas, Jadwal Akademik, dan Pengumpulan Digital
          </p>
        </div>

        {/* Clean Modern Card */}
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl shadow-sm p-6 sm:p-8">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 bg-sky-50 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Masuk Akun
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Daftar Baru
            </button>
          </div>

          {/* Role Selector */}
          <div className="mt-5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Masuk sebagai
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole('student')}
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
                onClick={() => setRole('teacher')}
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
            {mode === 'login' ? (
              <>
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
                      placeholder={
                        role === 'teacher'
                          ? 'Contoh: Amelia Hasanah atau amelia_guru'
                          : 'Contoh: Rafi Pratama atau rafi_siswa'
                      }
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
                      placeholder="12345"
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
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama lengkap Anda"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Username (Opsional)
                  </label>
                  <input
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="contoh: andi_siswa"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={5}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimal 5 karakter (contoh: 12345)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Sekolah
                  </label>
                  <div className="relative">
                    <School className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      list="school-options-list"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <datalist id="school-options-list">
                      {schoolsList.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {role === 'teacher' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Mata Pelajaran
                      </label>
                      <input
                        type="text"
                        required
                        list="subject-options-list"
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <datalist id="subject-options-list">
                        {subjectsList.map((s) => (
                          <option key={s.id} value={s.name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Kelas Binaan
                      </label>
                      <input
                        type="text"
                        required
                        list="class-options-list"
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </>
                )}

                {role === 'student' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Kelas
                      </label>
                      <input
                        type="text"
                        required
                        list="class-options-list"
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nomor Induk Siswa (NIS)
                      </label>
                      <input
                        type="text"
                        value={studentNumber}
                        onChange={(e) => setStudentNumber(e.target.value)}
                        placeholder="Contoh: 20261108"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </>
                )}
                <datalist id="class-options-list">
                  {classesList.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : mode === 'login'
                  ? `Masuk sebagai ${role === 'teacher' ? 'Guru' : 'Siswa'}`
                  : `Daftar sebagai ${role === 'teacher' ? 'Guru' : 'Siswa'}`}
            </button>
          </form>

          {/* Quick Demo Accounts */}
          {filteredDemos.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pilih Akun Cepat ({role === 'teacher' ? 'Guru' : 'Siswa'})
                </span>
                <span className="text-xs text-slate-500 font-mono-num">
                  Password: <strong className="text-slate-800 dark:text-slate-200">12345</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {filteredDemos.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className="px-3 py-1.5 rounded-lg border border-sky-200 dark:border-slate-700 bg-sky-50/70 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-xs font-medium text-sky-800 dark:text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {acc.fullName.split(',')[0]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
