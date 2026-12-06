import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  History,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, uploadFile } from '../../lib/api.ts';
import {
  formatIndonesianDate,
  formatIndonesianDateTime,
  getCountdownInfo,
  getFormatLabel,
  getReminderLabel,
} from '../../lib/formatters.ts';
import { StatusText } from '../StatusText.tsx';
import { PersonalTask, StudentAssignment, WorkStatus } from '../../types.ts';

export const StudentTasks: React.FC<{
  initialAssignmentId?: number | null;
  onClearInitialAssignment?: () => void;
}> = ({ initialAssignmentId = null, onClearInitialAssignment }) => {
  const [teacherTasks, setTeacherTasks] = useState<StudentAssignment[]>([]);
  const [personalTasks, setPersonalTasks] = useState<PersonalTask[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<'all' | 'teacher' | 'personal'>('all');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');

  // Detail & Submission Modal
  const [selected, setSelected] = useState<StudentAssignment | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [driveLink, setDriveLink] = useState('');
  const [textAnswer, setTextAnswer] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Schedule form inside Detail
  const [schedDate, setSchedDate] = useState(new Date().toISOString().slice(0, 10));
  const [schedTime, setSchedTime] = useState('19:00');
  const [reminderType, setReminderType] = useState<
    'at_start' | 'one_hour_before_schedule' | 'one_day_before_deadline' | 'one_hour_before_deadline'
  >('one_hour_before_schedule');
  const [savingSched, setSavingSched] = useState(false);
  const [schedSavedMsg, setSchedSavedMsg] = useState<string | null>(null);

  // Personal Task Modal
  const [personalModalOpen, setPersonalModalOpen] = useState(false);
  const [ptTitle, setPtTitle] = useState('');
  const [ptSubject, setPtSubject] = useState('');
  const [ptDesc, setPtDesc] = useState('');
  const [ptDueDate, setPtDueDate] = useState(new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10));
  const [ptDueTime, setPtDueTime] = useState('20:00');
  const [ptPriority, setPtPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [ptNotes, setPtNotes] = useState('');
  const [ptSchedDate, setPtSchedDate] = useState('');
  const [ptSchedTime, setPtSchedTime] = useState('');
  const [savingPt, setSavingPt] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tRes, pRes] = await Promise.all([
        apiRequest<{ assignments: StudentAssignment[] }>('/api/student/assignments'),
        apiRequest<{ tasks: PersonalTask[] }>('/api/student/personal-tasks'),
      ]);
      setTeacherTasks(tRes.assignments);
      setPersonalTasks(pRes.tasks);

      if (initialAssignmentId) {
        const match = tRes.assignments.find((a) => a.id === initialAssignmentId);
        if (match) {
          openAssignmentDetail(match);
          onClearInitialAssignment?.();
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [initialAssignmentId]);

  const openAssignmentDetail = (a: StudentAssignment) => {
    setSelected(a);
    setSubmitOpen(false);
    setFileUrl(a.submission?.fileUrl ?? null);
    setFileName(a.submission?.fileName ?? null);
    setDriveLink(a.submission?.driveLink ?? '');
    setTextAnswer(a.submission?.textAnswer ?? '');
    setSubmitError(null);
    setSchedDate(a.schedule?.scheduledDate || new Date().toISOString().slice(0, 10));
    setSchedTime(a.schedule?.scheduledTime || '19:00');
    setReminderType(a.schedule?.reminderType || 'one_hour_before_schedule');
    setSchedSavedMsg(null);
  };

  const handleWorkStatusChange = async (workStatus: 'not_started' | 'in_progress' | 'done_not_submitted') => {
    if (!selected) return;
    await apiRequest(`/api/student/assignments/${selected.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ workStatus }),
    });
    const refreshed = await apiRequest<{ assignment: StudentAssignment }>(
      `/api/student/assignments/${selected.id}`
    );
    setSelected(refreshed.assignment);
    setTeacherTasks((prev) =>
      prev.map((x) => (x.id === refreshed.assignment.id ? refreshed.assignment : x))
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setSubmitError(null);
    try {
      const res = await uploadFile(file);
      setFileUrl(res.fileUrl);
      setFileName(res.fileName);
    } catch (err: any) {
      setSubmitError(err.message || 'Gagal mengunggah file.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      await apiRequest(`/api/student/assignments/${selected.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          fileUrl,
          fileName,
          driveLink: driveLink.trim() || null,
          textAnswer: textAnswer.trim() || null,
        }),
      });
      const refreshed = await apiRequest<{ assignment: StudentAssignment }>(
        `/api/student/assignments/${selected.id}`
      );
      setSelected(refreshed.assignment);
      setSubmitOpen(false);
      await loadData();
    } catch (err: any) {
      setSubmitError(err.message || 'Gagal mengirim pengumpulan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingSched(true);
    setSchedSavedMsg(null);
    try {
      if (selected.schedule) {
        await apiRequest(`/api/student/schedules/${selected.schedule.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            scheduledDate: schedDate,
            scheduledTime: schedTime,
            reminderType,
          }),
        });
      } else {
        await apiRequest('/api/student/schedules', {
          method: 'POST',
          body: JSON.stringify({
            assignmentId: selected.id,
            scheduledDate: schedDate,
            scheduledTime: schedTime,
            reminderType,
          }),
        });
      }
      const refreshed = await apiRequest<{ assignment: StudentAssignment }>(
        `/api/student/assignments/${selected.id}`
      );
      setSelected(refreshed.assignment);
      setSchedSavedMsg('Jadwal pengerjaan dan pengingat tersimpan.');
      await loadData();
    } finally {
      setSavingSched(false);
    }
  };

  const handleCreatePersonalTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPt(true);
    try {
      await apiRequest('/api/student/personal-tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: ptTitle,
          subjectName: ptSubject || 'Pribadi',
          description: ptDesc,
          dueDate: ptDueDate,
          dueTime: ptDueTime,
          priority: ptPriority,
          extraNotes: ptNotes,
          scheduledDate: ptSchedDate || undefined,
          scheduledTime: ptSchedTime || undefined,
        }),
      });
      setPersonalModalOpen(false);
      setPtTitle('');
      setPtSubject('');
      setPtDesc('');
      setPtNotes('');
      setPtSchedDate('');
      setPtSchedTime('');
      await loadData();
    } finally {
      setSavingPt(false);
    }
  };

  const togglePersonalStatus = async (pt: PersonalTask) => {
    const next = pt.status === 'done' ? 'todo' : pt.status === 'todo' ? 'in_progress' : 'done';
    await apiRequest(`/api/student/personal-tasks/${pt.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    await loadData();
  };

  const deletePersonalTask = async (id: number) => {
    await apiRequest(`/api/student/personal-tasks/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const subjects = Array.from(new Set(teacherTasks.map((t) => t.subjectName)));

  const filteredTeacher = teacherTasks.filter((t) => {
    if (subjectFilter !== 'all' && t.subjectName !== subjectFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (
        !t.title.toLowerCase().includes(q) &&
        !t.subjectName.toLowerCase().includes(q) &&
        !t.teacherName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const filteredPersonal = personalTasks.filter((p) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!p.title.toLowerCase().includes(q) && !p.subjectName.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const isAlreadySubmitted = (status: WorkStatus) =>
    ['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision'].includes(status);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari tugas, mata pelajaran, atau guru..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="all">Semua Mapel</option>
            {subjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 bg-sky-50 dark:bg-slate-800 rounded-xl">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'teacher', label: 'Dari Guru' },
                { id: 'personal', label: 'Tugas Pribadi' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPersonalModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Tugas Pribadi</span>
        </button>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
      ) : (
        <div className="space-y-6">
          {/* Teacher Assignments Section */}
          {(tab === 'all' || tab === 'teacher') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Tugas dari Guru ({filteredTeacher.length})
                </h2>
                <span className="text-xs text-slate-500">Klik tugas untuk detail &amp; pengumpulan</span>
              </div>

              {filteredTeacher.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
                  Tidak ada tugas dari guru yang sesuai filter.
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTeacher.map((a) => {
                    const cd = getCountdownInfo(a.dueDate, a.dueTime);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => openAssignmentDetail(a)}
                        className="w-full text-left p-5 hover:bg-sky-50/40 dark:hover:bg-slate-800/40 transition-colors flex flex-col md:flex-row md:items-center md:justify-between gap-4 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-sky-700 dark:text-sky-300">
                              Tugas Guru · {a.subjectName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{a.teacherName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{a.classNames.join(', ')}</span>
                          </div>
                          <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                            {a.title}
                          </h3>
                          <div className="mt-2 flex flex-wrap items-center gap-4">
                            <StatusText status={a.workStatus} />
                            {a.feedback?.score !== null && a.feedback?.score !== undefined && (
                              <span className="text-xs font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                                Nilai: {a.feedback.score}/100
                              </span>
                            )}
                            {a.schedule && (
                              <span className="text-xs text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                                <CalendarClock className="h-3.5 w-3.5" />
                                <span>
                                  Dijadwalkan {formatIndonesianDate(a.schedule.scheduledDate)} {a.schedule.scheduledTime}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="md:text-right shrink-0">
                          <div
                            className={`font-mono-num text-xs font-bold ${
                              isAlreadySubmitted(a.workStatus)
                                ? 'text-sky-600 dark:text-sky-400'
                                : cd.urgency === 'overdue' || cd.urgency === 'urgent'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : cd.urgency === 'soon'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isAlreadySubmitted(a.workStatus) ? 'Terkumpul' : cd.label}
                          </div>
                          <div className="text-xs text-slate-500 font-mono-num mt-0.5">
                            Deadline: {formatIndonesianDate(a.dueDate)} {a.dueTime}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Personal Tasks Section (Visually distinct indigo surface) */}
          {(tab === 'all' || tab === 'personal') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Tugas Pribadi Siswa ({filteredPersonal.length})
                </h2>
                <span className="text-xs text-indigo-600 dark:text-indigo-400">
                  Hanya terlihat oleh Anda (tidak masuk rekap guru)
                </span>
              </div>

              {filteredPersonal.length === 0 ? (
                <div className="bg-indigo-50/40 dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
                  Belum ada tugas pribadi. Tambahkan tugas kelompok atau target belajar mandiri Anda.
                </div>
              ) : (
                <div className="bg-indigo-50/40 dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 rounded-2xl divide-y divide-indigo-100/80 dark:divide-slate-800">
                  {filteredPersonal.map((pt) => (
                    <div
                      key={pt.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-700 dark:text-indigo-300">
                          <span className="font-semibold">Tugas Pribadi · {pt.subjectName}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Prioritas:{' '}
                            {pt.priority === 'high' ? 'Tinggi' : pt.priority === 'medium' ? 'Sedang' : 'Rendah'}
                          </span>
                        </div>
                        <h3
                          className={`mt-1 font-display text-base font-bold ${
                            pt.status === 'done'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {pt.title}
                        </h3>
                        {pt.description && (
                          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{pt.description}</p>
                        )}
                        <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
                          Deadline: {formatIndonesianDate(pt.dueDate)} {pt.dueTime}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => togglePersonalStatus(pt)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            pt.status === 'done'
                              ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : pt.status === 'in_progress'
                                ? 'bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {pt.status === 'done'
                              ? 'Selesai'
                              : pt.status === 'in_progress'
                                ? 'Sedang dikerjakan'
                                : 'Tandai Progress'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePersonalTask(pt.id)}
                          aria-label="Hapus tugas pribadi"
                          className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Teacher Assignment Detail & Submission Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                  {selected.subjectName} · {selected.teacherName} · {selected.classNames.join(', ')}
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                  {selected.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {selected.revisionNote && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
                  <strong>Pembaruan dari Guru:</strong> {selected.revisionNote}
                </div>
              )}

              {/* Timing & Status Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-sky-50/50 dark:bg-slate-800/50 border border-sky-100 dark:border-slate-700 rounded-xl p-4 text-xs">
                <div>
                  <span className="text-slate-500 block">Tanggal Diberikan</span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {formatIndonesianDate(selected.givenDate)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Batas Pengumpulan</span>
                  <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                    {formatIndonesianDate(selected.dueDate)} {selected.dueTime} WIB
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Sisa Waktu</span>
                  <span className="font-mono-num font-bold text-sky-700 dark:text-sky-300">
                    {getCountdownInfo(selected.dueDate, selected.dueTime).label}
                  </span>
                </div>
              </div>

              {/* Instructions */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Instruksi Tugas
                </h4>
                <div className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selected.instructions || selected.description || 'Tidak ada instruksi tambahan.'}
                </div>
                {selected.extraNotes && (
                  <p className="mt-2 text-xs text-slate-500">Catatan: {selected.extraNotes}</p>
                )}
                <p className="mt-2 text-xs text-slate-500">
                  Format yang diperbolehkan: {selected.allowedFormats.map(getFormatLabel).join(', ')}
                </p>

                {selected.attachmentUrl && (
                  <a
                    href={selected.attachmentUrl}
                    download={selected.attachmentName || 'materi-tugas'}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Lampiran Guru: {selected.attachmentName || 'Lampiran'}</span>
                  </a>
                )}
              </div>

              {/* Progress Status Selector (Separated from actual submission!) */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block">Status Saat Ini</span>
                    <StatusText status={selected.workStatus} className="mt-1" />
                  </div>

                  {!isAlreadySubmitted(selected.workStatus) && (
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'not_started', label: 'Belum dikerjakan' },
                          { id: 'in_progress', label: 'Sedang dikerjakan' },
                          { id: 'done_not_submitted', label: 'Selesai (belum dikirim)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleWorkStatusChange(opt.id)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                            selected.workStatus === opt.id
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-200'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Teacher Feedback & Score */}
              {selected.feedback && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                      Umpan Balik Guru
                    </span>
                    {selected.feedback.score !== null && (
                      <span className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-300">
                        Nilai: {selected.feedback.score} / 100
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200">
                    {selected.feedback.comment || 'Sudah diperiksa oleh guru.'}
                  </p>
                </div>
              )}

              {/* Submission History & Submit Toggle */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pengumpulan Tugas ke Guru
                  </h4>
                  {(!isAlreadySubmitted(selected.workStatus) ||
                    selected.allowResubmission ||
                    selected.workStatus === 'needs_revision') && (
                    <button
                      type="button"
                      onClick={() => setSubmitOpen(!submitOpen)}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {isAlreadySubmitted(selected.workStatus)
                          ? 'Kirim Revisi Pengumpulan'
                          : 'Kumpulkan Tugas'}
                      </span>
                    </button>
                  )}
                </div>

                {selected.submission && isAlreadySubmitted(selected.workStatus) && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Bukti Pengumpulan Terakhir (Versi {selected.submission.version})
                      </span>
                      <span className="font-mono-num text-slate-500">
                        {formatIndonesianDateTime(selected.submission.submittedAt)}
                      </span>
                    </div>
                    {selected.submission.fileUrl && (
                      <a
                        href={selected.submission.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-sky-600 hover:underline font-medium"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{selected.submission.fileName || 'File Terlampir'}</span>
                      </a>
                    )}
                    {selected.submission.driveLink && (
                      <div>
                        <a
                          href={selected.submission.driveLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 hover:underline break-all"
                        >
                          <span>{selected.submission.driveLink}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    )}
                    {selected.submission.textAnswer && (
                      <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap pt-1">
                        {selected.submission.textAnswer}
                      </p>
                    )}

                    {selected.submission.history.length > 1 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                        <div className="inline-flex items-center gap-1 text-slate-500 mb-1">
                          <History className="h-3.5 w-3.5" />
                          <span>Riwayat versi:</span>
                        </div>
                        <div className="space-y-0.5 font-mono-num text-slate-500">
                          {selected.submission.history.map((h) => (
                            <div key={h.version}>
                              v{h.version} · {formatIndonesianDateTime(h.submittedAt)}{' '}
                              {h.isLate ? '(Terlambat)' : '(Tepat waktu)'}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Submission Form */}
                {submitOpen && (
                  <form
                    onSubmit={handleSubmitAssignment}
                    className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-slate-800/50 p-4 space-y-4"
                  >
                    {submitError && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                        {submitError}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        1. Unggah File dari Perangkat (PDF, Word, Gambar)
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-sky-50">
                          <FileUp className="h-4 w-4 text-sky-600" />
                          <span>{uploading ? 'Mengunggah...' : 'Pilih File Tugas'}</span>
                          <input type="file" onChange={handleFileUpload} className="hidden" />
                        </label>
                        {fileName && (
                          <span className="text-xs font-medium text-sky-700 dark:text-sky-300">
                            Siap dikirim: {fileName}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        2. Tautan Google Drive (Opsional)
                      </label>
                      <input
                        type="url"
                        value={driveLink}
                        onChange={(e) => setDriveLink(e.target.value)}
                        placeholder="https://drive.google.com/file/d/..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                      />
                    </div>

                    {selected.allowedFormats.includes('text') && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          3. Jawaban Tertulis / Catatan Pengumpulan
                        </label>
                        <textarea
                          rows={4}
                          value={textAnswer}
                          onChange={(e) => setTextAnswer(e.target.value)}
                          placeholder="Ketik jawaban Anda di sini jika diperlukan..."
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                        />
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSubmitOpen(false)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={submitting || uploading}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {submitting ? 'Mengirim...' : 'Kirim Pengumpulan'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Personal Work Schedule Form */}
              <form
                onSubmit={handleSaveSchedule}
                className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-indigo-600" />
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Jadwal Pengerjaan Pribadi &amp; Pengingat
                    </h4>
                  </div>
                  {selected.schedule && (
                    <span className="text-xs text-indigo-600 dark:text-indigo-400">
                      {getReminderLabel(selected.schedule.reminderType)}
                    </span>
                  )}
                </div>

                {schedSavedMsg && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                    {schedSavedMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="date"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono-num"
                  />
                  <input
                    type="time"
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono-num"
                  />
                  <select
                    value={reminderType}
                    onChange={(e) =>
                      setReminderType(
                        e.target.value as
                          | 'at_start'
                          | 'one_hour_before_schedule'
                          | 'one_day_before_deadline'
                          | 'one_hour_before_deadline'
                      )
                    }
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                  >
                    <option value="at_start">Saat jadwal dimulai</option>
                    <option value="one_hour_before_schedule">1 jam sebelum jadwal</option>
                    <option value="one_day_before_deadline">1 hari sebelum deadline</option>
                    <option value="one_hour_before_deadline">1 jam sebelum deadline</option>
                  </select>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingSched}
                    className="px-4 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 text-xs font-semibold cursor-pointer"
                  >
                    {savingSched ? 'Menyimpan...' : 'Simpan Jadwal Pengerjaan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Create Personal Task Modal */}
      {personalModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tambah Tugas Pribadi
              </h3>
              <button
                type="button"
                onClick={() => setPersonalModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePersonalTask} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Judul Tugas *
                </label>
                <input
                  type="text"
                  required
                  value={ptTitle}
                  onChange={(e) => setPtTitle(e.target.value)}
                  placeholder="Contoh: Presentasi Kelompok Sejarah"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    value={ptSubject}
                    onChange={(e) => setPtSubject(e.target.value)}
                    placeholder="Contoh: Sejarah"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Prioritas
                  </label>
                  <select
                    value={ptPriority}
                    onChange={(e) => setPtPriority(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="high">Tinggi</option>
                    <option value="medium">Sedang</option>
                    <option value="low">Rendah</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deskripsi
                </label>
                <textarea
                  rows={2}
                  value={ptDesc}
                  onChange={(e) => setPtDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Deadline Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={ptDueDate}
                    onChange={(e) => setPtDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jam Deadline
                  </label>
                  <input
                    type="time"
                    value={ptDueTime}
                    onChange={(e) => setPtDueTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jadwal Dikerjakan (Opsional)
                  </label>
                  <input
                    type="date"
                    value={ptSchedDate}
                    onChange={(e) => setPtSchedDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jam Pengerjaan
                  </label>
                  <input
                    type="time"
                    value={ptSchedTime}
                    onChange={(e) => setPtSchedTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Tambahan
                </label>
                <input
                  type="text"
                  value={ptNotes}
                  onChange={(e) => setPtNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPersonalModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPt}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingPt ? 'Menyimpan...' : 'Simpan Tugas Pribadi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
