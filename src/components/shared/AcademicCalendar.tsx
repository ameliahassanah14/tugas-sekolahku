import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatIndonesianDate } from '../../lib/formatters.ts';
import { CalendarEvent } from '../../types.ts';

const COLOR_STYLES: Record<
  CalendarEvent['color'],
  { dot: string; text: string; bg: string; label: string }
> = {
  red: {
    dot: 'bg-rose-500',
    text: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900',
    label: 'Sangat dekat / Terlambat',
  },
  yellow: {
    dot: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900',
    label: 'Dalam waktu dekat',
  },
  green: {
    dot: 'bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900',
    label: 'Masih ada waktu',
  },
  blue: {
    dot: 'bg-sky-600',
    text: 'text-sky-700 dark:text-sky-300',
    bg: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-900',
    label: 'Sudah dikumpulkan / Selesai',
  },
  purple: {
    dot: 'bg-violet-600',
    text: 'text-violet-700 dark:text-violet-300',
    bg: 'bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-900',
    label: 'Jadwal pengerjaan / Pemberian tugas',
  },
};

export const AcademicCalendar: React.FC<{
  onNavigateLink?: (linkPath: string) => void;
}> = ({ onNavigateLink }) => {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');

  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState(
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate()
    ).padStart(2, '0')}`
  );
  const [subjectFilter, setSubjectFilter] = useState('all');

  useEffect(() => {
    apiRequest<{ events: CalendarEvent[] }>('/api/calendar')
      .then((res) => setEvents(res.events))
      .finally(() => setLoading(false));
  }, []);

  const subjects = Array.from(new Set(events.map((e) => e.subjectName)));
  const filteredEvents = events.filter((e) =>
    subjectFilter === 'all' ? true : e.subjectName === subjectFilter
  );

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthTitle = new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(currentMonth);

  const calendarCells: (string | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push(
      `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    );
  }

  const eventsOnSelected = filteredEvents.filter((e) => e.date === selectedDate);
  const sortedAgenda = filteredEvents.slice().sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-6">
      {/* Header & Legend */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white min-w-[160px] text-center capitalize">
              {monthTitle}
            </h2>
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, month + 1, 1))}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
            >
              <option value="all">Semua Mata Pelajaran</option>
              {subjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>

            <div className="inline-flex p-1 bg-sky-50 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                  viewMode === 'month'
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Kalender Bulanan
              </button>
              <button
                type="button"
                onClick={() => setViewMode('agenda')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                  viewMode === 'agenda'
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Daftar Agenda
              </button>
            </div>
          </div>
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap gap-x-5 gap-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
          {(['red', 'yellow', 'green', 'blue', 'purple'] as const).map((c) => (
            <span key={c} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-xs ${COLOR_STYLES[c].dot}`} />
              <span>{COLOR_STYLES[c].label}</span>
            </span>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-72 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
      ) : viewMode === 'month' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Monthly Grid */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500 pb-2">
              {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((dateStr, idx) => {
                if (!dateStr) {
                  return <div key={`empty-${idx}`} className="min-h-[76px] rounded-xl bg-slate-50/40 dark:bg-slate-950/30" />;
                }
                const dayEvents = filteredEvents.filter((e) => e.date === dateStr);
                const isSelected = dateStr === selectedDate;
                const dayNum = Number(dateStr.slice(8, 10));

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDate(dateStr)}
                    className={`min-h-[76px] p-1.5 rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                        : 'border-slate-100 dark:border-slate-800 hover:border-sky-300'
                    }`}
                  >
                    <span className="font-mono-num text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {dayNum}
                    </span>
                    <div className="space-y-0.5 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`flex items-center gap-1 text-[10px] font-medium truncate ${COLOR_STYLES[ev.color].text}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-xs shrink-0 ${COLOR_STYLES[ev.color].dot}`} />
                          <span className="truncate">{ev.title}</span>
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          +{dayEvents.length - 2} lagi
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Date Details */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Agenda Tanggal
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{formatIndonesianDate(selectedDate)}</p>
            </div>

            {eventsOnSelected.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Tidak ada jadwal atau deadline pada tanggal ini.
              </div>
            ) : (
              <div className="space-y-3">
                {eventsOnSelected.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigateLink?.(ev.linkPath)}
                    className={`w-full text-left rounded-xl border p-3.5 space-y-1 transition-opacity hover:opacity-90 cursor-pointer ${COLOR_STYLES[ev.color].bg}`}
                  >
                    <div className={`text-[11px] font-semibold ${COLOR_STYLES[ev.color].text}`}>
                      {ev.statusLabel} · {ev.time} WIB
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">{ev.metaText}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Agenda List View */
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {sortedAgenda.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">Belum ada agenda akademik.</div>
          ) : (
            sortedAgenda.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onNavigateLink?.(ev.linkPath)}
                className="w-full text-left p-4 sm:p-5 hover:bg-sky-50/40 dark:hover:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  <span className={`mt-1.5 h-3 w-3 rounded-xs shrink-0 ${COLOR_STYLES[ev.color].dot}`} />
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{ev.metaText}</div>
                  </div>
                </div>
                <div className="sm:text-right shrink-0">
                  <div className={`text-xs font-semibold ${COLOR_STYLES[ev.color].text}`}>
                    {ev.statusLabel}
                  </div>
                  <div className="text-xs font-mono-num text-slate-500 mt-0.5">
                    {formatIndonesianDate(ev.date)} · {ev.time} WIB
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
