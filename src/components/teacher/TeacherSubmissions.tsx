import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Search,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile, getFileTypeLabel } from '../../lib/api.ts';
import { formatIndonesianDate, formatIndonesianDateTime } from '../../lib/formatters.ts';
import { StatusText } from '../StatusText.tsx';
import { AuthImage } from '../shared/AuthImage.tsx';
import { FilePreviewModal, PreviewFileTarget } from '../shared/FilePreviewModal.tsx';
import {
  ClassOption,
  FeedbackRecord,
  SubjectOption,
  SubmissionAttachment,
  SubmissionHistoryItem,
  WorkStatus,
} from '../../types.ts';

function isPhotoAttachment(att: SubmissionAttachment): boolean {
  if (att.kind === 'photo') return true;
  if (att.mimeType && att.mimeType.toLowerCase().startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|heic|heif)(\?|$)/i.test(`${att.fileName} ${att.fileUrl}`);
}

function getEffectiveAttachments(
  sub?: {
    attachments?: SubmissionAttachment[];
    fileUrl?: string | null;
    fileName?: string | null;
  } | null
): SubmissionAttachment[] {
  if (!sub) return [];
  if (sub.attachments && sub.attachments.length > 0) return sub.attachments;
  if (sub.fileUrl) {
    return [
      {
        fileUrl: sub.fileUrl,
        fileName: sub.fileName || 'Lampiran Tugas',
        kind: /\.(png|jpe?g|webp|gif|heic|heif)(\?|$)/i.test(`${sub.fileName || ''} ${sub.fileUrl}`)
          ? 'photo'
          : 'document',
      },
    ];
  }
  return [];
}

function withDownloadFlag(url: string): string {
  if (!url.startsWith('/api/files/')) return url;
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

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
  attachments?: SubmissionAttachment[];
  driveLink: string | null;
  textAnswer: string | null;
  version: number;
  history: SubmissionHistoryItem[];
  submittedAt: string | null;
  isLate: boolean;
  feedback: FeedbackRecord | null;
}

interface NotSubmittedItem {
  assignmentId: number;
  assignmentTitle: string;
  subjectId: number;
  subjectName: string;
  dueDate: string;
  dueTime: string;
  studentId: number;
  studentName: string;
  studentNumber: string | null;
  classId: number;
  className: string;
  workStatus: 'not_started';
}

interface AssignmentSummary {
  assignmentId: number;
  title: string;
  subjectId: number;
  subjectName: string;
  dueDate: string;
  dueTime: string;
  classIds: number[];
  classNames: string[];
  totalStudents: number;
  submittedCount: number;
  notSubmittedCount: number;
  submittedStudents: {
    studentId: number;
    fullName: string;
    classId: number;
    className: string;
    workStatus: string;
    isLate: boolean;
  }[];
  notSubmittedStudents: {
    studentId: number;
    fullName: string;
    studentNumber: string | null;
    classId: number;
    className: string;
  }[];
}

