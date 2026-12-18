import { and, count, eq, inArray, isNull } from 'drizzle-orm';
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
  uploadedFiles,
} from './schema.ts';
import { hashPassword } from '../lib/auth-crypto.ts';
import { buildEducationalPdfBuffer } from '../lib/sample-pdf.ts';
import {
  buildNotebookPhotoPngBuffer,
  buildSampleDocxBuffer,
} from '../lib/sample-submission-files.ts';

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
  if (row?.schools_tbl && row?.files_tbl) return;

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
        await ensureAmeliaDemoData();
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

      await ensureAmeliaDemoData();
    } catch (error) {
      console.error('Database seeding failed:', error);
      seedPromise = null;
      throw error;
    }
  })();

  return seedPromise;
}

async function ensureStudentInClass(params: {
  schoolId: number;
  classId: number;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  studentNumber: string;
  passwordHash: string;
}) {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.username, params.username))
    .limit(1);

  let student = existing[0];
  if (!student) {
    const [created] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        username: params.username,
        passwordHash: params.passwordHash,
        fullName: params.fullName,
        role: 'student',
        schoolId: params.schoolId,
        studentNumber: params.studentNumber,
      })
      .returning();
    student = created;
  }

  await db
    .insert(classMembers)
    .values({ classId: params.classId, studentId: student.id })
    .onConflictDoNothing();

  return student;
}

const OLD_AMELIA_DEMO_TITLES = [
  'Evaluasi Persamaan & Pertidaksamaan Kuadrat',
  'Analisis & Penyusunan Teks Prosedur Kompleks',
  'Perhitungan Energi Kinetik, Potensial & Mekanik',
  'Identifikasi Organel Sel Tumbuhan & Hewan',
  'Descriptive Text: My Ideal Learning Environment',
];

const REMOVED_TEMP_CLASS_NAMES = ['X IPA 1', 'XII IPA 2', 'XII PAP 1', 'XII PAP 2'];

const REMOVED_TEMP_STUDENT_USERNAMES = [
  'hana_siswa',
  'ilham_siswa',
  'nabila_siswa',
  'rizky_siswa',
  'bagus_xii2_siswa',
  'clarissa_siswa',
  'tiara_siswa',
  'arya_siswa',
  'bella_siswa',
  'danu_siswa',
  'gilang_siswa',
  'keyla_siswa',
  'elena_siswa',
  'farhan_siswa',
  'gita_siswa',
  'luthfi_siswa',
  'maya_siswa',
  'hendra_siswa',
  'intan_siswa',
];

