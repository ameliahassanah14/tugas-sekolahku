import React, { useEffect, useState } from 'react';
import {
  BookOpenCheck,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Edit3,
  GraduationCap,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatIndonesianDate } from '../../lib/formatters.ts';
import { ClassOption, SchoolInfo, SubjectOption, UserRole } from '../../types.ts';

interface AdminUserRow {
  id: number;
  fullName: string;
  username: string;
  email: string;
  role: UserRole;
  studentNumber: string | null;
  schoolId: number | null;
  createdAt: string;
  classes: ClassOption[];
  teachingSubjects: {
    subjectId: number;
    subjectName: string;
    classId: number;
    className: string;
  }[];
}

interface AdminAssignmentRow {
  id: number;
  title: string;
  status: 'draft' | 'published';
  dueDate: string;
  dueTime: string;
  givenDate: string;
  teacherId: number;
  subjectId: number;
  teacherName: string;
  subjectName: string;
  classNames: string[];
  submissionsCount: number;
}

interface AdminOverviewData {
  school: SchoolInfo | null;
  stats: {
    teachers: number;
    students: number;
    classes: number;
    subjects: number;
    assignments: number;
    submissions: number;
  };
  classes: ClassOption[];
  subjects: SubjectOption[];
  users: AdminUserRow[];
  assignments: AdminAssignmentRow[];
}

type ManageSection = 'users' | 'academics' | 'assignments' | 'school';

