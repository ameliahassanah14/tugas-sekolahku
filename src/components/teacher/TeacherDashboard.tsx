import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Plus,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatIndonesianDate, formatIndonesianDateTime } from '../../lib/formatters.ts';
import { StatusText } from '../StatusText.tsx';
import { NavTab } from '../AppShell.tsx';
import { WorkStatus } from '../../types.ts';

interface TeacherDashboardData {
  stats: {
    totalAssignments: number;
    totalRecipients: number;
    submittedCount: number;
    notSubmittedCount: number;
    lateCount: number;
    reviewedCount: number;
  };
  recentAssignments: {
    id: number;
    title: string;
    status: string;
    givenDate: string;
    dueDate: string;
    dueTime: string;
    subjectName: string;
    classNames: string[];
  }[];
  progressList: {
    id: number;
    title: string;
    subjectName: string;
    classNames: string[];
    dueDate: string;
    dueTime: string;
    totalStudents: number;
    submittedCount: number;
    lateCount: number;
    reviewedCount: number;
    percentage: number;
  }[];
  subjectProgress?: {
    subjectName: string;
    totalSlots: number;
    submittedSlots: number;
    percentage: number;
  }[];
  recentActivities: {
    id: string;
    studentName: string;
    assignmentTitle: string;
    subjectName: string;
    status: WorkStatus;
    timestamp: string;
    assignmentId: number;
  }[];
  upcomingDeadlines: {
    id: number;
    title: string;
    subjectName: string;
    dueDate: string;
    dueTime: string;
  }[];
}

export const TeacherDashboard: React.FC<{
  onNavigate: (tab: NavTab) => void;
  onCreateAssignment: () => void;
}> = ({ onNavigate, onCreateAssignment }) => {
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<TeacherDashboardData>('/api/teacher/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Gagal memuat ringkasan guru.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 p-6 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400">{error || 'Data tidak tersedia.'}</p>
        <button
          type="button"
          onClick={load}
          className="mt-3 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  const statCards = [
    {
      label: 'Tugas Dibuat',
      value: data.stats.totalAssignments,
      icon: FileText,
      tone: 'text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Siswa Penerima',
      value: data.stats.totalRecipients,
      icon: Users,
      tone: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Sudah Mengumpulkan',
      value: data.stats.submittedCount,
      icon: CheckCircle2,
      tone: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Belum Mengumpulkan',
      value: data.stats.notSubmittedCount,
      icon: Clock,
      tone: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Terlambat',
      value: data.stats.lateCount,
      icon: AlertTriangle,
      tone: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Sudah Diperiksa',
      value: data.stats.reviewedCount,
      icon: ClipboardCheck,
      tone: 'text-sky-700 dark:text-sky-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Ringkasan Mengajar Hari Ini
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Pantau progres pengumpulan kelas, periksa jawaban siswa, atau buat penugasan baru.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('submissions')}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            Periksa Pengumpulan
          </button>
          <button
            type="button"
            onClick={onCreateAssignment}
            className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Tugas</span>
          </button>
        </div>
      </div>

      {/* 6 Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {c.label}
                </span>
                <Icon className={`h-4 w-4 shrink-0 ${c.tone}`} />
              </div>
              <div className="mt-3 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {c.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main 2-column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Progress Monitoring & Recent Assignments */}
        <div className="lg:col-span-7 space-y-6">
          {/* Subject Completion Percentages (without bar/pie charts) */}
          {data.subjectProgress && data.subjectProgress.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Perkembangan Penyelesaian per Mata Pelajaran
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Persentase penyelesaian tugas siswa berdasarkan mata pelajaran
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Rekapitulasi</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.subjectProgress.map((sub) => (
                  <div
                    key={sub.subjectName}
                    className="rounded-xl border border-sky-100 dark:border-slate-800 bg-sky-50/40 dark:bg-slate-800/40 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {sub.subjectName}
                      </div>
                      <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                        {sub.submittedSlots} dari {sub.totalSlots} pengumpulan
                      </div>
                    </div>
                    <div className="font-mono-num text-xl font-bold text-sky-700 dark:text-sky-300 shrink-0">
                      {sub.percentage}%
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Pemantauan Pengumpulan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Persentase pengumpulan tugas yang telah dipublikasikan
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Rekapitulasi</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {data.progressList.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Belum ada tugas dipublikasikan. Klik &ldquo;Tambah Tugas&rdquo; untuk memulai.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.progressList.map((item) => (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.subjectName} · {item.classNames.join(', ') || '-'} · Batas {formatIndonesianDate(item.dueDate)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-sm font-bold text-sky-700 dark:text-sky-300">
                          {item.percentage}%
                        </div>
                        <div className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                          {item.submittedCount} dari {item.totalStudents} siswa
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Assignments */}
          <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tugas Terbaru
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('assignments')}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Kelola Semua</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {data.recentAssignments.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">Belum ada tugas yang dibuat.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentAssignments.map((a) => (
                  <div key={a.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {a.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {a.subjectName} · {a.classNames.join(', ')} · {a.status === 'draft' ? 'Draft' : 'Dipublikasikan'}
                      </div>
                    </div>
                    <div className="text-xs font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                      {formatIndonesianDate(a.dueDate)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Recent Activity + Teacher Mini Calendar */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Aktivitas Terbaru Siswa
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('submissions')}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Lihat Semua
              </button>
            </div>
            {data.recentActivities.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                Belum ada pengumpulan tugas dari siswa.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentActivities.map((act) => (
                  <div key={act.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-900 dark:text-white">
                          <span className="font-semibold">{act.studentName}</span>{' '}
                          <span className="text-slate-600 dark:text-slate-300">mengumpulkan</span>{' '}
                          <span className="font-medium">{act.assignmentTitle}</span>
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{act.subjectName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{formatIndonesianDateTime(act.timestamp)}</span>
                        </div>
                      </div>
                      <StatusText status={act.status} className="shrink-0 mt-0.5" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-sky-600" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Kalender Deadline Guru
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Buka Kalender
              </button>
            </div>
            {data.upcomingDeadlines.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">Belum ada jadwal deadline.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.upcomingDeadlines.map((d) => (
                  <div key={d.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {d.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{d.subjectName}</div>
                    </div>
                    <div className="text-right font-mono-num text-xs text-slate-600 dark:text-slate-300 shrink-0">
                      <div>{formatIndonesianDate(d.dueDate)}</div>
                      <div className="text-slate-400">{d.dueTime} WIB</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
