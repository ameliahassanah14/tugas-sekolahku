import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.ts';

interface StudentAnalyticsData {
  summary: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    submittedCount: number;
    lateCount: number;
    completionRate: number;
  };
  bySubject: {
    subjectName: string;
    total: number;
    done: number;
  }[];
  activityByDay: {
    label: string;
    date: string;
    submitted: number;
    due: number;
  }[];
}

export const StudentAnalytics: React.FC = () => {
  const [data, setData] = useState<StudentAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<StudentAnalyticsData>('/api/student/analytics')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
    );
  }
  if (!data) return null;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (data.summary.completionRate / 100) * circumference;
  const maxBar = Math.max(
    1,
    ...data.activityByDay.map((d) => Math.max(d.submitted, d.due))
  );

  return (
    <div className="space-y-6">
      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Tugas</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.totalTasks}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tugas Selesai</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {data.summary.completedTasks}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Belum Selesai</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400">
            {data.summary.pendingTasks}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Sudah Dikumpulkan</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-sky-600 dark:text-sky-400">
            {data.summary.submittedCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Terlambat</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-rose-600 dark:text-rose-400">
            {data.summary.lateCount}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white self-start mb-4">
            Persentase Penyelesaian
          </h3>
          <div className="relative flex items-center justify-center">
            <svg width="140" height="140" viewBox="0 0 140 140" className="-rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="14"
                className="text-sky-100 dark:text-slate-800"
              />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="14"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="text-sky-600"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {data.summary.completionRate}%
              </span>
              <span className="text-[11px] text-slate-500">Selesai</span>
            </div>
          </div>
          <div className="mt-4 text-xs text-slate-500 font-mono-num">
            {data.summary.completedTasks} dari {data.summary.totalTasks} tugas
          </div>
        </div>

        {/* Weekly Activity Bar Chart */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Aktivitas Pengumpulan &amp; Deadline Mingguan
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan tugas yang dikumpulkan vs deadline pada pekan ini
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-600 inline-block" />
                Dikumpulkan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-400 inline-block" />
                Deadline
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-3 items-end h-44 pt-4">
            {data.activityByDay.map((d) => {
              const subH = Math.round((d.submitted / maxBar) * 100);
              const dueH = Math.round((d.due / maxBar) * 100);
              return (
                <div key={d.date} className="flex flex-col items-center h-full justify-end gap-2">
                  <div className="flex items-end gap-1.5 h-32 w-full justify-center">
                    <div
                      title={`Dikumpulkan: ${d.submitted}`}
                      className="w-4 rounded-t-md bg-sky-600 transition-all"
                      style={{ height: `${Math.max(subH, d.submitted > 0 ? 18 : 4)}%` }}
                    />
                    <div
                      title={`Deadline: ${d.due}`}
                      className="w-4 rounded-t-md bg-amber-400 transition-all"
                      style={{ height: `${Math.max(dueH, d.due > 0 ? 18 : 4)}%` }}
                    />
                  </div>
                  <div className="text-center">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {d.label}
                    </div>
                    <div className="text-[10px] font-mono-num text-slate-400">
                      {d.date.slice(5)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Subject Progress */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6">
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
          Penyelesaian per Mata Pelajaran
        </h3>
        {data.bySubject.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada tugas mata pelajaran.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.bySubject.map((s) => {
              const pct = s.total > 0 ? Math.round((s.done / s.total) * 100) : 0;
              return (
                <div
                  key={s.subjectName}
                  className="rounded-xl border border-slate-100 dark:border-slate-800 p-4"
                >
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {s.subjectName}
                    </span>
                    <span className="font-mono-num text-slate-600 dark:text-slate-300">
                      {s.done}/{s.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-sky-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-sky-600" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
