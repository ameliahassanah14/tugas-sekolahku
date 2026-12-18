import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  FileUp,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  getFileTypeLabel,
  uploadFile,
} from '../../lib/api.ts';
import { formatIndonesianDate, getFormatLabel } from '../../lib/formatters.ts';
import { StatusText } from '../StatusText.tsx';
import { FilePreviewModal, PreviewFileTarget } from '../shared/FilePreviewModal.tsx';
import { ClassOption, SubjectOption, TeacherAssignment, WorkStatus } from '../../types.ts';

interface AssignmentRosterItem {
  studentId: number;
  fullName: string;
  studentNumber: string | null;
  className: string;
  submission: {
    id: number;
    workStatus: WorkStatus;
    submittedAt: string | null;
    isLate: boolean;
    version: number;
  } | null;
  feedback: {
    score: number | null;
    comment: string;
    status: string;
  } | null;
}

const FORMAT_OPTIONS = ['pdf', 'docx', 'image', 'gdrive', 'text'];

export const TeacherAssignments: React.FC<{
  openCreateSignal?: number;
}> = ({ openCreateSignal = 0 }) => {
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherAssignment | null>(null);
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState<number>(0);
  const [classIds, setClassIds] = useState<number[]>([]);
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [givenDate, setGivenDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10));
  const [dueTime, setDueTime] = useState('23:59');
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [allowedFormats, setAllowedFormats] = useState<string[]>(['pdf', 'image', 'gdrive', 'text']);
  const [extraNotes, setExtraNotes] = useState('');
  const [allowResubmission, setAllowResubmission] = useState(true);
  const [gradingEnabled, setGradingEnabled] = useState(true);
  const [revisionNote, setRevisionNote] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail Roster Modal
  const [detailAssignment, setDetailAssignment] = useState<TeacherAssignment | null>(null);
  const [roster, setRoster] = useState<AssignmentRosterItem[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<TeacherAssignment | null>(null);
  const [previewFile, setPreviewFile] = useState<PreviewFileTarget | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, mRes] = await Promise.all([
        apiRequest<{ assignments: TeacherAssignment[] }>('/api/teacher/assignments'),
        apiRequest<{ classes: ClassOption[]; subjects: SubjectOption[] }>('/api/teacher/meta'),
      ]);
      setAssignments(aRes.assignments);
      setClasses(mRes.classes);
      setSubjects(mRes.subjects);
      if (mRes.subjects.length > 0 && subjectId === 0) {
        setSubjectId(mRes.subjects[0].id);
      }
      if (mRes.classes.length > 0 && classIds.length === 0) {
        setClassIds([mRes.classes[0].id]);
      }
    } catch (err: any) {
      setError(err.message || 'Gagal memuat daftar tugas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (openCreateSignal > 0) {
      openCreateModal();
    }
  }, [openCreateSignal]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setSubjectId(subjects[0]?.id ?? 0);
    setClassIds(classes.length ? [classes[0].id] : []);
    setDescription('');
    setInstructions('');
    setGivenDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10));
    setDueTime('23:59');
    setAttachmentUrl(null);
    setAttachmentName(null);
    setAllowedFormats(['pdf', 'image', 'gdrive', 'text']);
    setExtraNotes('');
    setAllowResubmission(true);
    setGradingEnabled(true);
    setRevisionNote('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (a: TeacherAssignment) => {
    setEditing(a);
    setTitle(a.title);
    setSubjectId(a.subjectId);
    setClassIds(a.classIds);
    setDescription(a.description);
    setInstructions(a.instructions);
    setGivenDate(a.givenDate);
    setDueDate(a.dueDate);
    setDueTime(a.dueTime);
    setAttachmentUrl(a.attachmentUrl);
    setAttachmentName(a.attachmentName);
    setAllowedFormats(a.allowedFormats);
    setExtraNotes(a.extraNotes);
    setAllowResubmission(a.allowResubmission);
    setGradingEnabled(a.gradingEnabled);
    setRevisionNote(a.revisionNote || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setFormError(null);
    try {
      const res = await uploadFile(file);
      setAttachmentUrl(res.fileUrl);
      setAttachmentName(res.fileName);
    } catch (err: any) {
      setFormError(err.message || 'Gagal mengunggah file lampiran.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const saveAssignment = async (targetStatus: 'draft' | 'published') => {
    setFormError(null);
    if (!title.trim()) {
      setFormError('Judul tugas wajib diisi.');
      return;
    }
    if (!subjectId) {
      setFormError('Pilih mata pelajaran.');
      return;
    }
    if (classIds.length === 0) {
      setFormError('Pilih minimal satu kelas penerima.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title,
        subjectId,
        classIds,
        description,
        instructions,
        givenDate,
        dueDate,
        dueTime,
        attachmentUrl,
        attachmentName,
        allowedFormats,
        extraNotes,
        allowResubmission,
        gradingEnabled,
        status: targetStatus,
        revisionNote: editing ? revisionNote : undefined,
      };
      if (editing) {
        await apiRequest(`/api/teacher/assignments/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/teacher/assignments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan tugas.');
    } finally {
      setSaving(false);
    }
  };

  const openRosterDetail = async (a: TeacherAssignment) => {
    setDetailAssignment(a);
    setLoadingRoster(true);
    try {
      const res = await apiRequest<{ roster: AssignmentRosterItem[] }>(
        `/api/teacher/assignments/${a.id}/detail`
      );
      setRoster(res.roster);
    } catch {
      setRoster([]);
    } finally {
      setLoadingRoster(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    await apiRequest(`/api/teacher/assignments/${confirmDelete.id}`, {
      method: 'DELETE',
    });
    setConfirmDelete(null);
    await loadData();
  };

  const toggleClassId = (id: number) => {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleFormat = (fmt: string) => {
    setAllowedFormats((prev) =>
      prev.includes(fmt) ? prev.filter((x) => x !== fmt) : [...prev, fmt]
    );
  };

  const filtered = assignments.filter((a) => {
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (subjectFilter !== 'all' && String(a.subjectId) !== subjectFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (
        !a.title.toLowerCase().includes(q) &&
        !a.subjectName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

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
              placeholder="Cari judul tugas atau mata pelajaran..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="all">Semua Mata Pelajaran</option>
            {subjects.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 bg-sky-50 dark:bg-slate-800 rounded-xl">
            {(['all', 'published', 'draft'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab === 'all' ? 'Semua' : tab === 'published' ? 'Dipublikasikan' : 'Draft'}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Tugas</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Belum ada tugas yang sesuai filter Anda.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold cursor-pointer"
          >
            Buat Tugas Pertama
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((a) => (
            <div
              key={a.id}
              className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:bg-sky-50/30 dark:hover:bg-slate-800/30 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-sky-700 dark:text-sky-300">{a.subjectName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{a.classNames.join(', ') || 'Belum ada kelas'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{a.status === 'draft' ? 'Draft (Belum dipublikasikan)' : 'Dipublikasikan'}</span>
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                  {a.title}
                </h3>
                {a.description && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                    {a.description}
                  </p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  <span>Diberikan: {formatIndonesianDate(a.givenDate)}</span>
                  <span>Deadline: {formatIndonesianDate(a.dueDate)} {a.dueTime} WIB</span>
                  <span>
                    Pengumpulan: {a.submittedCount}/{a.totalStudents} siswa
                  </span>
                </div>
                {a.attachmentUrl && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewFile({
                          url: a.attachmentUrl!,
                          name: a.attachmentName || a.title,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate max-w-[240px]">
                        {a.attachmentName || 'Lihat Lampiran'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openRosterDetail(a)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Penerima ({a.totalStudents})</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(a)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(a)}
                  className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editing ? 'Edit Tugas' : 'Buat Tugas Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  1. Judul Tugas *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Latihan Soal Turunan Fungsi Aljabar"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    2. Mata Pelajaran *
                  </label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    3. Kelas Penerima *
                  </label>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {classes.map((c) => {
                      const active = classIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleClassId(c.id)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  4. Ringkasan Deskripsi Tugas
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ringkasan singkat tujuan tugas"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Instruksi Lengkap Tugas
                </label>
                <textarea
                  rows={4}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Tuliskan langkah pengerjaan yang jelas untuk siswa..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    5. Tanggal Pemberian
                  </label>
                  <input
                    type="date"
                    value={givenDate}
                    onChange={(e) => setGivenDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    6. Deadline Tanggal *
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    7. Jam Batas
                  </label>
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  8. Lampiran Materi / File Pendukung
                </label>
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer">
                      <FileUp className="h-4 w-4 text-sky-600" />
                      <span>{uploadingFile ? 'Mengunggah...' : 'Unggah File Materi (PDF/Word/Gambar)'}</span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.gif,.txt,.ppt,.pptx,.xls,.xlsx"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {attachmentUrl && attachmentName && (
                    <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 text-sky-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {attachmentName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {getFileTypeLabel(attachmentName, null)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewFile({ url: attachmentUrl, name: attachmentName })}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Lihat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadAuthenticatedFile(attachmentUrl, attachmentName)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Unduh</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachmentUrl(null);
                            setAttachmentName(null);
                          }}
                          className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  9. Format Pengumpulan yang Diperbolehkan
                </label>
                <div className="flex flex-wrap gap-2">
                  {FORMAT_OPTIONS.map((fmt) => {
                    const active = allowedFormats.includes(fmt);
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => toggleFormat(fmt)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {getFormatLabel(fmt)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  10. Keterangan Tambahan
                </label>
                <input
                  type="text"
                  value={extraNotes}
                  onChange={(e) => setExtraNotes(e.target.value)}
                  placeholder="Catatan penilaian atau ketentuan tambahan"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              {editing && editing.status === 'published' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Informasi Pembaruan untuk Siswa (Opsional)
                  </label>
                  <input
                    type="text"
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    placeholder="Contoh: Batas waktu diperpanjang 1 hari."
                    className="w-full px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 text-sm"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowResubmission}
                    onChange={(e) => setAllowResubmission(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span>Izinkan pengumpulan ulang / revisi</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gradingEnabled}
                    onChange={(e) => setGradingEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span>Aktifkan fitur penilaian angka</span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveAssignment('draft')}
                className="px-4 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs sm:text-sm font-semibold text-sky-700 dark:text-sky-200 cursor-pointer"
              >
                Simpan sebagai Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveAssignment('published')}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Publikasikan Tugas'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Penerima & Status Modal */}
      {detailAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Daftar Penerima: {detailAssignment.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detailAssignment.subjectName} · {detailAssignment.classNames.join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailAssignment(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {loadingRoster ? (
                <div className="py-8 text-center text-sm text-slate-500">Memuat daftar siswa...</div>
              ) : roster.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                  <Users className="h-6 w-6 text-slate-400" />
                  <span>Belum ada siswa terdaftar pada kelas penerima tugas ini.</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {roster.map((r) => {
                    const status: WorkStatus = r.submission?.workStatus ?? 'not_started';
                    const isSubmitted = ['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision'].includes(status);
                    return (
                      <div key={r.studentId} className="py-3 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {r.fullName}
                          </div>
                          <div className="text-xs text-slate-500 font-mono-num">
                            {r.className} · NIS {r.studentNumber || '-'}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {isSubmitted ? (
                            <div className="flex flex-col items-end gap-0.5">
                              <StatusText status={status} />
                              {r.feedback?.score !== null && r.feedback?.score !== undefined && (
                                <span className="text-xs font-mono-num font-semibold text-emerald-700 dark:text-emerald-300">
                                  Nilai: {r.feedback.score}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                              <Clock className="h-3.5 w-3.5" />
                              <span>Belum Mengumpulkan</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-6 py-3 bg-sky-50/50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Total penerima: {roster.length} siswa</span>
              </span>
              <button
                type="button"
                onClick={() => setDetailAssignment(null)}
                className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 font-medium cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Hapus Tugas Ini?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Tugas <strong>{confirmDelete.title}</strong> beserta daftar pengumpulannya akan dihapus permanen.
              {confirmDelete.status === 'published' &&
                ' Tugas ini sudah dipublikasikan ke siswa. Jika hanya ingin mengubah batas waktu atau instruksi, gunakan tombol Edit.'}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Ya, Hapus Tugas
              </button>
            </div>
          </div>
        </div>
      )}
      {/* File Preview Modal */}
      <FilePreviewModal
        file={previewFile}
        subtitle="Lampiran Materi / Soal Tugas"
        onClose={() => setPreviewFile(null)}
      />
    </div>
  );
};
