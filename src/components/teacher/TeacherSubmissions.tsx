import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  History,
  Search,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatIndonesianDateTime } from '../../lib/formatters.ts';
import { StatusText } from '../StatusText.tsx';
import {
  ClassOption,
  FeedbackRecord,
  SubjectOption,
  SubmissionHistoryItem,
  WorkStatus,
} from '../../types.ts';

interface TeacherSubmissionItem {
  id: number;
  assignmentId: number;
  assignmentTitle: string;
  subjectId: number;
  subjectName: string;
  gradingEnabled: boolean;
  studentId: number;
  studentName: string;
  studentNumber: string | null;
  classId: number | null;
  className: string;
  workStatus: WorkStatus;
  fileUrl: string | null;
  fileName: string | null;
  driveLink: string | null;
  textAnswer: string | null;
  version: number;
  history: SubmissionHistoryItem[];
  submittedAt: string | null;
  isLate: boolean;
  feedback: FeedbackRecord | null;
}

export const TeacherSubmissions: React.FC = () => {
  const [items, setItems] = useState<TeacherSubmissionItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchStudent, setSearchStudent] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  // Active review modal
  const [selected, setSelected] = useState<TeacherSubmissionItem | null>(null);
  const [reviewStatus, setReviewStatus] = useState<'reviewing' | 'reviewed' | 'needs_revision'>('reviewed');
  const [score, setScore] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, mRes] = await Promise.all([
        apiRequest<{ submissions: TeacherSubmissionItem[] }>('/api/teacher/submissions'),
        apiRequest<{ classes: ClassOption[]; subjects: SubjectOption[] }>('/api/teacher/meta'),
      ]);
      setItems(sRes.submissions);
      setClasses(mRes.classes);
      setSubjects(mRes.subjects);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openReview = (item: TeacherSubmissionItem) => {
    setSelected(item);
    setReviewStatus(
      item.workStatus === 'needs_revision'
        ? 'needs_revision'
        : item.workStatus === 'reviewing'
          ? 'reviewing'
          : 'reviewed'
    );
    setScore(
      item.feedback?.score !== null && item.feedback?.score !== undefined
        ? String(item.feedback.score)
        : ''
    );
    setComment(item.feedback?.comment || '');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await apiRequest(`/api/teacher/submissions/${selected.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status: reviewStatus,
          score: selected.gradingEnabled && score !== '' ? Number(score) : null,
          comment,
        }),
      });
      setSelected(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const filtered = items.filter((item) => {
    if (subjectFilter !== 'all' && String(item.subjectId) !== subjectFilter) return false;
    if (classFilter !== 'all' && String(item.classId) !== classFilter) return false;
    if (statusFilter !== 'all' && item.workStatus !== statusFilter) return false;
    if (dateFilter && item.submittedAt) {
      if (item.submittedAt.slice(0, 10) !== dateFilter) return false;
    } else if (dateFilter && !item.submittedAt) {
      return false;
    }
    if (searchStudent.trim()) {
      const q = searchStudent.toLowerCase();
      if (
        !item.studentName.toLowerCase().includes(q) &&
        !item.assignmentTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchStudent}
            onChange={(e) => setSearchStudent(e.target.value)}
            placeholder="Cari nama siswa atau tugas..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
          />
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
        >
          <option value="all">Semua Mapel</option>
          {subjects.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
        >
          <option value="all">Semua Kelas</option>
          {classes.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
        >
          <option value="all">Semua Status</option>
          <option value="submitted">Sudah dikumpulkan</option>
          <option value="late">Terlambat dikumpulkan</option>
          <option value="reviewing">Sedang diperiksa</option>
          <option value="reviewed">Sudah diperiksa</option>
          <option value="needs_revision">Perlu diperbaiki</option>
        </select>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-mono-num"
        />
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat daftar pengumpulan...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada pengumpulan siswa yang sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4">Nama Siswa</th>
                  <th className="py-3.5 px-4">Kelas</th>
                  <th className="py-3.5 px-4">Judul Tugas</th>
                  <th className="py-3.5 px-4">Waktu Pengumpulan</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Nilai</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                      {item.studentName}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {item.className}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">{item.assignmentTitle}</div>
                      <div className="text-xs text-slate-500">
                        {item.subjectName} · v{item.version}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatIndonesianDateTime(item.submittedAt)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText status={item.workStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                      {item.feedback?.score !== null && item.feedback?.score !== undefined
                        ? item.feedback.score
                        : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openReview(item)}
                        className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Periksa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Examination Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Pemeriksaan Tugas: {selected.studentName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selected.assignmentTitle} · {selected.className} · Versi {selected.version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveReview} className="p-6 overflow-y-auto space-y-5">
              {/* Submitted Artifacts */}
              <div className="rounded-xl bg-sky-50/50 dark:bg-slate-800/60 border border-sky-100 dark:border-slate-700 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Hasil Pekerjaan Siswa
                </div>

                {selected.fileUrl && (
                  <div className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-sky-600 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        {selected.fileName || 'Lampiran Tugas'}
                      </span>
                    </div>
                    <a
                      href={selected.fileUrl}
                      download={selected.fileName || 'tugas-siswa'}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh / Buka</span>
                    </a>
                  </div>
                )}

                {selected.driveLink && (
                  <a
                    href={selected.driveLink}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-50"
                  >
                    <span className="truncate">{selected.driveLink}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                )}

                {selected.textAnswer && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                    {selected.textAnswer}
                  </div>
                )}

                {selected.history && selected.history.length > 1 && (
                  <div className="pt-2 border-t border-sky-100 dark:border-slate-700">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      <History className="h-3.5 w-3.5" />
                      <span>Riwayat Pengumpulan ({selected.history.length} versi)</span>
                    </div>
                    <div className="space-y-1 text-xs text-slate-500">
                      {selected.history.map((h) => (
                        <div key={h.version} className="font-mono-num">
                          v{h.version} · {formatIndonesianDateTime(h.submittedAt)}{' '}
                          {h.isLate ? '(Terlambat)' : '(Tepat waktu)'}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Status & Score Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Status Pemeriksaan
                  </label>
                  <select
                    value={reviewStatus}
                    onChange={(e) =>
                      setReviewStatus(e.target.value as 'reviewing' | 'reviewed' | 'needs_revision')
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="reviewing">Sedang diperiksa</option>
                    <option value="reviewed">Sudah diperiksa</option>
                    <option value="needs_revision">Perlu diperbaiki</option>
                  </select>
                </div>

                {selected.gradingEnabled && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Nilai (0 - 100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={score}
                      onChange={(e) => setScore(e.target.value)}
                      placeholder="Contoh: 90"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Catatan / Umpan Balik untuk Siswa
                </label>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Berikan apresiasi atau bagian yang perlu diperbaiki siswa..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Hasil Pemeriksaan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