export const TeacherSubmissions: React.FC = () => {
  const [items, setItems] = useState<TeacherSubmissionItem[]>([]);
  const [summaries, setSummaries] = useState<AssignmentSummary[]>([]);
  const [notSubmittedItems, setNotSubmittedItems] = useState<NotSubmittedItem[]>([]);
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
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [lightboxPhotos, setLightboxPhotos] = useState<SubmissionAttachment[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number>(0);
  const [previewDoc, setPreviewDoc] = useState<PreviewFileTarget | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, mRes] = await Promise.all([
        apiRequest<{
          submissions: TeacherSubmissionItem[];
          assignmentSummaries?: AssignmentSummary[];
          notSubmittedItems?: NotSubmittedItem[];
        }>('/api/teacher/submissions'),
        apiRequest<{ classes: ClassOption[]; subjects: SubjectOption[] }>('/api/teacher/meta'),
      ]);
      setItems(sRes.submissions);
      setSummaries(sRes.assignmentSummaries ?? []);
      setNotSubmittedItems(sRes.notSubmittedItems ?? []);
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
    setReviewError(null);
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
    setReviewError(null);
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
    } catch (err: any) {
      setReviewError(err?.message || 'Gagal menyimpan hasil pemeriksaan.');
    } finally {
      setSaving(false);
    }
  };

  const filteredSummaries = summaries
    .filter((sum) => {
      if (subjectFilter !== 'all' && String(sum.subjectId) !== subjectFilter) return false;
      if (classFilter !== 'all' && !sum.classIds.includes(Number(classFilter))) return false;
      if (searchStudent.trim()) {
        const q = searchStudent.toLowerCase();
        const matchesTitle = sum.title.toLowerCase().includes(q);
        const matchesSubmitted = sum.submittedStudents.some((s) => s.fullName.toLowerCase().includes(q));
        const matchesPending = sum.notSubmittedStudents.some((s) => s.fullName.toLowerCase().includes(q));
        if (!matchesTitle && !matchesSubmitted && !matchesPending) return false;
      }
      return true;
    })
    .map((sum) => {
      if (classFilter === 'all') return sum;
      const cid = Number(classFilter);
      const subStudents = sum.submittedStudents.filter((s) => s.classId === cid);
      const pendStudents = sum.notSubmittedStudents.filter((s) => s.classId === cid);
      return {
        ...sum,
        submittedStudents: subStudents,
        notSubmittedStudents: pendStudents,
        submittedCount: subStudents.length,
        notSubmittedCount: pendStudents.length,
        totalStudents: subStudents.length + pendStudents.length,
      };
    });

  const showOnlyPending = statusFilter === 'not_submitted';

  const filtered = items.filter((item) => {
    if (showOnlyPending) return false;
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

  const filteredPending = notSubmittedItems.filter((item) => {
    if (!showOnlyPending) return false;
    if (subjectFilter !== 'all' && String(item.subjectId) !== subjectFilter) return false;
    if (classFilter !== 'all' && String(item.classId) !== classFilter) return false;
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
          <option value="all">Semua Status (Sudah Mengumpulkan)</option>
          <option value="not_submitted">Belum mengumpulkan</option>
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

      {/* Ringkasan Sudah & Belum Mengumpulkan per Tugas */}
      {!loading && filteredSummaries.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Ringkasan Sudah &amp; Belum Mengumpulkan per Tugas
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pantau jumlah siswa yang sudah mengumpulkan beserta nama siswa yang belum mengumpulkan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredSummaries.map((sum) => (
              <div
                key={sum.assignmentId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-sky-50/30 dark:bg-slate-800/30 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-sky-700 dark:text-sky-300">
                      {sum.subjectName} · {sum.classNames.join(', ')}
                    </div>
                    <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      {sum.title}
                    </h4>
                  </div>
                  <div className="text-right shrink-0 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                    Deadline {formatIndonesianDate(sum.dueDate)}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/50 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="font-mono-num">
                        Sudah Mengumpulkan ({sum.submittedCount} orang)
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {sum.submittedStudents.length > 0
                        ? sum.submittedStudents
                            .map((s) => `${s.fullName} (${s.className})`)
                            .join(', ')
                        : 'Belum ada siswa yang mengumpulkan.'}
                    </p>
                  </div>

                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/50 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span className="font-mono-num">
                        Belum Mengumpulkan ({sum.notSubmittedCount} orang)
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {sum.notSubmittedStudents.length > 0
                        ? sum.notSubmittedStudents
                            .map((s) => `${s.fullName} (${s.className})`)
                            .join(', ')
                        : 'Semua siswa pada kelas terkait sudah mengumpulkan.'}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat daftar pengumpulan...</div>
        ) : showOnlyPending ? (
          filteredPending.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tidak ada siswa yang belum mengumpulkan untuk filter ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Nama Siswa</th>
                    <th className="py-3.5 px-4">Kelas</th>
                    <th className="py-3.5 px-4">Judul Tugas</th>
                    <th className="py-3.5 px-4">Batas Pengumpulan</th>
                    <th className="py-3.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredPending.map((item) => (
                    <tr
                      key={`${item.assignmentId}-${item.studentId}`}
                      className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {item.studentName}
                        {item.studentNumber && (
                          <div className="text-xs font-normal text-slate-500 font-mono-num">
                            NIS {item.studentNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {item.className}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {item.assignmentTitle}
                        </div>
                        <div className="text-xs text-slate-500">{item.subjectName}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatIndonesianDate(item.dueDate)} · {item.dueTime} WIB
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Belum mengumpulkan</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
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
              {reviewError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                  {reviewError}
                </div>
              )}
              {/* Submitted Artifacts */}
              {(() => {
                const allAtts = getEffectiveAttachments(selected);
                const photoAtts = allAtts.filter(isPhotoAttachment);
                const docAtts = allAtts.filter((att) => !isPhotoAttachment(att));
                const validExternalLink =
                  selected.driveLink &&
                  !/^https?:\/\/drive\.google\.com\/file\/d\/(demo-|amelia-)/i.test(
                    selected.driveLink.trim()
                  )
                    ? selected.driveLink
                    : null;

                return (
                  <div className="rounded-xl bg-sky-50/50 dark:bg-slate-800/60 border border-sky-100 dark:border-slate-700 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Hasil Pekerjaan Siswa
                      </div>
                      {allAtts.length > 0 && (
                        <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          {photoAtts.length > 0 ? `${photoAtts.length} foto` : ''}
                          {photoAtts.length > 0 && docAtts.length > 0 ? ' · ' : ''}
                          {docAtts.length > 0 ? `${docAtts.length} dokumen` : ''}
                        </span>
                      )}
                    </div>

                    {photoAtts.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                          <ImageIcon className="h-3.5 w-3.5 text-sky-600" />
                          <span>Foto Hasil Pengerjaan ({photoAtts.length})</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {photoAtts.map((photo, idx) => (
                            <div
                              key={`${photo.fileUrl}-${idx}`}
                              className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setLightboxPhotos(photoAtts);
                                  setLightboxIndex(idx);
                                }}
                                className="group relative block w-full bg-slate-100 dark:bg-slate-950 cursor-pointer text-left"
                              >
                                <AuthImage
                                  src={photo.fileUrl}
                                  alt={photo.fileName}
                                  className="w-full h-44 object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                                />
                                <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-[11px] font-medium inline-flex items-center gap-1">
                                  <Eye className="h-3 w-3" />
                                  <span>Perbesar</span>
                                </span>
                              </button>
                              <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
                                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                                  {photo.fileName}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => downloadAuthenticatedFile(photo.fileUrl, photo.fileName)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>Unduh</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {docAtts.length > 0 && (
                      <div className="space-y-2">
                        {docAtts.map((doc, idx) => (
                          <div
                            key={`${doc.fileUrl}-${idx}`}
                            className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-4 w-4 text-sky-600 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {doc.fileName || 'Lampiran Tugas'}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {getFileTypeLabel(doc.fileName, doc.mimeType)}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    url: doc.fileUrl,
                                    name: doc.fileName || 'Lampiran Tugas',
                                    mimeType: doc.mimeType,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Buka</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadAuthenticatedFile(doc.fileUrl, doc.fileName || 'tugas-siswa')
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Unduh</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {validExternalLink && (
                      <a
                        href={validExternalLink}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-800"
                      >
                        <span className="truncate">{validExternalLink}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    )}

                    {selected.textAnswer && (
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                        {selected.textAnswer}
                      </div>
                    )}

                    {allAtts.length === 0 && !validExternalLink && !selected.textAnswer && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Siswa belum melampirkan file, foto, atau jawaban tertulis.
                      </p>
                    )}

                    {selected.history && selected.history.length > 1 && (
                      <div className="pt-2 border-t border-sky-100 dark:border-slate-700">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                          <History className="h-3.5 w-3.5" />
                          <span>Riwayat Pengumpulan ({selected.history.length} versi)</span>
                        </div>
                        <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                          {selected.history.map((h) => (
                            <div key={h.version} className="font-mono-num">
                              v{h.version} · {formatIndonesianDateTime(h.submittedAt)}{' '}
                              {h.isLate ? '(Terlambat)' : '(Tepat waktu)'}
                              {h.attachments && h.attachments.length > 0
                                ? ` · ${h.attachments.length} lampiran`
                                : h.fileName
                                  ? ` · ${h.fileName}`
                                  : ''}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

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

      {/* Fullscreen Photo Lightbox */}
      {lightboxPhotos.length > 0 && lightboxPhotos[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhotos([])}
        >
          <div
            className="max-w-4xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate block">
                  {lightboxPhotos[lightboxIndex].fileName}
                </span>
                {lightboxPhotos.length > 1 && (
                  <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                    Foto {lightboxIndex + 1} dari {lightboxPhotos.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {lightboxPhotos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxIndex((i) => (i - 1 + lightboxPhotos.length) % lightboxPhotos.length)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxIndex((i) => (i + 1) % lightboxPhotos.length)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Berikutnya
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(
                      lightboxPhotos[lightboxIndex].fileUrl,
                      lightboxPhotos[lightboxIndex].fileName
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxPhotos([])}
                  aria-label="Tutup pratinjau foto"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto p-2">
              <AuthImage
                src={lightboxPhotos[lightboxIndex].fileUrl}
                alt={lightboxPhotos[lightboxIndex].fileName}
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Document / PDF Preview Modal */}
      <FilePreviewModal
        file={previewDoc}
        subtitle={`Hasil Pekerjaan: ${selected?.studentName || 'Siswa'}`}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
};