export async function ensureAmeliaDemoData(): Promise<void> {
  const schoolRows = await db.select().from(schools).limit(1);
  const school = schoolRows[0];
  if (!school) return;

  const demoPass = hashPassword('12345');

  // Ensure Amelia Hasanah teacher account exists
  const ameliaRows = await db
    .select()
    .from(users)
    .where(eq(users.username, 'amelia_guru'))
    .limit(1);

  let amelia = ameliaRows[0];
  if (!amelia) {
    const [created] = await db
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
    amelia = created;
  }

  // Ensure classes taught by Amelia exist: XI IPA 1 & XI IPA 2
  const ensureClass = async (name: string, gradeLevel: string) => {
    const found = await db
      .select()
      .from(classes)
      .where(and(eq(classes.schoolId, school.id), eq(classes.name, name)))
      .limit(1);
    if (found[0]) return found[0];
    const [created] = await db
      .insert(classes)
      .values({ schoolId: school.id, name, gradeLevel, academicYear: '2026/2027' })
      .returning();
    return created;
  };

  const kelasXI1 = await ensureClass('XI IPA 1', 'XI');
  const kelasXI2 = await ensureClass('XI IPA 2', 'XI');

  // Remove temporary mistaken demo classes (e.g. XII PAP 1/2, XII IPA 2, X IPA 1) & temp students
  const removedClassRows = await db
    .select({ id: classes.id })
    .from(classes)
    .where(
      and(eq(classes.schoolId, school.id), inArray(classes.name, REMOVED_TEMP_CLASS_NAMES))
    );

  const hadWrongClasses = removedClassRows.length > 0;
  if (hadWrongClasses) {
    await db
      .delete(classes)
      .where(
        and(eq(classes.schoolId, school.id), inArray(classes.name, REMOVED_TEMP_CLASS_NAMES))
      );
  }

  await db.delete(users).where(inArray(users.username, REMOVED_TEMP_STUDENT_USERNAMES));

  // Ensure subjects taught by Amelia exist: Bahasa Inggris & Fisika
  const ensureSubject = async (name: string, code: string, colorToken: string) => {
    const found = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.schoolId, school.id), eq(subjects.name, name)))
      .limit(1);
    if (found[0]) return found[0];
    const [created] = await db
      .insert(subjects)
      .values({ schoolId: school.id, name, code, colorToken })
      .returning();
    return created;
  };

  const subjInggris = await ensureSubject('Bahasa Inggris', 'BING', 'amber');
  const subjFisika = await ensureSubject('Fisika', 'FIS', 'cyan');

  // Sync Amelia's teachingSubjects strictly to 4 pairs:
  // Bahasa Inggris (XI IPA 1, XI IPA 2) and Fisika (XI IPA 1, XI IPA 2)
  const expectedPairs = [
    { subjectId: subjInggris.id, classId: kelasXI1.id },
    { subjectId: subjInggris.id, classId: kelasXI2.id },
    { subjectId: subjFisika.id, classId: kelasXI1.id },
    { subjectId: subjFisika.id, classId: kelasXI2.id },
  ];

  const currentPairs = await db
    .select({ subjectId: teacherSubjects.subjectId, classId: teacherSubjects.classId })
    .from(teacherSubjects)
    .where(eq(teacherSubjects.teacherId, amelia.id));

  const pairsMatch =
    currentPairs.length === expectedPairs.length &&
    expectedPairs.every((exp) =>
      currentPairs.some((cur) => cur.subjectId === exp.subjectId && cur.classId === exp.classId)
    );

  if (!pairsMatch) {
    await db.delete(teacherSubjects).where(eq(teacherSubjects.teacherId, amelia.id));
    await db
      .insert(teacherSubjects)
      .values(
        expectedPairs.map((p) => ({
          teacherId: amelia.id,
          subjectId: p.subjectId,
          classId: p.classId,
        }))
      )
      .onConflictDoNothing();
  }

  // Upgrade older Amelia demo assignments (either 5-subject set or mistaken XII/PAP set)
  const oldDemoRows = await db
    .select({ id: assignments.id })
    .from(assignments)
    .where(
      and(
        eq(assignments.teacherId, amelia.id),
        inArray(assignments.title, OLD_AMELIA_DEMO_TITLES)
      )
    );

  if (oldDemoRows.length > 0 || hadWrongClasses) {
    const ameliaAssignments = await db
      .select({ id: assignments.id })
      .from(assignments)
      .where(eq(assignments.teacherId, amelia.id));
    const ameliaAssignmentIds = ameliaAssignments.map((a) => a.id);

    if (ameliaAssignmentIds.length > 0) {
      if (hadWrongClasses) {
        // Delete assignments that lost recipients or belong to previous demo batch
        await db
          .delete(assignments)
          .where(
            and(
              eq(assignments.teacherId, amelia.id),
              inArray(assignments.title, [
                ...OLD_AMELIA_DEMO_TITLES,
                'Analytical Exposition: Digital Literacy for Students',
                'Academic Summary & Review: Future Career Readiness',
                'Laporan Praktikum Listrik Dinamis & Hukum Ohm',
                'Analisis Induksi Elektromagnetik & Transformator',
              ])
            )
          );
      } else {
        await db
          .delete(assignments)
          .where(
            and(
              eq(assignments.teacherId, amelia.id),
              inArray(assignments.title, OLD_AMELIA_DEMO_TITLES)
            )
          );
      }
    }

    await db
      .delete(notifications)
      .where(
        and(
          eq(notifications.userId, amelia.id),
          inArray(notifications.title, [
            'Pengumpulan Tugas Matematika Wajib',
            'Pengumpulan Baru Bahasa Indonesia',
            'Pengumpulan Baru Fisika',
            'Pengumpulan Bahasa Inggris (XI IPA 1 & XII IPA 2)',
            'Pengumpulan Fisika (XII PAP 1 & XII PAP 2)',
          ])
        )
      );
  }

  // Ensure 6 students in XI IPA 1
  const rafi = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI1.id,
    uid: 'demo-student-rafi',
    email: 'rafi.siswa@sekolahku.id',
    username: 'rafi_siswa',
    fullName: 'Rafi Pratama',
    studentNumber: '20261101',
    passwordHash: demoPass,
  });
  const nadia = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI1.id,
    uid: 'demo-student-nadia',
    email: 'nadia.siswa@sekolahku.id',
    username: 'nadia_siswa',
    fullName: 'Nadia Putri Kusuma',
    studentNumber: '20261102',
    passwordHash: demoPass,
  });
  const dimas = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI1.id,
    uid: 'demo-student-dimas',
    email: 'dimas.siswa@sekolahku.id',
    username: 'dimas_siswa',
    fullName: 'Dimas Wijaya',
    studentNumber: '20261103',
    passwordHash: demoPass,
  });
  const aulia = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI1.id,
    uid: 'demo-student-aulia',
    email: 'aulia.siswa@sekolahku.id',
    username: 'aulia_siswa',
    fullName: 'Aulia Zahra',
    studentNumber: '20261104',
    passwordHash: demoPass,
  });
  const fajar = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI1.id,
    uid: 'demo-student-fajar',
    email: 'fajar.siswa@sekolahku.id',
    username: 'fajar_siswa',
    fullName: 'Fajar Nugroho',
    studentNumber: '20261105',
    passwordHash: demoPass,
  });
  const salsa = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI1.id,
    uid: 'demo-student-salsa',
    email: 'salsa.siswa@sekolahku.id',
    username: 'salsa_siswa',
    fullName: 'Salsa Maharani',
    studentNumber: '20261106',
    passwordHash: demoPass,
  });

  // Ensure 6 students in XI IPA 2
  const bagas = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI2.id,
    uid: 'demo-student-bagas',
    email: 'bagas.siswa@sekolahku.id',
    username: 'bagas_siswa',
    fullName: 'Bagas Pratama',
    studentNumber: '20261201',
    passwordHash: demoPass,
  });
  const citra = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI2.id,
    uid: 'demo-student-citra',
    email: 'citra.siswa@sekolahku.id',
    username: 'citra_siswa',
    fullName: 'Citra Lestari',
    studentNumber: '20261202',
    passwordHash: demoPass,
  });
  const dinda = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI2.id,
    uid: 'demo-student-dinda',
    email: 'dinda.siswa@sekolahku.id',
    username: 'dinda_siswa',
    fullName: 'Dinda Permata',
    studentNumber: '20261203',
    passwordHash: demoPass,
  });
  const reza = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI2.id,
    uid: 'demo-student-reza',
    email: 'reza.siswa@sekolahku.id',
    username: 'reza_siswa',
    fullName: 'Reza Mahendra',
    studentNumber: '20261204',
    passwordHash: demoPass,
  });
  const kevin = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI2.id,
    uid: 'demo-student-kevin',
    email: 'kevin.siswa@sekolahku.id',
    username: 'kevin_siswa',
    fullName: 'Kevin Saputra',
    studentNumber: '20261205',
    passwordHash: demoPass,
  });
  const putri = await ensureStudentInClass({
    schoolId: school.id,
    classId: kelasXI2.id,
    uid: 'demo-student-putri',
    email: 'putri.siswa@sekolahku.id',
    username: 'putri_siswa',
    fullName: 'Putri Anggraini',
    studentNumber: '20261206',
    passwordHash: demoPass,
  });

  // Skip inserting base assignments if Amelia already has assignments,
  // but still run additive sample files & late-December 2026 tasks migration
  const existingAmeliaCount = await db
    .select({ total: count() })
    .from(assignments)
    .where(eq(assignments.teacherId, amelia.id));
  if ((existingAmeliaCount[0]?.total ?? 0) > 0) {
    await ensureSampleMaterialsAndLateDecTasks({
      schoolId: school.id,
      ameliaId: amelia.id,
      kelasXI1Id: kelasXI1.id,
      kelasXI2Id: kelasXI2.id,
      subjInggrisId: subjInggris.id,
      subjFisikaId: subjFisika.id,
    });
    return;
  }

  // Create 4 published assignments separated strictly per subject & class:
  // 1. Bahasa Inggris - XI IPA 1
  // 2. Bahasa Inggris - XI IPA 2
  // 3. Fisika - XI IPA 1
  // 4. Fisika - XI IPA 2
  const [aIngXI1, aIngXI2, aFisXI1, aFisXI2] = await db
    .insert(assignments)
    .values([
      {
        teacherId: amelia.id,
        subjectId: subjInggris.id,
        title: 'Analytical Exposition: Digital Literacy for Students',
        description: 'Write a 250-word analytical exposition essay about healthy digital study habits.',
        instructions:
          '1. Include thesis statement, two supporting arguments with examples, and reiteration.\n2. Submit via PDF, Google Drive link, or direct text answer.',
        givenDate: formatDateOffset(-5),
        dueDate: formatDateOffset(-1),
        dueTime: '21:00',
        allowedFormats: ['pdf', 'text', 'gdrive'],
        extraNotes: 'Use academic connectors such as furthermore and consequently.',
        allowResubmission: true,
        gradingEnabled: true,
        status: 'published',
      },
      {
        teacherId: amelia.id,
        subjectId: subjInggris.id,
        title: 'Descriptive & Review Text: Learning Environment',
        description: 'Write a 200-word descriptive review about an effective science classroom or library.',
        instructions:
          '1. Include identification, sensory description, and closing reflection.\n2. Submit via PDF, DOCX, Google Drive, or text answer.',
        givenDate: formatDateOffset(-3),
        dueDate: formatDateOffset(2),
        dueTime: '23:59',
        allowedFormats: ['pdf', 'docx', 'text', 'gdrive'],
        extraNotes: 'Pay attention to simple present tense and descriptive adjectives.',
        allowResubmission: true,
        gradingEnabled: true,
        status: 'published',
      },
      {
        teacherId: amelia.id,
        subjectId: subjFisika.id,
        title: 'Laporan Praktikum Elastisitas & Hukum Hooke',
        description: 'Susun laporan percobaan hubungan gaya tarik pegas dengan pertambahan panjang.',
        instructions:
          '1. Lengkapi tabel pengukuran gaya (F) dan pertambahan panjang (Δx) beserta grafiknya.\n2. Hitung konstanta pegas rata-rata dan analisis galat percobaan.',
        givenDate: formatDateOffset(-4),
        dueDate: formatDateOffset(1),
        dueTime: '20:00',
        allowedFormats: ['pdf', 'image', 'gdrive'],
        extraNotes: 'Gunakan satuan SI (Newton dan meter) pada setiap tabel dan grafik.',
        allowResubmission: true,
        gradingEnabled: true,
        status: 'published',
      },
      {
        teacherId: amelia.id,
        subjectId: subjFisika.id,
        title: 'Analisis Energi Kinetik, Potensial & Mekanik',
        description: 'Kerjakan 6 soal aplikasi hukum kekekalan energi mekanik pada gerak vertikal dan bidang miring.',
        instructions:
          '1. Tuliskan diketahui, ditanya, dan langkah penyelesaian secara sistematis.\n2. Unggah jawaban dalam format PDF atau foto yang terbaca jelas.',
        givenDate: formatDateOffset(-1),
        dueDate: formatDateOffset(4),
        dueTime: '23:59',
        allowedFormats: ['pdf', 'image', 'gdrive'],
        extraNotes: 'Cantumkan satuan Joule pada hasil akhir perhitungan.',
        allowResubmission: true,
        gradingEnabled: true,
        status: 'published',
      },
    ])
    .returning();

  await db.insert(assignmentRecipients).values([
    { assignmentId: aIngXI1.id, classId: kelasXI1.id },
    { assignmentId: aIngXI2.id, classId: kelasXI2.id },
    { assignmentId: aFisXI1.id, classId: kelasXI1.id },
    { assignmentId: aFisXI2.id, classId: kelasXI2.id },
  ]);

  const tEarly = new Date(Date.now() - 1000 * 60 * 60 * 28);
  const tMid = new Date(Date.now() - 1000 * 60 * 60 * 12);
  const tLate = new Date(Date.now() - 1000 * 60 * 60 * 2);

  const insertedSubs = await db
    .insert(submissions)
    .values([
      // Bahasa Inggris XI IPA 1 (5 sudah mengumpulkan; belum: Salsa Maharani)
      {
        assignmentId: aIngXI1.id,
        studentId: rafi.id,
        workStatus: 'reviewed',
        textAnswer: 'Thesis: Structured digital literacy helps senior high students stay focused and verify credible academic sources.',
        version: 1,
        history: [{ version: 1, submittedAt: tEarly.toISOString(), textAnswer: 'Analytical exposition essay submitted.', isLate: false }],
        submittedAt: tEarly,
        isLate: false,
      },
      {
        assignmentId: aIngXI1.id,
        studentId: nadia.id,
        workStatus: 'reviewed',
        driveLink: 'https://drive.google.com/file/d/amelia-ing-xi1-nadia/view',
        textAnswer: 'Uploaded complete 260-word analytical exposition PDF.',
        version: 1,
        history: [{ version: 1, submittedAt: tEarly.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-ing-xi1-nadia/view', isLate: false }],
        submittedAt: tEarly,
        isLate: false,
      },
      {
        assignmentId: aIngXI1.id,
        studentId: dimas.id,
        workStatus: 'late',
        textAnswer: 'Sorry Ms. Amelia for submitting late. My analytical essay covers distraction-free study routines.',
        version: 1,
        history: [{ version: 1, submittedAt: tLate.toISOString(), textAnswer: 'Late essay submission.', isLate: true }],
        submittedAt: tLate,
        isLate: true,
      },
      {
        assignmentId: aIngXI1.id,
        studentId: aulia.id,
        workStatus: 'submitted',
        driveLink: 'https://drive.google.com/file/d/amelia-ing-xi1-aulia/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-ing-xi1-aulia/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aIngXI1.id,
        studentId: fajar.id,
        workStatus: 'reviewing',
        textAnswer: 'Digital note-taking and scheduled screen breaks significantly boost comprehension.',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), textAnswer: 'Digital note-taking essay.', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },

      // Bahasa Inggris XI IPA 2 (5 sudah mengumpulkan; belum: Reza Mahendra)
      {
        assignmentId: aIngXI2.id,
        studentId: bagas.id,
        workStatus: 'reviewed',
        driveLink: 'https://drive.google.com/file/d/amelia-ing-xi2-bagas/view',
        textAnswer: 'Descriptive review about our school laboratory and reading corner.',
        version: 1,
        history: [{ version: 1, submittedAt: tEarly.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-ing-xi2-bagas/view', isLate: false }],
        submittedAt: tEarly,
        isLate: false,
      },
      {
        assignmentId: aIngXI2.id,
        studentId: citra.id,
        workStatus: 'reviewed',
        textAnswer: 'Bright lighting, quiet tables, and organized reference shelves support group discussions.',
        version: 1,
        history: [{ version: 1, submittedAt: tEarly.toISOString(), textAnswer: 'Descriptive review submitted.', isLate: false }],
        submittedAt: tEarly,
        isLate: false,
      },
      {
        assignmentId: aIngXI2.id,
        studentId: dinda.id,
        workStatus: 'needs_revision',
        driveLink: 'https://drive.google.com/file/d/amelia-ing-xi2-dinda/view',
        textAnswer: 'Draft review uploaded.',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-ing-xi2-dinda/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aIngXI2.id,
        studentId: kevin.id,
        workStatus: 'submitted',
        textAnswer: 'Submitted 210-word descriptive paragraph about science classroom.',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), textAnswer: 'Submitted descriptive paragraph.', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aIngXI2.id,
        studentId: putri.id,
        workStatus: 'reviewing',
        driveLink: 'https://drive.google.com/file/d/amelia-ing-xi2-putri/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-ing-xi2-putri/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },

      // Fisika XI IPA 1 (5 sudah mengumpulkan; belum: Dimas Wijaya)
      {
        assignmentId: aFisXI1.id,
        studentId: rafi.id,
        workStatus: 'reviewed',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-rafi/view',
        textAnswer: 'Laporan praktikum Hukum Hooke lengkap dengan grafik F vs Δx dan perhitungan konstanta k.',
        version: 1,
        history: [{ version: 1, submittedAt: tEarly.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-rafi/view', isLate: false }],
        submittedAt: tEarly,
        isLate: false,
      },
      {
        assignmentId: aFisXI1.id,
        studentId: nadia.id,
        workStatus: 'reviewed',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-nadia/view',
        version: 1,
        history: [{ version: 1, submittedAt: tEarly.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-nadia/view', isLate: false }],
        submittedAt: tEarly,
        isLate: false,
      },
      {
        assignmentId: aFisXI1.id,
        studentId: aulia.id,
        workStatus: 'submitted',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-aulia/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-aulia/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aFisXI1.id,
        studentId: fajar.id,
        workStatus: 'submitted',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-fajar/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-fajar/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aFisXI1.id,
        studentId: salsa.id,
        workStatus: 'reviewing',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-salsa/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi1-salsa/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },

      // Fisika XI IPA 2 (4 sudah mengumpulkan; belum: Putri Anggraini, Reza Mahendra)
      {
        assignmentId: aFisXI2.id,
        studentId: bagas.id,
        workStatus: 'reviewed',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-bagas/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-bagas/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aFisXI2.id,
        studentId: citra.id,
        workStatus: 'reviewed',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-citra/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-citra/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aFisXI2.id,
        studentId: dinda.id,
        workStatus: 'submitted',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-dinda/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-dinda/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
      {
        assignmentId: aFisXI2.id,
        studentId: kevin.id,
        workStatus: 'reviewing',
        driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-kevin/view',
        version: 1,
        history: [{ version: 1, submittedAt: tMid.toISOString(), driveLink: 'https://drive.google.com/file/d/amelia-fis-xi2-kevin/view', isLate: false }],
        submittedAt: tMid,
        isLate: false,
      },
    ])
    .returning();

  // Keep variable reference clean
  void reza;

  const findSub = (assignmentId: number, studentId: number) =>
    insertedSubs.find((s) => s.assignmentId === assignmentId && s.studentId === studentId);

  const feedbackRows: {
    submissionId: number;
    teacherId: number;
    score: number | null;
    comment: string;
    status: string;
  }[] = [];

  const pushFb = (
    assignmentId: number,
    studentId: number,
    score: number | null,
    comment: string,
    status: string
  ) => {
    const s = findSub(assignmentId, studentId);
    if (s) {
      feedbackRows.push({
        submissionId: s.id,
        teacherId: amelia.id,
        score,
        comment,
        status,
      });
    }
  };

  pushFb(aIngXI1.id, rafi.id, 95, 'Clear thesis statement and cohesive academic connectors.', 'reviewed');
  pushFb(aIngXI1.id, nadia.id, 92, 'Well-structured arguments with strong examples.', 'reviewed');
  pushFb(aIngXI1.id, dimas.id, 86, 'Good arguments, please submit earlier next time.', 'reviewed');
  pushFb(aIngXI1.id, fajar.id, null, 'Sedang memeriksa tata bahasa paragraf penutup.', 'reviewing');

  pushFb(aIngXI2.id, bagas.id, 94, 'Rich sensory details and clear paragraph flow.', 'reviewed');
  pushFb(aIngXI2.id, citra.id, 90, 'Good descriptive adjectives and neat grammar.', 'reviewed');
  pushFb(aIngXI2.id, dinda.id, 78, 'Please expand the closing reflection paragraph.', 'needs_revision');
  pushFb(aIngXI2.id, putri.id, null, 'Sedang memeriksa bagian akhir tulisan.', 'reviewing');

  pushFb(aFisXI1.id, rafi.id, 93, 'Grafik F vs Δx rapi dan perhitungan konstanta k tepat.', 'reviewed');
  pushFb(aFisXI1.id, nadia.id, 91, 'Analisis galat percobaan sudah sangat baik.', 'reviewed');
  pushFb(aFisXI1.id, salsa.id, null, 'Sedang memeriksa perhitungan rata-rata pegas.', 'reviewing');

  pushFb(aFisXI2.id, bagas.id, 92, 'Langkah kekekalan energi mekanik dan satuan Joule tepat.', 'reviewed');
  pushFb(aFisXI2.id, citra.id, 89, 'Sketsa lintasan benda jelas dan perhitungan rapi.', 'reviewed');
  pushFb(aFisXI2.id, kevin.id, null, 'Sedang memeriksa jawaban soal nomor 5 dan 6.', 'reviewing');

  if (feedbackRows.length > 0) {
    await db.insert(submissionFeedback).values(feedbackRows).onConflictDoNothing();
  }

  await db.insert(notifications).values([
    {
      userId: amelia.id,
      type: 'submission_received',
      title: 'Pengumpulan Bahasa Inggris (XI IPA 1 & XI IPA 2)',
      message: '5 siswa XI IPA 1 dan 5 siswa XI IPA 2 telah mengumpulkan tugas Bahasa Inggris.',
      linkPath: '/submissions',
      isRead: false,
    },
    {
      userId: amelia.id,
      type: 'submission_received',
      title: 'Pengumpulan Fisika (XI IPA 1 & XI IPA 2)',
      message: '5 siswa XI IPA 1 dan 4 siswa XI IPA 2 telah mengumpulkan tugas Fisika.',
      linkPath: '/submissions',
      isRead: false,
    },
  ]);

  await ensureSampleMaterialsAndLateDecTasks({
    schoolId: school.id,
    ameliaId: amelia.id,
    kelasXI1Id: kelasXI1.id,
    kelasXI2Id: kelasXI2.id,
    subjInggrisId: subjInggris.id,
    subjFisikaId: subjFisika.id,
  });
}

async function ensureSampleMaterialsAndLateDecTasks(ctx: {
  schoolId: number;
  ameliaId: number;
  kelasXI1Id: number;
  kelasXI2Id: number;
  subjInggrisId: number;
  subjFisikaId: number;
}): Promise<void> {
  // 1. Seed educational sample PDF worksheets into uploaded_files (idempotent)
  const samplePdfs = [
    {
      filename: 'contoh-matematika-persamaan-linear.pdf',
      originalName: 'Soal_Latihan_Persamaan_Linear_Matematika.pdf',
      buffer: buildEducationalPdfBuffer({
        subject: 'Matematika Wajib',
        title: 'Soal Latihan Persamaan Linear (SPLDV & SPLTV)',
        subtitle: 'Materi Demonstrasi Tugas Akademikku - Kerjakan di buku tulis lalu foto atau unggah PDF',
        sections: [
          {
            heading: 'A. Ringkasan Konsep',
            paragraphs: [
              'Sistem Persamaan Linear Dua Variabel (SPLDV) berbentuk ax + by = c dan dx + ey = f. Penyelesaian dapat dilakukan dengan metode substitusi, eliminasi, atau gabungan.',
            ],
          },
          {
            heading: 'B. Soal Latihan Mandiri',
            paragraphs: [
              '1. Tentukan himpunan penyelesaian dari 2x + 3y = 12 dan x - y = 1.',
              '2. Harga 3 buku tulis dan 2 pensil adalah Rp19.000, sedangkan harga 2 buku tulis dan 5 pensil adalah Rp20.000. Hitung harga 1 buku tulis dan 1 pensil.',
              '3. Keliling sebuah persegi panjang adalah 44 cm. Jika panjangnya 6 cm lebih panjang dari lebarnya, tentukan luas persegi panjang tersebut.',
              '4. Diketahui x + y + z = 12, 2x - y + z = 9, dan x + 2y - z = 7. Tentukan nilai x, y, dan z!',
              '5. Tuliskan langkah pengerjaan secara runtut di buku tulis Anda, lalu unggah foto hasil pekerjaan yang terang dan terbaca jelas.',
            ],
          },
        ],
      }),
    },
    {
      filename: 'contoh-bahasa-indonesia-teks-eksposisi.pdf',
      originalName: 'Tugas_Analisis_Teks_Eksposisi_Bahasa_Indonesia.pdf',
      buffer: buildEducationalPdfBuffer({
        subject: 'Bahasa Indonesia',
        title: 'Tugas Analisis Struktur & Kaidah Teks Eksposisi',
        subtitle: 'Materi Demonstrasi Tugas Akademikku - Baca teks bacaan singkat lalu jawab pertanyaan analisis',
        sections: [
          {
            heading: 'A. Teks Bacaan: Bank Sampah Sekolah untuk Kebiasaan Hijau',
            paragraphs: [
              'Pengelolaan sampah plastik di lingkungan sekolah perlu dilakukan secara sistematis sejak dini. Melalui program bank sampah kelas, siswa tidak hanya belajar memilah limbah organik dan anorganik, tetapi juga memahami nilai ekonomi daur ulang.',
              'Data kegiatan kebersihan sekolah menunjukkan bahwa pemilahan botol plastik dan kertas bekas dapat mengurangi volume sampah harian hingga 40 persen. Selain menjaga kebersihan ruang kelas, hasil pengelolaan dapat mendukung kegiatan OSIS.',
              'Oleh karena itu, partisipasi aktif seluruh warga sekolah dalam memilah sampah merupakan langkah nyata membangun budaya peduli lingkungan yang berkelanjutan.',
            ],
          },
          {
            heading: 'B. Instruksi Tugas',
            paragraphs: [
              '1. Tentukan bagian Tesis, Rangkaian Argumen, dan Penegasan Ulang dari teks di atas.',
              '2. Temukan 3 kata istilah bidang lingkungan beserta maknanya.',
              '3. Tuliskan hasil analisis pada buku tugas (lalu foto) atau unggah dalam dokumen PDF/Word.',
            ],
          },
        ],
      }),
    },
    {
      filename: 'contoh-bahasa-inggris-descriptive-text.pdf',
      originalName: 'Latihan_Descriptive_Text_Bahasa_Inggris.pdf',
      buffer: buildEducationalPdfBuffer({
        subject: 'Bahasa Inggris',
        title: 'Practice Worksheet: Descriptive Text',
        subtitle: 'Tugas Akademikku Demonstration Material - Read the model text and complete the tasks',
        sections: [
          {
            heading: 'A. Model Text: The School Botanical Corner',
            paragraphs: [
              'Behind our science laboratory lies a peaceful botanical corner shaded by tall tamarind trees. Stone pathways wind gently past rows of labeled medicinal herbs, orchids, and bright hibiscus bushes.',
              'Every morning, sunlight filters through the green leaves and illuminates wooden benches where students read notes or sketch leaf structures. The air feels cool and carries the fresh scent of damp soil.',
            ],
          },
          {
            heading: 'B. Exercises',
            paragraphs: [
              '1. Identify the Identification paragraph and the Description paragraph from the text above.',
              '2. List five sensory adjectives used by the writer to describe the location.',
              '3. Write a 150-200 word descriptive paragraph about a cultural site or favorite learning space in Indonesia using Simple Present Tense.',
              '4. You may write neatly in your notebook and upload clear photos, or submit a PDF/Word file.',
            ],
          },
        ],
      }),
    },
    {
      filename: 'contoh-ipa-sistem-pencernaan.pdf',
      originalName: 'Lembar_Kerja_Sistem_Pencernaan_Manusia_IPA.pdf',
      buffer: buildEducationalPdfBuffer({
        subject: 'IPA / Biologi',
        title: 'Lembar Kerja Siswa: Sistem Pencernaan Manusia',
        subtitle: 'Materi Demonstrasi Tugas Akademikku - Identifikasi organ, enzim, dan proses pencernaan',
        sections: [
          {
            heading: 'A. Tujuan Pembelajaran',
            paragraphs: [
              'Siswa mampu membedakan pencernaan mekanik dan kimiawi serta menjelaskan fungsi enzim pada rongga mulut, lambung, dan usus halus.',
            ],
          },
          {
            heading: 'B. Pertanyaan Lembar Kerja',
            paragraphs: [
              '1. Jelaskan perbedaan pencernaan mekanik dan kimiawi yang terjadi di dalam rongga mulut beserta peran enzim amilase (ptialin).',
              '2. Sebutkan tiga zat utama dalam getah lambung (HCl, pepsin, renin) beserta fungsi masing-masing.',
              '3. Mengapa dinding usus halus memiliki lipatan dan vili (jonjot usus)? Jelaskan kaitannya dengan penyerapan sari makanan.',
              '4. Buat tabel ringkas organ pencernaan mulai dari mulut hingga usus besar di buku tulis Anda, lalu foto hasil pekerjaan untuk dikumpulkan.',
            ],
          },
        ],
      }),
    },
    {
      filename: 'contoh-ppkn-demokrasi.pdf',
      originalName: 'Tugas_Tentang_Demokrasi_PPKn.pdf',
      buffer: buildEducationalPdfBuffer({
        subject: 'PPKn',
        title: 'Tugas Analisis: Prinsip Demokrasi Pancasila',
        subtitle: 'Materi Demonstrasi Tugas Akademikku - Studi kasus musyawarah dan partisipasi pelajar',
        sections: [
          {
            heading: 'A. Pengantar Materi',
            paragraphs: [
              'Demokrasi Pancasila menekankan pengambilan keputusan melalui musyawarah untuk mufakat, penghormatan terhadap hak asasi manusia, kebebasan berpendapat yang bertanggung jawab, serta persatuan dalam keberagaman.',
            ],
          },
          {
            heading: 'B. Pertanyaan Analisis',
            paragraphs: [
              '1. Jelaskan 4 ciri utama pelaksanaan demokrasi di lingkungan sekolah.',
              '2. Bagaimana cara menyelesaikan perbedaan pendapat saat rapat pemilihan ketua OSIS atau kerja kelompok kelas secara demokratis?',
              '3. Berikan 2 contoh sikap menghargai hasil keputusan bersama meskipun usulan pribadi tidak terpilih.',
              '4. Kerjakan di buku catatan atau dokumen Word/PDF, lalu kumpulkan melalui Tugas Akademikku.',
            ],
          },
        ],
      }),
    },
    {
      filename: 'contoh-fisika-praktikum-elastisitas.pdf',
      originalName: 'Lembar_Praktikum_Fisika_Elastisitas_Energi.pdf',
      buffer: buildEducationalPdfBuffer({
        subject: 'Fisika',
        title: 'Lembar Kerja Fisika: Elastisitas & Energi Mekanik',
        subtitle: 'Materi Demonstrasi Tugas Akademikku - Gunakan satuan SI dalam seluruh perhitungan',
        sections: [
          {
            heading: 'A. Rumus Acuan',
            paragraphs: [
              'Hukum Hooke: F = k * Delta x. Energi Potensial Pegas: Ep = 1/2 * k * (Delta x)^2.',
              'Energi Mekanik: Em = Ek + Ep = 1/2 * m * v^2 + m * g * h (dengan g = 10 m/s^2).',
            ],
          },
          {
            heading: 'B. Soal Latihan & Analisis',
            paragraphs: [
              '1. Sebuah pegas bertambah panjang 4 cm ketika ditarik gaya 12 N. Hitung konstanta pegas k dalam N/m.',
              '2. Sebuah bola bermassa 0,5 kg jatuh bebas dari ketinggian 8 m. Hitung energi kinetik bola saat berada pada ketinggian 3 m di atas tanah.',
              '3. Tuliskan langkah diketahui, ditanya, dan jawab di buku tulis lalu unggah foto hasil pekerjaan atau dokumen PDF.',
            ],
          },
        ],
      }),
    },
  ];

  for (const pdf of samplePdfs) {
    await db
      .insert(uploadedFiles)
      .values({
        filename: pdf.filename,
        originalName: pdf.originalName,
        mimeType: 'application/pdf',
        sizeBytes: pdf.buffer.length,
        dataBase64: pdf.buffer.toString('base64'),
        uploadedBy: ctx.ameliaId,
      })
      .onConflictDoNothing();
  }

  // 2. Attach sample PDFs to any existing seeded assignments missing an attachment
  const allSubjects = await db
    .select()
    .from(subjects)
    .where(eq(subjects.schoolId, ctx.schoolId));

  const findSubjectByName = (names: string[]) =>
    allSubjects.find((s) =>
      names.some((n) => s.name.toLowerCase().includes(n.toLowerCase()))
    );

  const subjMat = findSubjectByName(['Matematika']);
  const subjIndo = findSubjectByName(['Bahasa Indonesia']);
  const subjBio = findSubjectByName(['Biologi', 'IPA']);
  const subjIng = findSubjectByName(['Bahasa Inggris']) ?? { id: ctx.subjInggrisId };
  const subjFis = findSubjectByName(['Fisika']) ?? { id: ctx.subjFisikaId };

  const attachIfMissing = async (subjId: number | undefined, fileUrl: string, fileName: string) => {
    if (!subjId) return;
    await db
      .update(assignments)
      .set({ attachmentUrl: fileUrl, attachmentName: fileName })
      .where(and(eq(assignments.subjectId, subjId), isNull(assignments.attachmentUrl)));
  };

  await attachIfMissing(
    subjMat?.id,
    '/api/files/contoh-matematika-persamaan-linear.pdf',
    'Soal_Latihan_Persamaan_Linear_Matematika.pdf'
  );
  await attachIfMissing(
    subjIndo?.id,
    '/api/files/contoh-bahasa-indonesia-teks-eksposisi.pdf',
    'Tugas_Analisis_Teks_Eksposisi_Bahasa_Indonesia.pdf'
  );
  await attachIfMissing(
    subjIng.id,
    '/api/files/contoh-bahasa-inggris-descriptive-text.pdf',
    'Latihan_Descriptive_Text_Bahasa_Inggris.pdf'
  );
  await attachIfMissing(
    subjBio?.id,
    '/api/files/contoh-ipa-sistem-pencernaan.pdf',
    'Lembar_Kerja_Sistem_Pencernaan_Manusia_IPA.pdf'
  );
  await attachIfMissing(
    subjFis.id,
    '/api/files/contoh-fisika-praktikum-elastisitas.pdf',
    'Lembar_Praktikum_Fisika_Elastisitas_Energi.pdf'
  );

  // Ensure PPKn subject exists for demo school (not assigned to Amelia's teacherSubjects)
  let subjPpkn = findSubjectByName(['PPKn', 'Pancasila']);
  if (!subjPpkn) {
    const [created] = await db
      .insert(subjects)
      .values({
        schoolId: ctx.schoolId,
        name: 'PPKn',
        code: 'PPKN',
        colorToken: 'indigo',
      })
      .returning();
    subjPpkn = created;
  }

  // Find Siti & Budi demo teachers for cross-subject sample materials (does not affect Amelia's scope)
  const sitiRows = await db.select().from(users).where(eq(users.username, 'siti_guru')).limit(1);
  const budiRows = await db.select().from(users).where(eq(users.username, 'budi_guru')).limit(1);
  const sitiId = sitiRows[0]?.id;
  const budiId = budiRows[0]?.id;

  const ensureSampleAssignment = async (params: {
    teacherId: number;
    subjectId: number;
    title: string;
    description: string;
    instructions: string;
    givenDate: string;
    dueDate: string;
    dueTime: string;
    attachmentUrl: string;
    attachmentName: string;
    allowedFormats: string[];
    extraNotes: string;
    classIds: number[];
  }) => {
    const existing = await db
      .select({ id: assignments.id })
      .from(assignments)
      .where(and(eq(assignments.teacherId, params.teacherId), eq(assignments.title, params.title)))
      .limit(1);
    if (existing.length > 0) return;

    const [created] = await db
      .insert(assignments)
      .values({
        teacherId: params.teacherId,
        subjectId: params.subjectId,
        title: params.title,
        description: params.description,
        instructions: params.instructions,
        givenDate: params.givenDate,
        dueDate: params.dueDate,
        dueTime: params.dueTime,
        attachmentUrl: params.attachmentUrl,
        attachmentName: params.attachmentName,
        allowedFormats: params.allowedFormats,
        extraNotes: params.extraNotes,
        allowResubmission: true,
        gradingEnabled: true,
        status: 'published',
      })
      .returning();

    await db.insert(assignmentRecipients).values(
      params.classIds.map((cId) => ({
        assignmentId: created.id,
        classId: cId,
      }))
    );
  };

  // Sample assignments for Matematika, IPA, PPKn, & B. Indonesia for XI IPA 1 & XI IPA 2
  if (sitiId && subjMat) {
    await ensureSampleAssignment({
      teacherId: sitiId,
      subjectId: subjMat.id,
      title: 'Latihan Persamaan Linear Dua & Tiga Variabel',
      description: 'Kerjakan soal latihan sistem persamaan linear pada lembar lampiran di buku tulis atau dokumen.',
      instructions:
        '1. Buka dan baca file Soal_Latihan_Persamaan_Linear_Matematika.pdf.\n2. Kerjakan soal nomor 1 sampai 4 secara runtut di buku tulis.\n3. Foto hasil pengerjaan buku tulis atau unggah file PDF jawaban Anda.',
      givenDate: '2026-12-17',
      dueDate: '2026-12-23',
      dueTime: '21:00',
      attachmentUrl: '/api/files/contoh-matematika-persamaan-linear.pdf',
      attachmentName: 'Soal_Latihan_Persamaan_Linear_Matematika.pdf',
      allowedFormats: ['image', 'pdf', 'docx'],
      extraNotes: 'Foto tulisan buku catatan diperbolehkan selama terang dan terbaca.',
      classIds: [ctx.kelasXI1Id, ctx.kelasXI2Id],
    });
  }

  if (budiId && subjBio) {
    await ensureSampleAssignment({
      teacherId: budiId,
      subjectId: subjBio.id,
      title: 'Lembar Kerja IPA: Sistem Pencernaan Manusia',
      description: 'Lengkapi tabel organ dan enzim pencernaan serta jawab pertanyaan analisis.',
      instructions:
        '1. Buka Lembar_Kerja_Sistem_Pencernaan_Manusia_IPA.pdf.\n2. Jawab 4 pertanyaan lembar kerja di buku tugas atau dokumen.\n3. Unggah foto buku tulis atau file PDF/Word melalui tombol kumpulkan.',
      givenDate: '2026-12-17',
      dueDate: '2026-12-24',
      dueTime: '23:59',
      attachmentUrl: '/api/files/contoh-ipa-sistem-pencernaan.pdf',
      attachmentName: 'Lembar_Kerja_Sistem_Pencernaan_Manusia_IPA.pdf',
      allowedFormats: ['image', 'pdf', 'docx', 'text'],
      extraNotes: 'Jika halaman buku lebih dari satu, Anda bisa mengunggah beberapa foto sekaligus.',
      classIds: [ctx.kelasXI1Id, ctx.kelasXI2Id],
    });
  }

  if (budiId && subjPpkn) {
    await ensureSampleAssignment({
      teacherId: budiId,
      subjectId: subjPpkn.id,
      title: 'Tugas PPKn: Demokrasi Pancasila di Lingkungan Sekolah',
      description: 'Analisis penerapan musyawarah mufakat dan partisipasi siswa dalam kehidupan sekolah.',
      instructions:
        '1. Baca materi pengantar pada file Tugas_Tentang_Demokrasi_PPKn.pdf.\n2. Jawab 3 pertanyaan studi kasus dengan contoh nyata.\n3. Kumpulkan berupa foto catatan, file dokumen, atau jawaban teks.',
      givenDate: '2026-12-17',
      dueDate: '2026-12-25',
      dueTime: '20:00',
      attachmentUrl: '/api/files/contoh-ppkn-demokrasi.pdf',
      attachmentName: 'Tugas_Tentang_Demokrasi_PPKn.pdf',
      allowedFormats: ['image', 'pdf', 'docx', 'text'],
      extraNotes: 'Gunakan bahasa Indonesia yang baik dan santun.',
      classIds: [ctx.kelasXI1Id, ctx.kelasXI2Id],
    });
  }

  if (budiId && subjIndo) {
    await ensureSampleAssignment({
      teacherId: budiId,
      subjectId: subjIndo.id,
      title: 'Tugas Analisis Teks Eksposisi: Kebiasaan Hijau Sekolah',
      description: 'Identifikasi struktur tesis, argumen, dan penegasan ulang pada contoh teks eksposisi.',
      instructions:
        '1. Unduh atau buka file Tugas_Analisis_Teks_Eksposisi_Bahasa_Indonesia.pdf.\n2. Tuliskan hasil identifikasi struktur teks dan istilah lingkungan.\n3. Unggah foto pekerjaan atau dokumen PDF/Word.',
      givenDate: '2026-12-17',
      dueDate: '2026-12-26',
      dueTime: '23:59',
      attachmentUrl: '/api/files/contoh-bahasa-indonesia-teks-eksposisi.pdf',
      attachmentName: 'Tugas_Analisis_Teks_Eksposisi_Bahasa_Indonesia.pdf',
      allowedFormats: ['image', 'pdf', 'docx', 'text'],
      extraNotes: 'Pastikan struktur teks dijelaskan secara berurutan.',
      classIds: [ctx.kelasXI2Id],
    });
  }

  // 3. Add 3 assignments in late December 2026 under Amelia Hasanah (visible on Teacher & Student Calendars, Lists, & Dashboards)
  await ensureSampleAssignment({
    teacherId: ctx.ameliaId,
    subjectId: ctx.subjInggrisId,
    title: 'Latihan Descriptive Text: Indonesian Cultural Heritage',
    description: 'Write a descriptive paragraph about an Indonesian cultural landmark based on the worksheet.',
    instructions:
      '1. Open Latihan_Descriptive_Text_Bahasa_Inggris.pdf to review the model text and exercises.\n2. Write your descriptive paragraph in your notebook (take clear photos) or upload a PDF/Word file.',
    givenDate: '2026-12-17',
    dueDate: '2026-12-27',
    dueTime: '23:59',
    attachmentUrl: '/api/files/contoh-bahasa-inggris-descriptive-text.pdf',
    attachmentName: 'Latihan_Descriptive_Text_Bahasa_Inggris.pdf',
    allowedFormats: ['image', 'pdf', 'docx', 'text'],
    extraNotes: 'Use vivid adjectives and Simple Present Tense.',
    classIds: [ctx.kelasXI1Id, ctx.kelasXI2Id],
  });

  await ensureSampleAssignment({
    teacherId: ctx.ameliaId,
    subjectId: ctx.subjFisikaId,
    title: 'Latihan Akhir Tahun: Usaha, Energi & Elastisitas Pegas',
    description: 'Kerjakan soal evaluasi penerapan Hukum Hooke dan kekekalan energi mekanik.',
    instructions:
      '1. Buka lembar soal Lembar_Praktikum_Fisika_Elastisitas_Energi.pdf.\n2. Kerjakan langkah diketahui, ditanya, dan jawab di buku tulis.\n3. Foto seluruh halaman jawaban atau unggah dokumen PDF.',
    givenDate: '2026-12-17',
    dueDate: '2026-12-29',
    dueTime: '21:00',
    attachmentUrl: '/api/files/contoh-fisika-praktikum-elastisitas.pdf',
    attachmentName: 'Lembar_Praktikum_Fisika_Elastisitas_Energi.pdf',
    allowedFormats: ['image', 'pdf', 'gdrive'],
    extraNotes: 'Pastikan satuan SI ditulis lengkap pada hasil akhir.',
    classIds: [ctx.kelasXI1Id, ctx.kelasXI2Id],
  });

  await ensureSampleAssignment({
    teacherId: ctx.ameliaId,
    subjectId: ctx.subjInggrisId,
    title: 'Project Akhir Desember: Reading Comprehension & Summary',
    description: 'Rangkum gagasan utama teks deskriptif dan lengkapi daftar kosakata akademik akhir semester.',
    instructions:
      '1. Pelajari kembali teks model pada Latihan_Descriptive_Text_Bahasa_Inggris.pdf.\n2. Buat ringkasan beserta 5 kosakata baru dan contoh kalimatnya.\n3. Kumpulkan melalui foto buku catatan, dokumen PDF/Word, atau jawaban teks.',
    givenDate: '2026-12-18',
    dueDate: '2026-12-30',
    dueTime: '23:59',
    attachmentUrl: '/api/files/contoh-bahasa-inggris-descriptive-text.pdf',
    attachmentName: 'Latihan_Descriptive_Text_Bahasa_Inggris.pdf',
    allowedFormats: ['image', 'pdf', 'docx', 'text'],
    extraNotes: 'Pengumpulan dapat berupa beberapa foto halaman buku tulis.',
    classIds: [ctx.kelasXI1Id, ctx.kelasXI2Id],
  });

  await migratePlaceholderSubmissionsToUploadedFiles();
}

function slugifyToken(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28) || 'siswa'
  );
}

async function migratePlaceholderSubmissionsToUploadedFiles(): Promise<void> {
  const placeholderPattern = /^https?:\/\/drive\.google\.com\/file\/d\/(demo-|amelia-)/i;

  const subRows = await db
    .select({
      id: submissions.id,
      assignmentId: submissions.assignmentId,
      studentId: submissions.studentId,
      fileUrl: submissions.fileUrl,
      fileName: submissions.fileName,
      driveLink: submissions.driveLink,
      textAnswer: submissions.textAnswer,
      history: submissions.history,
      submittedAt: submissions.submittedAt,
      isLate: submissions.isLate,
      version: submissions.version,
      studentName: users.fullName,
      assignmentTitle: assignments.title,
      subjectName: subjects.name,
    })
    .from(submissions)
    .innerJoin(users, eq(submissions.studentId, users.id))
    .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id));

  const targets = subRows.filter(
    (s) => !s.fileUrl && s.driveLink && placeholderPattern.test(s.driveLink.trim())
  );
  if (targets.length === 0) return;

  const studentIds = Array.from(new Set(targets.map((t) => t.studentId)));
  const memberRows = studentIds.length
    ? await db
        .select({
          studentId: classMembers.studentId,
          className: classes.name,
        })
        .from(classMembers)
        .innerJoin(classes, eq(classMembers.classId, classes.id))
        .where(inArray(classMembers.studentId, studentIds))
    : [];
  const classNameMap = new Map(memberRows.map((m) => [m.studentId, m.className]));

  for (let idx = 0; idx < targets.length; idx++) {
    const sub = targets[idx];
    const className = classNameMap.get(sub.studentId) ?? 'XI IPA';
    const studentSlug = slugifyToken(sub.studentName);
    const subjLower = sub.subjectName.toLowerCase();

    const generatedAttachments: {
      fileUrl: string;
      fileName: string;
      mimeType: string;
      kind: 'photo' | 'document';
    }[] = [];

    // Vary formats across submissions: multi-photo PNG notebook sheets, PDF, and DOCX
    if ((subjLower.includes('inggris') || subjLower.includes('indonesia')) && idx % 3 === 1) {
      const pdfFilename = `contoh-jawaban-sub-${sub.id}.pdf`;
      const pdfOriginal = `Jawaban_${studentSlug}_${slugifyToken(sub.subjectName)}.pdf`;
      const pdfBuf = buildEducationalPdfBuffer({
        subject: sub.subjectName,
        title: `Jawaban Tugas: ${sub.assignmentTitle}`,
        subtitle: `Siswa: ${sub.studentName} (${className})`,
        sections: [
          {
            heading: 'Ringkasan Pengerjaan Siswa',
            paragraphs: [
              sub.textAnswer ||
                `Seluruh butir soal pada ${sub.assignmentTitle} telah diselesaikan dengan terstruktur.`,
              'Lampiran ini tersimpan permanen di server Tugas Akademikku sehingga guru dapat langsung membuka dan memberi nilai.',
            ],
          },
          {
            heading: 'Uraian Jawaban',
            paragraphs: [
              '1. Identifikasi gagasan pokok dan argumen pendukung sesuai rubrik penilaian.',
              '2. Analisis kosakata akademik serta contoh penerapan dalam kalimat efektif.',
            ],
          },
        ],
      });

      await db
        .insert(uploadedFiles)
        .values({
          filename: pdfFilename,
          originalName: pdfOriginal,
          mimeType: 'application/pdf',
          sizeBytes: pdfBuf.length,
          dataBase64: pdfBuf.toString('base64'),
          uploadedBy: sub.studentId,
        })
        .onConflictDoNothing();

      generatedAttachments.push({
        fileUrl: `/api/files/${pdfFilename}`,
        fileName: pdfOriginal,
        mimeType: 'application/pdf',
        kind: 'document',
      });
    } else if (subjLower.includes('inggris') && idx % 3 === 2) {
      const docxFilename = `contoh-jawaban-sub-${sub.id}.docx`;
      const docxOriginal = `Jawaban_${studentSlug}_${slugifyToken(sub.subjectName)}.docx`;
      const docxBuf = buildSampleDocxBuffer({
        title: `Hasil Pengerjaan: ${sub.assignmentTitle}`,
        studentName: sub.studentName,
        className,
        subjectName: sub.subjectName,
        paragraphs: [
          sub.textAnswer ||
            `Jawaban lengkap tugas ${sub.assignmentTitle} yang disusun oleh ${sub.studentName}.`,
          'Part 1: Identification & Main Idea - Explained clearly using Simple Present Tense.',
          'Part 2: Supporting Details & Vocabulary Summary - Five academic terms included with sample sentences.',
        ],
      });

      await db
        .insert(uploadedFiles)
        .values({
          filename: docxFilename,
          originalName: docxOriginal,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          sizeBytes: docxBuf.length,
          dataBase64: docxBuf.toString('base64'),
          uploadedBy: sub.studentId,
        })
        .onConflictDoNothing();

      generatedAttachments.push({
        fileUrl: `/api/files/${docxFilename}`,
        fileName: docxOriginal,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        kind: 'document',
      });
    } else {
      const pageCount = idx % 2 === 0 ? 2 : 1;
      for (let page = 1; page <= pageCount; page++) {
        const pngFilename = `contoh-foto-sub-${sub.id}-hal${page}.png`;
        const pngOriginal = `Foto_Buku_${studentSlug}_Hal${page}.png`;
        const pngLines =
          page === 1
            ? [
                `1. DIKETAHUI DATA SOAL DAN LANGKAH AWAL PENYELESAIAN.`,
                `   PENDEKATAN: ANALISIS RUMUS DAN SUBSTITUSI NILAI.`,
                subjLower.includes('fisika')
                  ? `   F = K * DELTA X => K = 12 / 0.04 = 300 N/M`
                  : subjLower.includes('matematika')
                    ? `   F'(X) = 6X^2 - 4X + 5, GRADIEN DI X = 1 ADALAH 7`
                    : `   PARAGRAF UTAMA DISUSUN SESUAI STRUKTUR TEKS.`,
                sub.textAnswer
                  ? `CATATAN: ${sub.textAnswer.slice(0, 95)}`
                  : `STATUS : DIKERJAKAN RAPI DI BUKU TULIS.`,
              ]
            : [
                `LANJUTAN HALAMAN 2 - PEMERIKSAAN HASIL AKHIR`,
                subjLower.includes('fisika')
                  ? `2. EP = 0.5 * 300 * (0.04)^2 = 0.24 JOULE`
                  : subjLower.includes('matematika')
                    ? `2. TITIK STASIONER DITEMUKAN PADA X = 2 DAN X = -1`
                    : `2. KESIMPULAN DAN DAFTAR KOSAKATA LENGKAP.`,
                `3. SEMUA SATUAN DAN LANGKAH TELAH DICEK ULANG.`,
              ];

        const pngBuf = buildNotebookPhotoPngBuffer({
          studentName: sub.studentName,
          className,
          subjectName: sub.subjectName,
          assignmentTitle: sub.assignmentTitle,
          pageLabel: `HAL ${page}/${pageCount}`,
          lines: pngLines,
        });

        await db
          .insert(uploadedFiles)
          .values({
            filename: pngFilename,
            originalName: pngOriginal,
            mimeType: 'image/png',
            sizeBytes: pngBuf.length,
            dataBase64: pngBuf.toString('base64'),
            uploadedBy: sub.studentId,
          })
          .onConflictDoNothing();

        generatedAttachments.push({
          fileUrl: `/api/files/${pngFilename}`,
          fileName: pngOriginal,
          mimeType: 'image/png',
          kind: 'photo',
        });
      }
    }

    const existingHistory = Array.isArray(sub.history) ? sub.history : [];
    const updatedHistory =
      existingHistory.length > 0
        ? existingHistory.map((entry, entryIdx) =>
            entryIdx === existingHistory.length - 1
              ? {
                  ...entry,
                  fileUrl: generatedAttachments[0]?.fileUrl ?? null,
                  fileName: generatedAttachments[0]?.fileName ?? null,
                  attachments: generatedAttachments,
                  driveLink: null,
                }
              : {
                  ...entry,
                  driveLink:
                    entry.driveLink && placeholderPattern.test(entry.driveLink)
                      ? null
                      : entry.driveLink,
                }
          )
        : [
            {
              version: Math.max(1, sub.version || 1),
              submittedAt: (sub.submittedAt ?? new Date()).toISOString(),
              fileUrl: generatedAttachments[0]?.fileUrl ?? null,
              fileName: generatedAttachments[0]?.fileName ?? null,
              attachments: generatedAttachments,
              driveLink: null,
              textAnswer: sub.textAnswer ?? null,
              isLate: sub.isLate,
            },
          ];

    await db
      .update(submissions)
      .set({
        fileUrl: generatedAttachments[0]?.fileUrl ?? null,
        fileName: generatedAttachments[0]?.fileName ?? null,
        driveLink: null,
        history: updatedHistory,
      })
      .where(eq(submissions.id, sub.id));
  }
}


