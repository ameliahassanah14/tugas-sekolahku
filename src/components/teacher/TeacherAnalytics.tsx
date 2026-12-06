import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';

interface TeacherAnalyticsData {
  summary: {
    totalAssignments: number;
    totalSubmissions: number;
    pendingSubmissions: number;
    averageRate: number;
  };
  perAssignment: {
    id: number;
    title: string;
    subjectName: string;
    totalStudents: number;
    submittedCount: number;
    notSubmittedCount: number;
    lateCount: number;
    percentage: number;
  }[];
  perSubject: {
    subjectName: string;
    totalSlots: number;
    submittedSlots: number;
    percentage: number;
  }[];
  perClass: {
    className: string;
    totalSlots: number;
    submittedSlots: number;
    lateSlots: number;
    percentage: number;
  }[];
}

export const TeacherAnalytics: React.FC = () => {
  const [data, setData] = useState<TeacherAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');

  useEffect(() => {
    apiRequest<TeacherAnalyticsData>('/api/teacher/analytics')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
    );
  }

  if (!data) {
    return <div className="text-sm text-slate-500">Data rekapitulasi belum tersedia.</div>;
  }

  const subjects = Array.from(new Set(data.perAssignment.map((a) => a.subjectName)));
  const filteredAssignments = data.perAssignment.filter((a) => {
    if (subjectFilter !== 'all' && a.subjectName !== subjectFilter) return false;
    if (search.trim() && !a.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  // Donut Ring values
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (data.summary.averageRate / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tugas Dipublikasikan</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.totalAssignments}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pengumpulan</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-sky-600 dark:text-sky-400">
            {data.summary.totalSubmissions}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Belum Mengumpulkan</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400">
            {data.summary.pendingSubmissions}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Rata-rata Kepatuhan</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {data.summary.averageRate}%
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Donut Chart */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white self-start mb-4">
            Rasio Pengumpulan Keseluruhan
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
                className="text-sky-600 transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {data.summary.averageRate}%
              </span>
              <span className="text-[11px] text-slate-500">Terkumpul</span>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 font-mono-num">
            <span>Sudah: {data.summary.totalSubmissions}</span>
            <span aria-hidden="true">·</span>
            <span>Belum: {data.summary.pendingSubmissions}</span>
          </div>
        </div>

        {/* Bar Chart Per Subject */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-4">
            Rekap Pengumpulan per Mata Pelajaran
          </h3>
          {data.perSubject.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">Belum ada data mata pelajaran.</p>
          ) : (
            <div className="space-y-4">
              {data.perSubject.map((s) => (
                <div key={s.subjectName}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {s.subjectName}
                    </span>
                    <span className="font-mono-num text-slate-600 dark:text-slate-300">
                      {s.submittedSlots}/{s.totalSlots} ({s.percentage}%)
                    </span>
                  </div>
                  <div className="h-3 w-full rounded-full bg-sky-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-600"
                      style={{ width: `${s.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.perClass.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                Rekap Berdasarkan Kelas
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.perClass.map((c) => (
                  <div
                    key={c.className}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {c.className}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        Terlambat: {c.lateSlots}
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="text-sm font-bold text-sky-700 dark:text-sky-300">
                        {c.percentage}%
                      </div>
                      <div className="text-xs text-slate-500">
                        {c.submittedSlots}/{c.totalSlots}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Per Assignment Detailed Table with Search & Filter */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Rincian Pengumpulan Setiap Tugas
          </h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari judul tugas..."
                className="pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
              />
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
            >
              <option value="all">Semua Mapel</option>
              {subjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Judul Tugas</th>
                <th className="py-3 px-4">Mata Pelajaran</th>
                <th className="py-3 px-4 text-right">Mengumpulkan</th>
                <th className="py-3 px-4 text-right">Belum</th>
                <th className="py-3 px-4 text-right">Terlambat</th>
                <th className="py-3 px-4 text-right">Persentase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredAssignments.map((a) => (
                <tr key={a.id} className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                    {a.title}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{a.subjectName}</td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-700 dark:text-emerald-400">
                    {a.submittedCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-700 dark:text-amber-400">
                    {a.notSubmittedCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-rose-600 dark:text-rose-400">
                    {a.lateCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-bold text-sky-700 dark:text-sky-300">
                    {a.percentage}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
