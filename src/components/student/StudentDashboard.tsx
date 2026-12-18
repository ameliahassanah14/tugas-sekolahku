import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Play,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import {
  formatIndonesianDate,
  getCountdownInfo,
  getReminderLabel,
} from '../../lib/formatters.ts';
import { StatusText } from '../StatusText.tsx';
import { NavTab } from '../AppShell.tsx';
import { PersonalTask, StudentAssignment, WorkScheduleRecord } from '../../types.ts';

interface StudentDashboardData {
  stats: {
    totalTeacherTasks: number;
    totalPersonalTasks: number;
    submittedCount: number;
    pendingCount: number;
    lateCount: number;
    scheduledCount: number;
  };
  urgentAssignments: StudentAssignment[];
  personalTasks: PersonalTask[];
  upcomingSchedules: WorkScheduleRecord[];
  recentFeedback: StudentAssignment[];
}

export const StudentDashboard: React.FC<{
  onNavigate: (tab: NavTab) => void;
  onOpenAssignment: (assignmentId: number) => void;
}> = ({ onNavigate, onOpenAssignment }) => {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [schedules, setSchedules] = useState<WorkScheduleRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [dash, sched] = await Promise.all([
        apiRequest<StudentDashboardData>('/api/student/dashboard'),
        apiRequest<{ schedules: WorkScheduleRecord[] }>('/api/student/schedules'),
      ]);
      setData(dash);
      setSchedules(sched.schedules);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const [startingId, setStartingId] = useState<number | null>(null);

  const handleScheduleAction = async (
    id: number,
    action: 'start' | 'snooze_1h' | 'reschedule_tomorrow' | 'complete'
  ) => {
    await apiRequest(`/api/student/schedules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    });
    await load();
  };

  const handleStartSchedule = async (s: WorkScheduleRecord) => {
    setStartingId(s.id);
    try {
      await apiRequest(`/api/student/schedules/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'start' }),
      });
    } catch {
      // Proceed to open task detail even if schedule patch fails transiently
    } finally {
      setStartingId(null);
    }
    if (s.assignmentId) {
      onOpenAssignment(s.assignmentId);
    } else {
      onNavigate('tasks');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!data) return null;

  const activeSchedules = schedules.filter((s) => s.status !== 'completed');

  return (
    <div className="space-y-6">
      {/* Welcome & Quick Action */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Fokus Belajar Hari Ini
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Cek sisa waktu deadline, ikuti jadwal pengerjaan, dan kumpulkan tugas tepat waktu.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ClipboardList className="h-4 w-4" />
          <span>Lihat Semua Tugas</span>
        </button>
      </div>

      {/* Stat Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tugas Guru Belum Selesai</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400">
            {data.stats.pendingCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sudah Dikumpulkan</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {data.stats.submittedCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tugas Pribadi</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {data.stats.totalPersonalTasks}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Jadwal Pengerjaan Aktif</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-sky-600 dark:text-sky-400">
            {data.stats.scheduledCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Urgent Assignments */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Tugas Prioritas &amp; Deadline Terdekat
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Semua Tugas</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {data.urgentAssignments.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <CheckCircle2 className="h-7 w-7 text-emerald-500" />
              <span>Semua tugas dari guru sudah dikumpulkan!</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.urgentAssignments.map((a) => {
                const cd = getCountdownInfo(a.dueDate, a.dueTime);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpenAssignment(a.id)}
                    className="w-full text-left py-3.5 first:pt-0 last:pb-0 hover:bg-sky-50/40 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-sky-700 dark:text-sky-300">
                          {a.subjectName}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{a.teacherName}</span>
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white truncate">
                        {a.title}
                      </div>
                      <div className="mt-1">
                        <StatusText status={a.workStatus} />
                      </div>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <div
                        className={`font-mono-num text-xs font-bold ${
                          cd.urgency === 'overdue' || cd.urgency === 'urgent'
                            ? 'text-rose-600 dark:text-rose-400'
                            : cd.urgency === 'soon'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {cd.label}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        {formatIndonesianDate(a.dueDate)} · {a.dueTime}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Schedules & Reminders + Feedback */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2 mb-4">
              <CalendarClock className="h-4 w-4 text-indigo-600" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Jadwal Pengerjaan &amp; Pengingat
              </h2>
            </div>

            {activeSchedules.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">
                Belum ada jadwal pengerjaan aktif. Buka detail tugas untuk menjadwalkan waktu belajar.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeSchedules.map((s) => (
                  <div key={s.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {s.taskTitle}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {s.subjectName} · {formatIndonesianDate(s.scheduledDate)} pukul{' '}
                        <span className="font-mono-num font-semibold">{s.scheduledTime}</span>
                      </div>
                      <div className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5">
                        Pengingat: {getReminderLabel(s.reminderType)}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={startingId === s.id}
                        onClick={() => handleStartSchedule(s)}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        <span>{startingId === s.id ? 'Membuka...' : 'Mulai mengerjakan'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScheduleAction(s.id, 'snooze_1h')}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Clock className="h-3 w-3" />
                        <span>Tunda 1 jam</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScheduleAction(s.id, 'reschedule_tomorrow')}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Besok</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScheduleAction(s.id, 'complete')}
                        className="px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Tandai selesai</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Feedback */}
          <section className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
              Nilai &amp; Catatan Terbaru Guru
            </h2>
            {data.recentFeedback.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">
                Belum ada tugas yang selesai dinilai guru.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentFeedback.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenAssignment(item.id)}
                    className="w-full text-left py-3 first:pt-0 last:pb-0 hover:bg-sky-50/40 dark:hover:bg-slate-800/40 rounded-lg px-2 -mx-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </span>
                      {item.feedback?.score !== null && item.feedback?.score !== undefined && (
                        <span className="font-mono-num text-sm font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                          {item.feedback.score}/100
                        </span>
                      )}
                    </div>
                    {item.feedback?.comment && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        &ldquo;{item.feedback.comment}&rdquo;
                      </p>
                    )}
                    {item.workStatus === 'needs_revision' && (
                      <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                        <AlertCircle className="h-3.5 w-3.5" />
                        <span>Perlu diperbaiki</span>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
