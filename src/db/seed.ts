import { count } from 'drizzle-orm';
import { createPool, db } from './index.ts';
import {
  schools,
  users,
  classes,
  subjects,
  classMembers,
  teacherSubjects,
  assignments,
  assignmentRecipients,
  submissions,
  submissionFeedback,
  personalTasks,
  workSchedules,
  notes,
  notifications,
} from './schema.ts';
import { hashPassword } from '../lib/auth-crypto.ts';

let seedPromise: Promise<void> | null = null;

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function ensureSchemaTables(): Promise<void> {
  const pool = createPool();
  const regCheck = await pool.query<{
    schools_tbl: string | null;
    files_tbl: string | null;
  }>(
    `SELECT to_regclass('public.schools') AS schools_tbl, to_regclass('public.uploaded_files') AS files_tbl`
  );
  const row = regCheck.rows[0];
  if (row?.schools_tbl && row?.files_tbl) {
    return;
  }

  try {
    await pool.query(`
    CREATE TABLE IF NOT EXISTS schools (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      address TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      school_id INTEGER REFERENCES schools(id),
      student_number TEXT,
      avatar_url TEXT,
      dark_mode BOOLEAN DEFAULT FALSE NOT NULL,
      notify_browser BOOLEAN DEFAULT TRUE NOT NULL,
      notify_before_hours INTEGER DEFAULT 24 NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classes (
      id SERIAL PRIMARY KEY,
      school_id INTEGER REFERENCES schools(id) NOT NULL,
      name TEXT NOT NULL,
      grade_level TEXT NOT NULL,
      academic_year TEXT DEFAULT '2026/2027' NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id SERIAL PRIMARY KEY,
      school_id INTEGER REFERENCES schools(id) NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      color_token TEXT DEFAULT 'sky' NOT NULL
    );

    CREATE TABLE IF NOT EXISTS class_members (
      id SERIAL PRIMARY KEY,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      student_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      joined_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS class_members_unique ON class_members (class_id, student_id);

    CREATE TABLE IF NOT EXISTS teacher_subjects (
      id SERIAL PRIMARY KEY,
      teacher_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE NOT NULL,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS teacher_subjects_unique ON teacher_subjects (teacher_id, subject_id, class_id);

    CREATE TABLE IF NOT EXISTS assignments (
      id SERIAL PRIMARY KEY,
      teacher_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '' NOT NULL,
      instructions TEXT DEFAULT '' NOT NULL,
      given_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      due_time TEXT DEFAULT '23:59' NOT NULL,
      attachment_url TEXT,
      attachment_name TEXT,
      allowed_formats JSONB DEFAULT '["pdf","image","gdrive","text"]'::jsonb NOT NULL,
      extra_notes TEXT DEFAULT '' NOT NULL,
      allow_resubmission BOOLEAN DEFAULT TRUE NOT NULL,
      grading_enabled BOOLEAN DEFAULT TRUE NOT NULL,
      status TEXT DEFAULT 'published' NOT NULL,
      revision_note TEXT,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignment_recipients (
      id SERIAL PRIMARY KEY,
      assignment_id INTEGER REFERENCES assignments(id) ON DELETE CASCADE NOT NULL,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      student_id INTEGER REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id SERIAL PRIMARY KEY,
      assignment_id INTEGER REFERENCES assignments(id) ON DELETE CASCADE NOT NULL,
      student_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      work_status TEXT DEFAULT 'not_started' NOT NULL,
      file_url TEXT,
      file_name TEXT,
      drive_link TEXT,
      text_answer TEXT,
      version INTEGER DEFAULT 0 NOT NULL,
      history JSONB DEFAULT '[]'::jsonb NOT NULL,
      submitted_at TIMESTAMP,
      is_late BOOLEAN DEFAULT FALSE NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS submissions_assignment_student_unique ON submissions (assignment_id, student_id);

    CREATE TABLE IF NOT EXISTS submission_feedback (
      id SERIAL PRIMARY KEY,
      submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE NOT NULL UNIQUE,
      teacher_id INTEGER REFERENCES users(id) NOT NULL,
      score INTEGER,
      comment TEXT DEFAULT '' NOT NULL,
      status TEXT DEFAULT 'reviewed' NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personal_tasks (
      id SERIAL PRIMARY KEY,
      student_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      subject_name TEXT DEFAULT '' NOT NULL,
      description TEXT DEFAULT '' NOT NULL,
      due_date TEXT NOT NULL,
      due_time TEXT DEFAULT '23:59' NOT NULL,
      priority TEXT DEFAULT 'medium' NOT NULL,
      status TEXT DEFAULT 'todo' NOT NULL,
      extra_notes TEXT DEFAULT '' NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS work_schedules (
      id SERIAL PRIMARY KEY,
      student_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      assignment_id INTEGER REFERENCES assignments(id) ON DELETE CASCADE,
      personal_task_id INTEGER REFERENCES personal_tasks(id) ON DELETE CASCADE,
      scheduled_date TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      reminder_type TEXT DEFAULT 'at_start' NOT NULL,
      status TEXT DEFAULT 'scheduled' NOT NULL,
      notified BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      id SERIAL PRIMARY KEY,
      student_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      category TEXT DEFAULT 'pelajaran' NOT NULL,
      content TEXT DEFAULT '' NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_path TEXT,
      is_read BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL,
      mime_type TEXT DEFAULT 'application/octet-stream' NOT NULL,
      size_bytes INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
  `);
  } catch (err) {
    if (row?.schools_tbl) {
      console.warn('Skipping schema auto-DDL (core tables exist):', (err as Error).message);
      return;
    }
    throw err;
  }
}

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      await ensureSchemaTables();
      const existing = await db.select({ total: count() }).from(schools);
      if ((existing[0]?.total ?? 0) > 0) {
        return;
      }

      // 1. School
      const [school] = await db
        .insert(schools)
        .values({
          name: 'SMA Nusantara Cendekia',
          code: 'SMANC-01',
          address: 'Jl. Pendidikan Harapan No. 45, Jakarta Selatan',
        })
        .returning();

      // 2. Classes
      const [kelas1, kelas2] = await db
        .insert(classes)
        .values([
          {
            schoolId: school.id,
            name: 'XI IPA 1',
            gradeLevel: 'XI',
            academicYear: '2026/2027',
          },
          {
            schoolId: school.id,
            name: 'XI IPA 2',
            gradeLevel: 'XI',
            academicYear: '2026/2027',
          },
        ])
        .returning();

      // 3. Subjects
      const [subjMat, subjIndo, subjFisika, subjBio, subjInggris] = await db
        .insert(subjects)
        .values([
          { schoolId: school.id, name: 'Matematika Wajib', code: 'MTK', colorToken: 'sky' },
          { schoolId: school.id, name: 'Bahasa Indonesia', code: 'BIND', colorToken: 'indigo' },
          { schoolId: school.id, name: 'Fisika', code: 'FIS', colorToken: 'cyan' },
          { schoolId: school.id, name: 'Biologi', code: 'BIO', colorToken: 'emerald' },
          { schoolId: school.id, name: 'Bahasa Inggris', code: 'BING', colorToken: 'amber' },
        ])
        .returning();

      // 4. Demo Teachers (3, including Amelia Hasanah) & Students (6)
      const demoPass = hashPassword('12345');
      const teacherPass = demoPass;
      const studentPass = demoPass;

      const [guruAmelia] = await db
        .insert(users)
        .values({
          uid: 'admin-amelia',
          email: 'ameliahassanah14@gmail.com',
          username: 'amelia_guru',
          passwordHash: demoPass,
          fullName: 'Amelia Hasanah',
          role: 'teacher',
          schoolId: school.id,
        })
        .returning();

      const [guruSiti, guruBudi] = await db
        .insert(users)
        .values([
          {
            uid: 'demo-teacher-siti',
            email: 'siti.guru@sekolahku.id',
            username: 'siti_guru',
            passwordHash: teacherPass,
            fullName: 'Ibu Siti Rahmawati, S.Pd.',
            role: 'teacher',
            schoolId: school.id,
            avatarUrl: '/src/assets/images/avatar_guru_siti_1796399082951.jpg',
          },
          {
            uid: 'demo-teacher-budi',
            email: 'budi.guru@sekolahku.id',
            username: 'budi_guru',
            passwordHash: teacherPass,
            fullName: 'Bapak Budi Santoso, M.Pd.',
            role: 'teacher',
            schoolId: school.id,
            avatarUrl: '/src/assets/images/avatar_guru_budi_1796399084150.jpg',
          },
        ])
        .returning();

      const studentRows = await db
        .insert(users)
        .values([
          {
            uid: 'demo-student-rafi',
            email: 'rafi.siswa@sekolahku.id',
            username: 'rafi_siswa',
            passwordHash: studentPass,
            fullName: 'Rafi Pratama',
            role: 'student',
            schoolId: school.id,
            studentNumber: '20261101',
            avatarUrl: '/src/assets/images/avatar_siswa_rafi_1796399083356.jpg',
          },
          {
            uid: 'demo-student-nadia',
            email: 'nadia.siswa@sekolahku.id',
            username: 'nadia_siswa',
            passwordHash: studentPass,
            fullName: 'Nadia Putri Kusuma',
            role: 'student',
            schoolId: school.id,
            studentNumber: '20261102',
          },
          {
            uid: 'demo-student-dimas',
            email: 'dimas.siswa@sekolahku.id',
            username: 'dimas_siswa',
            passwordHash: studentPass,
            fullName: 'Dimas Wijaya',
            role: 'student',
            schoolId: school.id,
            studentNumber: '20261103',
          },
          {
            uid: 'demo-student-aulia',
            email: 'aulia.siswa@sekolahku.id',
            username: 'aulia_siswa',
            passwordHash: studentPass,
            fullName: 'Aulia Zahra',
            role: 'student',
            schoolId: school.id,
            studentNumber: '20261104',
          },
          {
            uid: 'demo-student-fajar',
            email: 'fajar.siswa@sekolahku.id',
            username: 'fajar_siswa',
            passwordHash: studentPass,
            fullName: 'Fajar Nugroho',
            role: 'student',
            schoolId: school.id,
            studentNumber: '20261105',
          },
          {
            uid: 'demo-student-salsa',
            email: 'salsa.siswa@sekolahku.id',
            username: 'salsa_siswa',
            passwordHash: studentPass,
            fullName: 'Salsa Maharani',
            role: 'student',
            schoolId: school.id,
            studentNumber: '20261106',
          },
        ])
        .returning();

      const [rafi, nadia, dimas, aulia, fajar, salsa] = studentRows;

      // 5. Class Members (all 6 students in XI IPA 1)
      await db.insert(classMembers).values(
        studentRows.map((s) => ({
          classId: kelas1.id,
          studentId: s.id,
        }))
      );

      // 6. Teacher Subjects
      await db.insert(teacherSubjects).values([
        { teacherId: guruAmelia.id, subjectId: subjMat.id, classId: kelas1.id },
        { teacherId: guruAmelia.id, subjectId: subjMat.id, classId: kelas2.id },
        { teacherId: guruSiti.id, subjectId: subjMat.id, classId: kelas1.id },
        { teacherId: guruSiti.id, subjectId: subjMat.id, classId: kelas2.id },
        { teacherId: guruSiti.id, subjectId: subjInggris.id, classId: kelas1.id },
        { teacherId: guruBudi.id, subjectId: subjIndo.id, classId: kelas1.id },
        { teacherId: guruBudi.id, subjectId: subjFisika.id, classId: kelas1.id },
        { teacherId: guruBudi.id, subjectId: subjBio.id, classId: kelas1.id },
      ]);

      // 7. Assignments (6 realistic assignments: 5 published + 1 draft)
      const [t1, t2, t3, t4, t5, t6] = await db
        .insert(assignments)
        .values([
          {
            teacherId: guruSiti.id,
            subjectId: subjMat.id,
            title: 'Latihan Soal Turunan Fungsi Aljabar',
            description: 'Kerjakan 10 soal penerapan turunan pertama dan gradien garis singgung kurva.',
            instructions:
              '1. Unduh atau baca soal latihan turunan pada modul Bab 4.\n2. Tuliskan langkah penyelesaian secara runtut dan rapi di buku catatan atau ketik dokumen.\n3. Kumpulkan dalam format PDF atau foto yang terbaca jelas.',
            givenDate: formatDateOffset(-7),
            dueDate: formatDateOffset(-1),
            dueTime: '21:00',
            allowedFormats: ['pdf', 'image', 'gdrive'],
            extraNotes: 'Sertakan rumus dasar turunan yang digunakan pada setiap nomor.',
            allowResubmission: true,
            gradingEnabled: true,
            status: 'published',
          },
          {
            teacherId: guruBudi.id,
            subjectId: subjIndo.id,
            title: 'Analisis Teks Eksposisi Ilmiah',
            description: 'Identifikasi struktur tesis, rangkaian argumen, dan penegasan ulang dari artikel ilmiah.',
            instructions:
              '1. Pilih satu artikel ilmiah populer bertema lingkungan atau teknologi pendidikan.\n2. Buat analisis struktur teks minimal 400 kata.\n3. Lampirkan tautan artikel sumber pada bagian akhir.',
            givenDate: formatDateOffset(-4),
            dueDate: formatDateOffset(1),
            dueTime: '23:59',
            allowedFormats: ['pdf', 'docx', 'gdrive', 'text'],
            extraNotes: 'Perhatikan penggunaan EYD edisi V.',
            allowResubmission: true,
            gradingEnabled: true,
            status: 'published',
            revisionNote: 'Batas waktu diperpanjang hingga pukul 23:59 WIB agar siswa punya waktu menyempurnakan daftar pustaka.',
          },
          {
            teacherId: guruBudi.id,
            subjectId: subjFisika.id,
            title: 'Laporan Praktikum Hukum Hooke',
            description: 'Susun laporan praktikum elastisitas pegas lengkap dengan grafik gaya vs pertambahan panjang.',
            instructions:
              '1. Gunakan data pengukuran beban dan pertambahan panjang dari sesi laboratorium.\n2. Hitung konstanta pegas (k) rata-rata.\n3. Unggah laporan dalam bentuk PDF atau tautan Google Drive.',
            givenDate: formatDateOffset(-2),
            dueDate: formatDateOffset(3),
            dueTime: '17:00',
            allowedFormats: ['pdf', 'gdrive'],
            extraNotes: 'Gunakan satuan SI (Newton dan meter) dalam perhitungan.',
            allowResubmission: true,
            gradingEnabled: true,
            status: 'published',
          },
          {
            teacherId: guruSiti.id,
            subjectId: subjInggris.id,
            title: 'Essay: Digital Literacy for High School Students',
            description: 'Write a 300-word analytical exposition essay about responsible digital learning habits.',
            instructions:
              '1. Write clear thesis statement, 2 body paragraphs with supporting examples, and conclusion.\n2. You may submit directly via text answer or upload a PDF.',
            givenDate: formatDateOffset(0),
            dueDate: formatDateOffset(6),
            dueTime: '20:00',
            allowedFormats: ['pdf', 'text', 'gdrive'],
            extraNotes: 'Use academic connectors such as furthermore, consequently, and in addition.',
            allowResubmission: true,
            gradingEnabled: true,
            status: 'published',
          },
          {
            teacherId: guruBudi.id,
            subjectId: subjBio.id,
            title: 'Peta Konsep Sistem Peredaran Darah Manusia',
            description: 'Buat mind map alur peredaran darah besar dan kecil beserta komponen darah.',
            instructions:
              '1. Buat peta konsep secara kreatif (bisa gambar tangan yang difoto atau diagram digital).\n2. Jelaskan fungsi eritrosit, leukosit, trombosit, dan plasma darah.',
            givenDate: formatDateOffset(0),
            dueDate: formatDateOffset(9),
            dueTime: '23:59',
            allowedFormats: ['image', 'pdf', 'gdrive'],
            extraNotes: 'Pastikan tulisan pada gambar beresolusi baik.',
            allowResubmission: true,
            gradingEnabled: true,
            status: 'published',
          },
          {
            teacherId: guruSiti.id,
            subjectId: subjMat.id,
            title: 'Kisi-Kisi & Latihan Matriks Persiapan UAS',
            description: 'Draf soal latihan determinan dan invers matriks ordo 3x3.',
            instructions: 'Akan dipublikasikan minggu depan menjelang pekan ulangan.',
            givenDate: formatDateOffset(2),
            dueDate: formatDateOffset(12),
            dueTime: '21:00',
            allowedFormats: ['pdf', 'image'],
            extraNotes: 'Draft internal guru.',
            allowResubmission: true,
            gradingEnabled: true,
            status: 'draft',
          },
        ])
        .returning();

      // 8. Assignment Recipients (XI IPA 1 receives all)
      await db.insert(assignmentRecipients).values([
        { assignmentId: t1.id, classId: kelas1.id },
        { assignmentId: t2.id, classId: kelas1.id },
        { assignmentId: t3.id, classId: kelas1.id },
        { assignmentId: t4.id, classId: kelas1.id },
        { assignmentId: t5.id, classId: kelas1.id },
        { assignmentId: t6.id, classId: kelas1.id },
      ]);

      // 9. Submissions (on-time checked, late, needs_revision, reviewing, done_not_submitted)
      const pastOnTime = new Date(Date.now() - 1000 * 60 * 60 * 36);
      const pastLate = new Date(Date.now() - 1000 * 60 * 60 * 3);
      const recentTime = new Date(Date.now() - 1000 * 60 * 60 * 8);

      const [sub1Rafi, sub1Nadia, sub1Dimas, sub1Aulia, sub2Rafi, sub2Nadia, sub3Nadia] =
        await db
          .insert(submissions)
          .values([
            // Assignment 1 (Matematika - deadline yesterday)
            {
              assignmentId: t1.id,
              studentId: rafi.id,
              workStatus: 'reviewed',
              driveLink: 'https://drive.google.com/file/d/demo-rafi-turunan/view',
              textAnswer: 'Seluruh 10 soal turunan aljabar telah dikerjakan lengkap beserta grafik gradien.',
              version: 1,
              history: [
                {
                  version: 1,
                  submittedAt: pastOnTime.toISOString(),
                  driveLink: 'https://drive.google.com/file/d/demo-rafi-turunan/view',
                  textAnswer: 'Seluruh 10 soal turunan aljabar telah dikerjakan lengkap.',
                  isLate: false,
                },
              ],
              submittedAt: pastOnTime,
              isLate: false,
            },
            {
              assignmentId: t1.id,
              studentId: nadia.id,
              workStatus: 'reviewed',
              driveLink: 'https://drive.google.com/file/d/demo-nadia-turunan/view',
              version: 1,
              history: [
                {
                  version: 1,
                  submittedAt: pastOnTime.toISOString(),
                  driveLink: 'https://drive.google.com/file/d/demo-nadia-turunan/view',
                  isLate: false,
                },
              ],
              submittedAt: pastOnTime,
              isLate: false,
            },
            {
              assignmentId: t1.id,
              studentId: dimas.id,
              workStatus: 'late',
              driveLink: 'https://drive.google.com/file/d/demo-dimas-turunan/view',
              textAnswer: 'Maaf Bu, baru sempat mengunggah hasil scan pagi ini.',
              version: 1,
              history: [
                {
                  version: 1,
                  submittedAt: pastLate.toISOString(),
                  driveLink: 'https://drive.google.com/file/d/demo-dimas-turunan/view',
                  isLate: true,
                },
              ],
              submittedAt: pastLate,
              isLate: true,
            },
            {
              assignmentId: t1.id,
              studentId: aulia.id,
              workStatus: 'submitted',
              driveLink: 'https://drive.google.com/file/d/demo-aulia-turunan/view',
              version: 1,
              history: [
                {
                  version: 1,
                  submittedAt: pastOnTime.toISOString(),
                  driveLink: 'https://drive.google.com/file/d/demo-aulia-turunan/view',
                  isLate: false,
                },
              ],
              submittedAt: pastOnTime,
              isLate: false,
            },
            // Fajar & Salsa have NOT submitted t1! (Shows in Belum Mengumpulkan)

            // Assignment 2 (Bahasa Indonesia - deadline tomorrow)
            {
              assignmentId: t2.id,
              studentId: rafi.id,
              workStatus: 'done_not_submitted',
              textAnswer: 'Draf analisis teks eksposisi tentang Energi Surya di Sekolah sudah selesai ditulis, tinggal cek ulang kutipan.',
              version: 0,
              history: [],
              isLate: false,
            },
            {
              assignmentId: t2.id,
              studentId: nadia.id,
              workStatus: 'needs_revision',
              driveLink: 'https://drive.google.com/file/d/demo-nadia-eksposisi/view',
              textAnswer: 'Analisis artikel ilmiah tentang pengelolaan sampah plastik.',
              version: 1,
              history: [
                {
                  version: 1,
                  submittedAt: recentTime.toISOString(),
                  driveLink: 'https://drive.google.com/file/d/demo-nadia-eksposisi/view',
                  isLate: false,
                },
              ],
              submittedAt: recentTime,
              isLate: false,
            },
            // Assignment 3 (Fisika - deadline in 3 days)
            {
              assignmentId: t3.id,
              studentId: nadia.id,
              workStatus: 'reviewing',
              driveLink: 'https://drive.google.com/file/d/demo-nadia-hooke/view',
              version: 1,
              history: [
                {
                  version: 1,
                  submittedAt: recentTime.toISOString(),
                  driveLink: 'https://drive.google.com/file/d/demo-nadia-hooke/view',
                  isLate: false,
                },
              ],
              submittedAt: recentTime,
              isLate: false,
            },
          ])
          .returning();

      // Add in-progress record for Rafi on Physics & Fajar on Bahasa Indonesia
      await db.insert(submissions).values([
        {
          assignmentId: t3.id,
          studentId: rafi.id,
          workStatus: 'in_progress',
          textAnswer: 'Sedang menghitung rata-rata konstanta pegas dari 5 percobaan.',
          version: 0,
          history: [],
          isLate: false,
        },
        {
          assignmentId: t2.id,
          studentId: fajar.id,
          workStatus: 'submitted',
          textAnswer: 'Tesis: Pemanfaatan kecerdasan buatan secara etis mempercepat riset pelajar. Rangkaian argumen dan penegasan ulang terlampir lengkap.',
          version: 1,
          history: [
            {
              version: 1,
              submittedAt: recentTime.toISOString(),
              textAnswer: 'Tesis: Pemanfaatan kecerdasan buatan secara etis mempercepat riset pelajar.',
              isLate: false,
            },
          ],
          submittedAt: recentTime,
          isLate: false,
        },
      ]);

      // Unused var guard
      void sub1Aulia;
      void salsa;

      // 10. Submission Feedback
      await db.insert(submissionFeedback).values([
        {
          submissionId: sub1Rafi.id,
          teacherId: guruSiti.id,
          score: 94,
          comment: 'Sangat baik, Rafi! Penurunan aturan rantai pada soal nomor 7 dan 9 sudah sangat tepat.',
          status: 'reviewed',
        },
        {
          submissionId: sub1Nadia.id,
          teacherId: guruSiti.id,
          score: 96,
          comment: 'Langkah penyelesaian sangat rapi dan sistematis. Pertahankan!',
          status: 'reviewed',
        },
        {
          submissionId: sub2Nadia.id,
          teacherId: guruBudi.id,
          score: 78,
          comment: 'Bagian rangkaian argumen sudah kuat, namun tolong tambahkan tautan sumber artikel asli dan perbaiki penulisan paragraf penegasan ulang.',
          status: 'needs_revision',
        },
        {
          submissionId: sub3Nadia.id,
          teacherId: guruBudi.id,
          score: null,
          comment: 'Sedang diperiksa grafik regresinya.',
          status: 'reviewing',
        },
      ]);
      void sub1Dimas;
      void sub2Rafi;

      // 11. Personal Tasks for Rafi
      const [pt1, pt2] = await db
        .insert(personalTasks)
        .values([
          {
            studentId: rafi.id,
            title: 'Presentasi Kelompok PPKn: Demokrasi Digital',
            subjectName: 'PPKn',
            description: 'Menyiapkan 6 slide presentasi bersama Dimas dan Aulia.',
            dueDate: formatDateOffset(2),
            dueTime: '10:00',
            priority: 'high',
            status: 'in_progress',
            extraNotes: 'Slide bagian studi kasus dikirim ke folder kelompok.',
          },
          {
            studentId: rafi.id,
            title: 'Merangkum Catatan Kimia Larutan Penyangga',
            subjectName: 'Kimia',
            description: 'Menyalin contoh perhitungan pH penyangga asam dan basa.',
            dueDate: formatDateOffset(5),
            dueTime: '19:30',
            priority: 'medium',
            status: 'todo',
            extraNotes: 'Untuk persiapan kuis hari Jumat.',
          },
        ])
        .returning();

      // 12. Work Schedules for Rafi
      await db.insert(workSchedules).values([
        {
          studentId: rafi.id,
          assignmentId: t2.id,
          scheduledDate: formatDateOffset(0),
          scheduledTime: '19:00',
          reminderType: 'one_hour_before_schedule',
          status: 'scheduled',
        },
        {
          studentId: rafi.id,
          assignmentId: t3.id,
          scheduledDate: formatDateOffset(1),
          scheduledTime: '16:00',
          reminderType: 'at_start',
          status: 'scheduled',
        },
        {
          studentId: rafi.id,
          personalTaskId: pt1.id,
          scheduledDate: formatDateOffset(1),
          scheduledTime: '20:00',
          reminderType: 'one_day_before_deadline',
          status: 'scheduled',
        },
      ]);
      void pt2;

      // 13. Notes for Rafi
      await db.insert(notes).values([
        {
          studentId: rafi.id,
          title: 'Rumus Cepat Turunan & Aturan Rantai',
          category: 'pelajaran',
          content: 'Jika y = [u(x)]^n, maka y\' = n · [u(x)]^(n-1) · u\'(x). Jangan lupa cek titik stasioner saat f\'(x) = 0.',
        },
        {
          studentId: rafi.id,
          title: 'Ide Topik Essay Digital Literacy',
          category: 'ide_tugas',
          content: 'Fokus pada verifikasi sumber informasi bagi pelajar SMA dan manajemen waktu belajar bebas distraksi notifikasi.',
        },
        {
          studentId: rafi.id,
          title: 'Pembagian Tugas Kelompok PPKn',
          category: 'kelompok',
          content: 'Rafi: Slide 1-3 & contoh kasus.\nDimas: Desain infografis.\nAulia: Kesimpulan & moderator sesi tanya jawab.',
        },
        {
          studentId: rafi.id,
          title: 'Bawa Penggaris & Milimeter Blok Besok',
          category: 'pengingat',
          content: 'Diperlukan untuk sesi tambahan pembahasan grafik Hukum Hooke di laboratorium fisika.',
        },
      ]);

      // 14. Notifications
      await db.insert(notifications).values([
        {
          userId: rafi.id,
          type: 'feedback_given',
          title: 'Tugas Matematika Sudah Diperiksa',
          message: 'Ibu Siti Rahmawati memberi nilai 94 pada "Latihan Soal Turunan Fungsi Aljabar".',
          linkPath: `/assignments/${t1.id}`,
          isRead: false,
        },
        {
          userId: rafi.id,
          type: 'assignment_updated',
          title: 'Pembaruan Tugas Bahasa Indonesia',
          message: 'Bapak Budi Santoso memperbarui keterangan deadline untuk "Analisis Teks Eksposisi Ilmiah".',
          linkPath: `/assignments/${t2.id}`,
          isRead: false,
        },
        {
          userId: guruSiti.id,
          type: 'submission_received',
          title: 'Pengumpulan Terlambat Masuk',
          message: 'Dimas Wijaya (XI IPA 1) mengumpulkan "Latihan Soal Turunan Fungsi Aljabar".',
          linkPath: '/submissions',
          isRead: false,
        },
        {
          userId: guruBudi.id,
          type: 'submission_received',
          title: 'Pengumpulan Baru Bahasa Indonesia',
          message: 'Fajar Nugroho (XI IPA 1) telah mengirimkan "Analisis Teks Eksposisi Ilmiah".',
          linkPath: '/submissions',
          isRead: false,
        },
      ]);
    } catch (error) {
      console.error('Database seeding failed:', error);
      seedPromise = null;
      throw error;
    }
  })();

  return seedPromise;
}