export const AdminPortal: React.FC = () => {
  const [section, setSection] = useState<ManageSection>('users');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // School edit state
  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [schoolAddress, setSchoolAddress] = useState('');
  const [savingSchool, setSavingSchool] = useState(false);

  // Users filter & modal state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'teacher' | 'student'>('all');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [uFullName, setUFullName] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uRole, setURole] = useState<'teacher' | 'student'>('student');
  const [uStudentNumber, setUStudentNumber] = useState('');
  const [uClassId, setUClassId] = useState<number | ''>('');
  const [uSubjectId, setUSubjectId] = useState<number | ''>('');
  const [savingUser, setSavingUser] = useState(false);

  // Classes & Subjects modals/forms
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassOption | null>(null);
  const [cName, setCName] = useState('');
  const [cGrade, setCGrade] = useState('');
  const [cYear, setCYear] = useState('2026/2027');
  const [savingClass, setSavingClass] = useState(false);

  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectOption | null>(null);
  const [sName, setSName] = useState('');
  const [sCode, setSCode] = useState('');
  const [savingSubject, setSavingSubject] = useState(false);

  // Assignments filter & edit modal
  const [assignSearch, setAssignSearch] = useState('');
  const [editingAssign, setEditingAssign] = useState<AdminAssignmentRow | null>(null);
  const [aTitle, setATitle] = useState('');
  const [aDueDate, setADueDate] = useState('');
  const [aDueTime, setADueTime] = useState('23:59');
  const [aStatus, setAStatus] = useState<'draft' | 'published'>('published');
  const [savingAssign, setSavingAssign] = useState(false);

  // Delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'user' | 'class' | 'subject' | 'assignment';
    id: number;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text });
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const loadOverview = async () => {
    try {
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview');
      setData(res);
      if (res.school) {
        setSchoolName(res.school.name || '');
        setSchoolCode(res.school.code || '');
        setSchoolAddress(res.school.address || '');
      }
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal memuat data sekolah.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchool(true);
    try {
      await apiRequest('/api/admin/school', {
        method: 'PATCH',
        body: JSON.stringify({
          id: data?.school?.id,
          name: schoolName,
          code: schoolCode,
          address: schoolAddress,
        }),
      });
      await loadOverview();
      showNotice('ok', 'Identitas sekolah berhasil diperbarui.');
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal menyimpan data sekolah.');
    } finally {
      setSavingSchool(false);
    }
  };

  const openCreateUser = () => {
    setEditingUser(null);
    setUFullName('');
    setUUsername('');
    setUPassword('12345');
    setURole('student');
    setUStudentNumber('');
    setUClassId(data?.classes[0]?.id ?? '');
    setUSubjectId(data?.subjects[0]?.id ?? '');
    setUserModalOpen(true);
  };

  const openEditUser = (u: AdminUserRow) => {
    setEditingUser(u);
    setUFullName(u.fullName);
    setUUsername(u.username);
    setUPassword('');
    setURole(u.role === 'student' ? 'student' : 'teacher');
    setUStudentNumber(u.studentNumber || '');
    const initialClassId =
      u.role === 'student'
        ? u.classes[0]?.id ?? ''
        : u.teachingSubjects[0]?.classId ?? data?.classes[0]?.id ?? '';
    const initialSubjectId = u.teachingSubjects[0]?.subjectId ?? data?.subjects[0]?.id ?? '';
    setUClassId(initialClassId);
    setUSubjectId(initialSubjectId);
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      const payload = {
        fullName: uFullName,
        username: uUsername,
        password: uPassword || undefined,
        role: uRole,
        studentNumber: uRole === 'student' ? uStudentNumber : undefined,
        classId: uClassId ? Number(uClassId) : undefined,
        subjectId: uRole === 'teacher' && uSubjectId ? Number(uSubjectId) : undefined,
      };
      if (editingUser) {
        await apiRequest(`/api/admin/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showNotice('ok', `Akun ${uFullName} berhasil diperbarui.`);
      } else {
        await apiRequest('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showNotice('ok', `Akun baru ${uFullName} berhasil ditambahkan.`);
      }
      setUserModalOpen(false);
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal menyimpan data pengguna.');
    } finally {
      setSavingUser(false);
    }
  };

  const openCreateClass = () => {
    setEditingClass(null);
    setCName('');
    setCGrade('XI');
    setCYear('2026/2027');
    setClassModalOpen(true);
  };

  const openEditClass = (cls: ClassOption) => {
    setEditingClass(cls);
    setCName(cls.name);
    setCGrade(cls.gradeLevel);
    setCYear(cls.academicYear || '2026/2027');
    setClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingClass(true);
    try {
      if (editingClass) {
        await apiRequest(`/api/admin/classes/${editingClass.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: cName, gradeLevel: cGrade, academicYear: cYear }),
        });
        showNotice('ok', `Kelas ${cName} diperbarui.`);
      } else {
        await apiRequest('/api/admin/classes', {
          method: 'POST',
          body: JSON.stringify({ name: cName, gradeLevel: cGrade, academicYear: cYear }),
        });
        showNotice('ok', `Kelas ${cName} ditambahkan.`);
      }
      setClassModalOpen(false);
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal menyimpan kelas.');
    } finally {
      setSavingClass(false);
    }
  };

  const openCreateSubject = () => {
    setEditingSubject(null);
    setSName('');
    setSCode('');
    setSubjectModalOpen(true);
  };

  const openEditSubject = (subj: SubjectOption) => {
    setEditingSubject(subj);
    setSName(subj.name);
    setSCode(subj.code);
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSubject(true);
    try {
      if (editingSubject) {
        await apiRequest(`/api/admin/subjects/${editingSubject.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: sName, code: sCode }),
        });
        showNotice('ok', `Mata pelajaran ${sName} diperbarui.`);
      } else {
        await apiRequest('/api/admin/subjects', {
          method: 'POST',
          body: JSON.stringify({ name: sName, code: sCode }),
        });
        showNotice('ok', `Mata pelajaran ${sName} ditambahkan.`);
      }
      setSubjectModalOpen(false);
      await loadOverview();
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal menyimpan mata pelajaran.');
    } finally {
      setSavingSubject(false);
    }
  };

  const openEditAssignment = (a: AdminAssignmentRow) => {
    setEditingAssign(a);
    setATitle(a.title);
    setADueDate(a.dueDate);
    setADueTime(a.dueTime || '23:59');
    setAStatus(a.status);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssign) return;
    setSavingAssign(true);
    try {
      await apiRequest(`/api/admin/assignments/${editingAssign.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: aTitle,
          dueDate: aDueDate,
          dueTime: aDueTime,
          status: aStatus,
        }),
      });
      setEditingAssign(null);
      await loadOverview();
      showNotice('ok', 'Data tugas berhasil diperbarui.');
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal memperbarui tugas.');
    } finally {
      setSavingAssign(false);
    }
  };

  const handleToggleAssignmentStatus = async (a: AdminAssignmentRow) => {
    try {
      const nextStatus = a.status === 'published' ? 'draft' : 'published';
      await apiRequest(`/api/admin/assignments/${a.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadOverview();
      showNotice(
        'ok',
        `Status "${a.title}" diubah menjadi ${nextStatus === 'published' ? 'Dipublikasikan' : 'Draf'}.`
      );
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal mengubah status tugas.');
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const urlMap = {
        user: `/api/admin/users/${confirmDelete.id}`,
        class: `/api/admin/classes/${confirmDelete.id}`,
        subject: `/api/admin/subjects/${confirmDelete.id}`,
        assignment: `/api/admin/assignments/${confirmDelete.id}`,
      };
      await apiRequest(urlMap[confirmDelete.kind], { method: 'DELETE' });
      setConfirmDelete(null);
      await loadOverview();
      showNotice('ok', `"${confirmDelete.label}" berhasil dihapus.`);
    } catch (err: any) {
      showNotice('err', err.message || 'Gagal menghapus data.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Memuat data sekolah...
      </div>
    );
  }

  const filteredUsers = data.users.filter((u) => {
    const normalizedRole = u.role === 'student' ? 'student' : 'teacher';
    if (userRoleFilter !== 'all' && normalizedRole !== userRoleFilter) return false;
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.studentNumber || '').toLowerCase().includes(q)
    );
  });

  const filteredAssignments = data.assignments.filter((a) => {
    if (!assignSearch.trim()) return true;
    const q = assignSearch.trim().toLowerCase();
    return (
      a.title.toLowerCase().includes(q) ||
      a.teacherName.toLowerCase().includes(q) ||
      a.subjectName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[
          { label: 'Total Guru', val: data.stats.teachers, icon: Users, color: 'text-sky-600' },
          { label: 'Total Siswa', val: data.stats.students, icon: GraduationCap, color: 'text-indigo-600' },
          { label: 'Jumlah Kelas', val: data.stats.classes, icon: Building2, color: 'text-emerald-600' },
          { label: 'Mata Pelajaran', val: data.stats.subjects, icon: BookOpenCheck, color: 'text-amber-600' },
          { label: 'Semua Tugas', val: data.stats.assignments, icon: ClipboardList, color: 'text-sky-700' },
          { label: 'Pengumpulan', val: data.stats.submissions, icon: ClipboardCheck, color: 'text-emerald-700' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {item.label}
                </span>
                <Icon className={`h-4 w-4 ${item.color}`} />
              </div>
              <div className="mt-2 font-display text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
                {item.val}
              </div>
            </div>
          );
        })}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl w-fit">
        {(
          [
            { id: 'users', label: 'Guru & Siswa' },
            { id: 'academics', label: 'Kelas & Mapel' },
            { id: 'assignments', label: 'Semua Tugas' },
            { id: 'school', label: 'Identitas Sekolah' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              section === tab.id
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: GURU & SISWA */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama, username, atau NIS..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'teacher', label: 'Guru' },
                    { id: 'student', label: 'Siswa' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setUserRoleFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      userRoleFilter === tab.id
                        ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4" />
              <span>Tambah Pengguna</span>
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Nama Lengkap</th>
                    <th className="py-3.5 px-4">Username</th>
                    <th className="py-3.5 px-4">Peran</th>
                    <th className="py-3.5 px-4">Kelas / Mapel / NIS</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                        Tidak ada pengguna yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr
                        key={u.id}
                        className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                          {u.fullName}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                          @{u.username}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold ${
                              u.role === 'student'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-sky-600 dark:text-sky-400'
                            }`}
                          >
                            {u.role === 'student' ? 'Siswa' : 'Guru'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {u.role === 'student' ? (
                            <span>
                              {u.classes.map((c) => c.name).join(', ') || 'Belum ada kelas'} · NIS{' '}
                              <span className="font-mono-num">{u.studentNumber || '-'}</span>
                            </span>
                          ) : (
                            <span>
                              {u.teachingSubjects.length > 0
                                ? u.teachingSubjects
                                    .map((t) => `${t.subjectName} (${t.className})`)
                                    .join(', ')
                                : 'Semua mata pelajaran sekolah'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditUser(u)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  kind: 'user',
                                  id: u.id,
                                  label: u.fullName,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: KELAS & MATA PELAJARAN */}
      {section === 'academics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Daftar Kelas ({data.classes.length})
                </h3>
                <p className="text-xs text-slate-500">Tambah atau ubah kelas penerima tugas.</p>
              </div>
              <button
                type="button"
                onClick={openCreateClass}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Kelas</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.classes.map((cls) => (
                <div
                  key={cls.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-sky-50/40 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {cls.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Tingkat {cls.gradeLevel} · Tahun Ajaran {cls.academicYear}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditClass(cls)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                      aria-label={`Edit ${cls.name}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ kind: 'class', id: cls.id, label: cls.name })
                      }
                      className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer"
                      aria-label={`Hapus ${cls.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Daftar Mata Pelajaran ({data.subjects.length})
                </h3>
                <p className="text-xs text-slate-500">Kelola mata pelajaran yang diajarkan.</p>
              </div>
              <button
                type="button"
                onClick={openCreateSubject}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Mapel</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.subjects.map((subj) => (
                <div
                  key={subj.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-sky-50/40 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {subj.name}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-num">Kode: {subj.code}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSubject(subj)}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                      aria-label={`Edit ${subj.name}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({ kind: 'subject', id: subj.id, label: subj.name })
                      }
                      className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer"
                      aria-label={`Hapus ${subj.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: SEMUA TUGAS */}
      {section === 'assignments' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Semua Tugas Sekolah ({data.assignments.length})
              </h3>
              <p className="text-xs text-slate-500">
                Ubah judul, tenggat waktu, status terbit, atau hapus tugas.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={assignSearch}
                onChange={(e) => setAssignSearch(e.target.value)}
                placeholder="Cari tugas, guru, atau mapel..."
                className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Judul Tugas</th>
                    <th className="py-3.5 px-4">Guru &amp; Mapel</th>
                    <th className="py-3.5 px-4">Kelas</th>
                    <th className="py-3.5 px-4">Deadline</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredAssignments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                        Belum ada tugas yang cocok.
                      </td>
                    </tr>
                  ) : (
                    filteredAssignments.map((a) => (
                      <tr
                        key={a.id}
                        className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {a.title}
                          </div>
                          <div className="text-xs text-slate-500 font-mono-num">
                            {a.submissionsCount} pengumpulan masuk
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {a.teacherName}
                          </div>
                          <div>{a.subjectName}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {a.classNames.join(', ') || '-'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono-num whitespace-nowrap">
                          {formatIndonesianDate(a.dueDate)} · {a.dueTime}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleAssignmentStatus(a)}
                            className={`text-xs font-semibold cursor-pointer hover:underline ${
                              a.status === 'published'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {a.status === 'published' ? 'Dipublikasikan' : 'Draf'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditAssignment(a)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  kind: 'assignment',
                                  id: a.id,
                                  label: a.title,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: IDENTITAS SEKOLAH */}
      {section === 'school' && (
        <form
          onSubmit={handleSaveSchool}
          className="max-w-3xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Identitas Sekolah
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ubah nama, kode, dan alamat sekolah yang tampil pada seluruh portal guru dan siswa.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Sekolah
              </label>
              <input
                type="text"
                required
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Kode Sekolah
              </label>
              <input
                type="text"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Alamat Sekolah
              </label>
              <input
                type="text"
                value={schoolAddress}
                onChange={(e) => setSchoolAddress(e.target.value)}
                placeholder="Alamat lengkap sekolah"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingSchool}
              className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {savingSchool ? 'Menyimpan...' : 'Simpan Data Sekolah'}
            </button>
          </div>
        </form>
      )}

      {/* MODAL: ADD/EDIT USER */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUser}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {editingUser ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    placeholder="Otomatis jika kosong"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Peran *
                  </label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as 'teacher' | 'student')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="student">Siswa</option>
                    <option value="teacher">Guru</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {editingUser ? 'Password Baru (kosongkan jika tetap)' : 'Password *'}
                </label>
                <input
                  type="text"
                  required={!editingUser}
                  minLength={editingUser ? undefined : 5}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  placeholder={editingUser ? 'Isi minimal 5 karakter untuk reset' : 'Minimal 5 karakter'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              {uRole === 'student' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Kelas
                    </label>
                    <select
                      value={uClassId}
                      onChange={(e) => setUClassId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      <option value="">-- Pilih Kelas --</option>
                      {data.classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      NIS
                    </label>
                    <input
                      type="text"
                      value={uStudentNumber}
                      onChange={(e) => setUStudentNumber(e.target.value)}
                      placeholder="20261108"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                    />
                  </div>
                </div>
              )}

              {uRole === 'teacher' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Mata Pelajaran
                    </label>
                    <select
                      value={uSubjectId}
                      onChange={(e) => setUSubjectId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      <option value="">-- Pilih Mapel --</option>
                      {data.subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Kelas Binaan
                    </label>
                    <select
                      value={uClassId}
                      onChange={(e) => setUClassId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      <option value="">-- Pilih Kelas --</option>
                      {data.classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {savingUser ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD/EDIT CLASS */}
      {classModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveClass}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {editingClass ? 'Edit Kelas' : 'Tambah Kelas'}
              </h3>
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Kelas *
                </label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Contoh: XI IPA 2"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tingkat
                  </label>
                  <input
                    type="text"
                    value={cGrade}
                    onChange={(e) => setCGrade(e.target.value)}
                    placeholder="XI"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tahun Ajaran
                  </label>
                  <input
                    type="text"
                    value={cYear}
                    onChange={(e) => setCYear(e.target.value)}
                    placeholder="2026/2027"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingClass}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {savingClass ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD/EDIT SUBJECT */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSubject}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {editingSubject ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
              </h3>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Mata Pelajaran *
                </label>
                <input
                  type="text"
                  required
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="Contoh: Bahasa Indonesia"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kode Singkat
                </label>
                <input
                  type="text"
                  value={sCode}
                  onChange={(e) => setSCode(e.target.value)}
                  placeholder="Contoh: BIND"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num uppercase"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingSubject}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {savingSubject ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDIT ASSIGNMENT */}
      {editingAssign && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAssignment}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Edit Tugas Sekolah
              </h3>
              <button
                type="button"
                onClick={() => setEditingAssign(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Judul Tugas
                </label>
                <input
                  type="text"
                  required
                  value={aTitle}
                  onChange={(e) => setATitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Deadline
                  </label>
                  <input
                    type="date"
                    required
                    value={aDueDate}
                    onChange={(e) => setADueDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jam Deadline
                  </label>
                  <input
                    type="time"
                    required
                    value={aDueTime}
                    onChange={(e) => setADueTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status Terbit
                </label>
                <select
                  value={aStatus}
                  onChange={(e) => setAStatus(e.target.value as 'draft' | 'published')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="published">Dipublikasikan (Aktif untuk Siswa)</option>
                  <option value="draft">Draf (Disembunyikan)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAssign(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingAssign}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
              >
                {savingAssign ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: DELETE CONFIRMATION */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Konfirmasi Hapus
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Apakah Anda yakin ingin menghapus <strong>{confirmDelete.label}</strong>? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={executeDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
