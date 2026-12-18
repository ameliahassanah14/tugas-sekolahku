import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';

import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  assignmentRecipients,
  assignments,
  classes,
  classMembers,
  notes,
  notifications,
  personalTasks,
  schools,
  subjects,
  submissionFeedback,
  submissions,
  teacherSubjects,
  uploadedFiles,
  users,
  workSchedules,
} from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import { hashPassword, signSessionToken, verifyPassword } from '../lib/auth-crypto.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  requireAdmin,
  requireAuth,
  requireStudent,
  requireTeacher,
} from '../middleware/auth.ts';
import type { AuthRequest, AuthenticatedUser } from '../middleware/auth.ts';

dotenv.config();

let uploadsDir = path.resolve(process.cwd(), 'uploads');
try {
  fs.mkdirSync(uploadsDir, { recursive: true });
} catch {
  uploadsDir = path.resolve(os.tmpdir(), 'tugas-sekolahku-uploads');
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
  } catch {
    // Ignore if filesystem is completely read-only
  }
}

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.txt',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
]);

const INLINE_SAFE_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.txt': 'text/plain; charset=utf-8',
};

const DOCUMENT_MIME_BY_EXT: Record<string, string> = {
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.heic', '.heif']);

function isImageFileRef(fileName?: string | null, fileUrl?: string | null, mimeType?: string | null): boolean {
  if (mimeType && mimeType.toLowerCase().startsWith('image/')) return true;
  const candidate = `${fileName || ''} ${fileUrl || ''}`.toLowerCase();
  return /\.(png|jpe?g|webp|gif|heic|heif)(\?|$|\s)/.test(candidate);
}

function isSafeAttachmentUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('/api/files/')) return !url.includes('..');
  return isSafeHttpUrl(url);
}

function normalizeAttachments(
  rawAttachments: unknown,
  fallbackFileUrl?: string | null,
  fallbackFileName?: string | null
) {
  const list: { fileUrl: string; fileName: string; mimeType?: string | null; kind?: 'photo' | 'document' }[] = [];
  if (Array.isArray(rawAttachments)) {
    for (const item of rawAttachments) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const fUrl = typeof rec.fileUrl === 'string' ? rec.fileUrl.trim() : '';
      const fName = typeof rec.fileName === 'string' ? rec.fileName.trim() : '';
      if (!fUrl || !isSafeAttachmentUrl(fUrl)) continue;
      const mimeType = typeof rec.mimeType === 'string' ? rec.mimeType : null;
      const kind: 'photo' | 'document' =
        rec.kind === 'photo' || rec.kind === 'document'
          ? rec.kind
          : isImageFileRef(fName, fUrl, mimeType)
            ? 'photo'
            : 'document';
      list.push({
        fileUrl: fUrl,
        fileName: fName || 'Lampiran Tugas',
        mimeType,
        kind,
      });
    }
  }
  if (list.length === 0 && fallbackFileUrl && isSafeAttachmentUrl(fallbackFileUrl)) {
    const kind: 'photo' | 'document' = isImageFileRef(fallbackFileName, fallbackFileUrl, null)
      ? 'photo'
      : 'document';
    list.push({
      fileUrl: fallbackFileUrl,
      fileName: fallbackFileName || 'Lampiran Tugas',
      mimeType: null,
      kind,
    });
  }
  return list;
}

function extractSubmissionAttachments(
  history: unknown,
  fallbackFileUrl?: string | null,
  fallbackFileName?: string | null
) {
  const historyArr = Array.isArray(history) ? history : [];
  const latestEntry = historyArr.length > 0 ? historyArr[historyArr.length - 1] : null;
  const rawAtts =
    latestEntry &&
    typeof latestEntry === 'object' &&
    Array.isArray((latestEntry as Record<string, unknown>).attachments)
      ? (latestEntry as Record<string, unknown>).attachments
      : [];
  return normalizeAttachments(rawAtts, fallbackFileUrl, fallbackFileName);
}

function submissionContainsFileUrl(
  fileUrlField: string | null | undefined,
  history: unknown,
  targetFileUrl: string
): boolean {
  if (fileUrlField === targetFileUrl) return true;
  if (!Array.isArray(history)) return false;
  for (const entry of history) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (rec.fileUrl === targetFileUrl) return true;
    if (Array.isArray(rec.attachments)) {
      for (const att of rec.attachments) {
        if (att && typeof att === 'object' && (att as Record<string, unknown>).fileUrl === targetFileUrl) {
          return true;
        }
      }
    }
  }
  return false;
}

async function canUserAccessFile(
  user: AuthenticatedUser,
  fileUrl: string,
  uploadedBy: number | null
): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (uploadedBy !== null && uploadedBy === user.id) return true;

  // 1. Check assignment attachment access (teacher owns it OR student is in a targeted published class)
  const matchedAssignments = await db
    .select({
      id: assignments.id,
      teacherId: assignments.teacherId,
      status: assignments.status,
    })
    .from(assignments)
    .where(eq(assignments.attachmentUrl, fileUrl));

  if (matchedAssignments.length > 0) {
    if (user.role === 'teacher') {
      if (matchedAssignments.some((a) => a.teacherId === user.id)) return true;
    } else if (user.role === 'student') {
      const publishedIds = matchedAssignments
        .filter((a) => a.status === 'published')
        .map((a) => a.id);
      if (publishedIds.length > 0) {
        const myClasses = await db
          .select({ classId: classMembers.classId })
          .from(classMembers)
          .where(eq(classMembers.studentId, user.id));
        const myClassIds = myClasses.map((c) => c.classId);
        if (myClassIds.length > 0) {
          const recMatch = await db
            .select({ id: assignmentRecipients.id })
            .from(assignmentRecipients)
            .where(
              and(
                inArray(assignmentRecipients.assignmentId, publishedIds),
                inArray(assignmentRecipients.classId, myClassIds)
              )
            )
            .limit(1);
          if (recMatch.length > 0) return true;
        }
      }
    }
  }

  // 2. Check submission attachment access (student owns submission OR teacher owns the assignment)
  if (user.role === 'student') {
    const mySubs = await db
      .select({ fileUrl: submissions.fileUrl, history: submissions.history })
      .from(submissions)
      .where(eq(submissions.studentId, user.id));
    if (mySubs.some((s) => submissionContainsFileUrl(s.fileUrl, s.history, fileUrl))) {
      return true;
    }
  } else if (user.role === 'teacher') {
    const teacherSubs = await db
      .select({ fileUrl: submissions.fileUrl, history: submissions.history })
      .from(submissions)
      .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
      .where(eq(assignments.teacherId, user.id));
    if (teacherSubs.some((s) => submissionContainsFileUrl(s.fileUrl, s.history, fileUrl))) {
      return true;
    }
  }

  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isImageMime = Boolean(file.mimetype && file.mimetype.toLowerCase().startsWith('image/'));
    if (!ALLOWED_EXTENSIONS.has(ext) && !isImageMime) {
      return cb(new Error('Format file tidak didukung. Gunakan foto/gambar, PDF, Word, atau teks.'));
    }
    cb(null, true);
  },
});

function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseDeadlineMs(dueDate: string, dueTime: string): number {
  const safeTime = /^\d{2}:\d{2}$/.test(dueTime) ? dueTime : '23:59';
  const parsed = new Date(`${dueDate}T${safeTime}:00`);
  return Number.isNaN(parsed.getTime()) ? Date.now() + 86400000 : parsed.getTime();
}

async function getUserWithAssociations(user: AuthenticatedUser) {
  const schoolRows = user.schoolId
    ? await db.select().from(schools).where(eq(schools.id, user.schoolId)).limit(1)
    : [];

  let memberClasses: { id: number; name: string; gradeLevel: string }[] = [];
  let teachingSubjects: {
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    colorToken: string;
    classId: number;
    className: string;
  }[] = [];

  if (user.role === 'student') {
    memberClasses = await db
      .select({
        id: classes.id,
        name: classes.name,
        gradeLevel: classes.gradeLevel,
      })
      .from(classMembers)
      .innerJoin(classes, eq(classMembers.classId, classes.id))
      .where(eq(classMembers.studentId, user.id));
  } else {
    teachingSubjects = await db
      .select({
        subjectId: subjects.id,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        colorToken: subjects.colorToken,
        classId: classes.id,
        className: classes.name,
      })
      .from(teacherSubjects)
      .innerJoin(subjects, eq(teacherSubjects.subjectId, subjects.id))
      .innerJoin(classes, eq(teacherSubjects.classId, classes.id))
      .where(eq(teacherSubjects.teacherId, user.id));
  }

  return {
    ...user,
    school: schoolRows[0] ?? null,
    classes: memberClasses,
    teachingSubjects,
  };
}

export function createExpressApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'Tugas Akademikku',
      databaseConfigured: isDatabaseConfigured(),
    });
  });

  // Guard API routes if database environment variables are missing
  app.use('/api', (req: Request, res: Response, next) => {
    if (req.path === '/health') return next();
    if (!isDatabaseConfigured()) {
      return res.status(503).json({
        error:
          'Database belum dikonfigurasi pada server. Atur DATABASE_URL (atau SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME) di Environment Variables.',
      });
    }
    return next();
  });

  // Meta options for registration and dropdowns
  app.get('/api/meta/school-options', async (_req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const [allSchools, allClasses, allSubjects] = await Promise.all([
        db.select().from(schools).orderBy(asc(schools.name)),
        db.select().from(classes).orderBy(asc(classes.name)),
        db.select().from(subjects).orderBy(asc(subjects.name)),
      ]);
      res.json({ schools: allSchools, classes: allClasses, subjects: allSubjects });
    } catch (error) {
      console.error('Failed to load school options:', error);
      res.status(500).json({ error: 'Gagal memuat data sekolah dan kelas.' });
    }
  });

  // Public demo accounts list (no passwords or hashes)
  app.get('/api/auth/demo-accounts', async (_req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const demoUsers = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          username: users.username,
          role: users.role,
          studentNumber: users.studentNumber,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .orderBy(asc(users.role), asc(users.id));

      res.json({
        accounts: demoUsers.filter(
          (u) => u.email.endsWith('@sekolahku.id') || u.email === 'ameliahassanah14@gmail.com'
        ),
      });
    } catch (error) {
      console.error('Failed to load demo accounts:', error);
      res.status(500).json({ error: 'Gagal memuat akun demonstrasi.' });
    }
  });

  // Register (Teacher or Student)
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const {
        role,
        fullName,
        email,
        username,
        password,
        schoolName,
        subjectName,
        className,
        studentNumber,
      } = req.body ?? {};

      if (role !== 'teacher' && role !== 'student') {
        return res.status(400).json({ error: 'Pilih peran akun Siswa atau Guru.' });
      }
      if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
        return res.status(400).json({ error: 'Nama lengkap wajib diisi minimal 2 karakter.' });
      }
      if (!password || typeof password !== 'string' || password.length < 5) {
        return res.status(400).json({ error: 'Password minimal 5 karakter.' });
      }

      const slugBase = fullName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'pengguna';

      const normalizedUsername =
        username && typeof username === 'string' && username.trim().length >= 3
          ? username.trim().toLowerCase()
          : `${slugBase}_${crypto.randomBytes(2).toString('hex')}`;

      const normalizedEmail =
        email && typeof email === 'string' && email.includes('@')
          ? email.trim().toLowerCase()
          : `${normalizedUsername}@sekolahku.local`;

      const existingEmail = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (existingEmail.length > 0) {
        return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk.' });
      }

      const existingUsername = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, normalizedUsername))
        .limit(1);
      if (existingUsername.length > 0) {
        return res.status(409).json({ error: 'Username sudah digunakan.' });
      }

      // Find or create school
      const targetSchoolName = (schoolName || 'SMA Nusantara Cendekia').trim();
      const schoolRows = await db
        .select()
        .from(schools)
        .where(eq(schools.name, targetSchoolName))
        .limit(1);
      let schoolId = schoolRows[0]?.id;
      if (!schoolId) {
        const [newSchool] = await db
          .insert(schools)
          .values({
            name: targetSchoolName,
            code: `SCH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          })
          .returning();
        schoolId = newSchool.id;
      }

      const passwordHash = hashPassword(password);
      const uid = `local:${crypto.randomUUID()}`;

      const [newUser] = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          username: normalizedUsername,
          passwordHash,
          fullName: fullName.trim(),
          role,
          schoolId,
          studentNumber: role === 'student' ? (studentNumber || '').trim() || null : null,
        })
        .returning();

      if (role === 'student' || role === 'teacher') {
        const targetClassName = (className || 'XI IPA 1').trim();
        const classRows = await db
          .select()
          .from(classes)
          .where(and(eq(classes.schoolId, schoolId), eq(classes.name, targetClassName)))
          .limit(1);
        let classId = classRows[0]?.id;
        if (!classId) {
          const [createdClass] = await db
            .insert(classes)
            .values({
              schoolId,
              name: targetClassName,
              gradeLevel: targetClassName.split(' ')[0] || 'XI',
            })
            .returning();
          classId = createdClass.id;
        }

        if (role === 'student') {
          await db
            .insert(classMembers)
            .values({ classId, studentId: newUser.id })
            .onConflictDoNothing();
        } else {
          const targetSubjectName = (subjectName || 'Matematika Wajib').trim();
          const subjRows = await db
            .select()
            .from(subjects)
            .where(and(eq(subjects.schoolId, schoolId), eq(subjects.name, targetSubjectName)))
            .limit(1);
          let subjectId = subjRows[0]?.id;
          if (!subjectId) {
            const [createdSubj] = await db
              .insert(subjects)
              .values({
                schoolId,
                name: targetSubjectName,
                code: targetSubjectName.slice(0, 4).toUpperCase(),
                colorToken: 'sky',
              })
              .returning();
            subjectId = createdSubj.id;
          }
          await db
            .insert(teacherSubjects)
            .values({
              teacherId: newUser.id,
              subjectId,
              classId,
            })
            .onConflictDoNothing();
        }
      }

      const token = signSessionToken({
        userId: newUser.id,
        uid: newUser.uid,
        role: newUser.role as 'teacher' | 'student' | 'admin',
      });

      const fullProfile = await getUserWithAssociations({
        id: newUser.id,
        uid: newUser.uid,
        email: newUser.email,
        username: newUser.username,
        fullName: newUser.fullName,
        role: newUser.role as 'teacher' | 'student' | 'admin',
        schoolId: newUser.schoolId,
        studentNumber: newUser.studentNumber,
        avatarUrl: newUser.avatarUrl,
        darkMode: newUser.darkMode,
        notifyBrowser: newUser.notifyBrowser,
        notifyBeforeHours: newUser.notifyBeforeHours,
      });

      res.status(201).json({ token, user: fullProfile });
    } catch (error) {
      console.error('Register failed:', error);
      res.status(500).json({ error: 'Pendaftaran gagal. Silakan coba lagi.' });
    }
  });

  // Login (Full Name, Username, or Email + Password + Role)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const { identifier, password, role } = req.body ?? {};

      if (!identifier || typeof identifier !== 'string') {
        return res.status(400).json({ error: 'Masukkan nama atau username Anda.' });
      }
      if (!password || typeof password !== 'string') {
        return res.status(400).json({ error: 'Masukkan password Anda.' });
      }
      if (role !== 'teacher' && role !== 'student') {
        return res.status(400).json({ error: 'Pilih jenis akun Siswa atau Guru.' });
      }

      const key = identifier.trim().toLowerCase();
      const allCandidates = await db.select().from(users);
      const found =
        allCandidates.find(
          (u) =>
            u.username.toLowerCase() === key ||
            u.email.toLowerCase() === key ||
            u.fullName.toLowerCase() === key
        ) ??
        allCandidates.find((u) => u.fullName.toLowerCase().includes(key) && u.role === role);

      if (!found) {
        return res.status(401).json({ error: 'Nama/username atau password salah.' });
      }
      const effectiveRole = found.role === 'admin' ? 'teacher' : found.role;
      if (effectiveRole !== role) {
        const roleLabel = effectiveRole === 'teacher' ? 'Guru' : 'Siswa';
        return res.status(403).json({
          error: `Akun ini terdaftar sebagai ${roleLabel}. Silakan pilih peran ${roleLabel}.`,
        });
      }
      if (!verifyPassword(password, found.passwordHash)) {
        return res.status(401).json({ error: 'Nama/username atau password salah.' });
      }

      const token = signSessionToken({
        userId: found.id,
        uid: found.uid,
        role: found.role as 'teacher' | 'student' | 'admin',
      });

      const fullProfile = await getUserWithAssociations({
        id: found.id,
        uid: found.uid,
        email: found.email,
        username: found.username,
        fullName: found.fullName,
        role: found.role as 'teacher' | 'student' | 'admin',
        schoolId: found.schoolId,
        studentNumber: found.studentNumber,
        avatarUrl: found.avatarUrl,
        darkMode: found.darkMode,
        notifyBrowser: found.notifyBrowser,
        notifyBeforeHours: found.notifyBeforeHours,
      });

      res.json({ token, user: fullProfile });
    } catch (error) {
      console.error('Login failed:', error);
      res.status(500).json({ error: 'Gagal memproses login.' });
    }
  });

  // Google Sign-In via Firebase ID Token
  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const { idToken, role, className, subjectName } = req.body ?? {};
      if (!idToken || typeof idToken !== 'string') {
        return res.status(400).json({ error: 'Token Google tidak valid.' });
      }
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = (decoded.email || '').toLowerCase();
      if (!email) {
        return res.status(400).json({ error: 'Akun Google tidak memiliki alamat email.' });
      }

      const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
      let targetUser = existing[0];

      if (!targetUser) {
        const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
        if (byEmail[0]) {
          const [updated] = await db
            .update(users)
            .set({ uid: decoded.uid, avatarUrl: byEmail[0].avatarUrl || decoded.picture || null })
            .where(eq(users.id, byEmail[0].id))
            .returning();
          targetUser = updated;
        }
      }

      if (!targetUser) {
        const chosenRole = role === 'teacher' ? 'teacher' : 'student';
        const defaultSchool = await db.select().from(schools).limit(1);
        const schoolId = defaultSchool[0]?.id ?? null;
        const baseUsername = email.split('@')[0].replace(/[^a-z0-9_]/g, '') || 'pengguna';
        const uniqueUsername = `${baseUsername}_${crypto.randomBytes(2).toString('hex')}`;

        const [created] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            email,
            username: uniqueUsername,
            fullName: decoded.name || baseUsername,
            role: chosenRole,
            schoolId,
            avatarUrl: decoded.picture || null,
          })
          .returning();
        targetUser = created;

        if (schoolId) {
          const defaultClass = await db
            .select()
            .from(classes)
            .where(eq(classes.schoolId, schoolId))
            .limit(1);
          const classId = defaultClass[0]?.id;
          if (chosenRole === 'student' && classId) {
            await db
              .insert(classMembers)
              .values({ classId, studentId: created.id })
              .onConflictDoNothing();
          } else if (chosenRole === 'teacher' && classId) {
            const subj = await db
              .select()
              .from(subjects)
              .where(eq(subjects.schoolId, schoolId))
              .limit(1);
            if (subj[0]) {
              await db
                .insert(teacherSubjects)
                .values({
                  teacherId: created.id,
                  subjectId: subj[0].id,
                  classId,
                })
                .onConflictDoNothing();
            }
          }
          void className;
          void subjectName;
        }
      }

      const fullProfile = await getUserWithAssociations({
        id: targetUser.id,
        uid: targetUser.uid,
        email: targetUser.email,
        username: targetUser.username,
        fullName: targetUser.fullName,
        role: targetUser.role as 'teacher' | 'student' | 'admin',
        schoolId: targetUser.schoolId,
        studentNumber: targetUser.studentNumber,
        avatarUrl: targetUser.avatarUrl,
        darkMode: targetUser.darkMode,
        notifyBrowser: targetUser.notifyBrowser,
        notifyBeforeHours: targetUser.notifyBeforeHours,
      });

      res.json({ token: idToken, user: fullProfile });
    } catch (error) {
      console.error('Google auth failed:', error);
      res.status(401).json({ error: 'Verifikasi Google Sign-In gagal.' });
    }
  });

  // Current user profile
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const fullProfile = await getUserWithAssociations(req.authUser!);
      res.json({ user: fullProfile });
    } catch (error) {
      console.error('Failed to get current profile:', error);
      res.status(500).json({ error: 'Gagal memuat profil pengguna.' });
    }
  });

  // Update profile & settings
  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const { fullName, darkMode, notifyBrowser, notifyBeforeHours, studentNumber } = req.body ?? {};
      const updates: Partial<typeof users.$inferInsert> = {};

      if (typeof fullName === 'string' && fullName.trim().length >= 2) {
        updates.fullName = fullName.trim();
      }
      if (typeof darkMode === 'boolean') {
        updates.darkMode = darkMode;
      }
      if (typeof notifyBrowser === 'boolean') {
        updates.notifyBrowser = notifyBrowser;
      }
      if (typeof notifyBeforeHours === 'number' && notifyBeforeHours >= 1 && notifyBeforeHours <= 168) {
        updates.notifyBeforeHours = Math.round(notifyBeforeHours);
      }
      if (user.role === 'student' && typeof studentNumber === 'string') {
        updates.studentNumber = studentNumber.trim() || null;
      }

      const [updated] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, user.id))
        .returning();

      const fullProfile = await getUserWithAssociations({
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        username: updated.username,
        fullName: updated.fullName,
        role: updated.role as 'teacher' | 'student' | 'admin',
        schoolId: updated.schoolId,
        studentNumber: updated.studentNumber,
        avatarUrl: updated.avatarUrl,
        darkMode: updated.darkMode,
        notifyBrowser: updated.notifyBrowser,
        notifyBeforeHours: updated.notifyBeforeHours,
      });

      res.json({ user: fullProfile });
    } catch (error) {
      console.error('Profile update failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui pengaturan profil.' });
    }
  });

  // File Upload endpoint (protected, persisted in PostgreSQL for Vercel serverless compatibility)
  app.post(
    '/api/upload',
    requireAuth,
    (req: AuthRequest, res: Response) => {
      upload.single('file')(req, res, async (err) => {
        if (err) {
          return res.status(400).json({ error: err.message || 'Gagal mengunggah file.' });
        }
        if (!req.file) {
          return res.status(400).json({ error: 'Tidak ada file yang dipilih.' });
        }
        try {
          const rawExt = path.extname(req.file.originalname || '').toLowerCase();
          const rawMime = (req.file.mimetype || '').toLowerCase();
          let safeExt = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : '.bin';
          if (safeExt === '.bin') {
            if (rawMime.startsWith('image/')) {
              if (rawMime.includes('png')) safeExt = '.png';
              else if (rawMime.includes('webp')) safeExt = '.webp';
              else if (rawMime.includes('gif')) safeExt = '.gif';
              else safeExt = '.jpg';
            } else if (rawMime === 'application/pdf') {
              safeExt = '.pdf';
            } else if (rawMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
              safeExt = '.docx';
            } else if (rawMime === 'application/msword') {
              safeExt = '.doc';
            } else if (rawMime.startsWith('text/plain')) {
              safeExt = '.txt';
            }
          }
          const generatedFilename = `${crypto.randomUUID()}${safeExt}`;
          const mimeType =
            INLINE_SAFE_MIME_BY_EXT[safeExt] ||
            DOCUMENT_MIME_BY_EXT[safeExt] ||
            req.file.mimetype ||
            'application/octet-stream';
          const kind: 'photo' | 'document' =
            IMAGE_EXTENSIONS.has(safeExt) || mimeType.toLowerCase().startsWith('image/')
              ? 'photo'
              : 'document';

          await db.insert(uploadedFiles).values({
            filename: generatedFilename,
            originalName: req.file.originalname || generatedFilename,
            mimeType,
            sizeBytes: req.file.size,
            dataBase64: req.file.buffer.toString('base64'),
            uploadedBy: req.authUser?.id ?? null,
          });

          try {
            const localPath = path.resolve(uploadsDir, generatedFilename);
            if (localPath.startsWith(uploadsDir + path.sep)) {
              fs.writeFileSync(localPath, req.file.buffer);
            }
          } catch {
            // Best-effort local disk cache; primary persistence is PostgreSQL
          }

          res.json({
            fileUrl: `/api/files/${generatedFilename}`,
            fileName: req.file.originalname || generatedFilename,
            mimeType,
            kind,
          });
        } catch (saveErr) {
          console.error('Upload save failed:', saveErr);
          res.status(500).json({ error: 'Gagal menyimpan file yang diunggah.' });
        }
      });
    }
  );

  // Authenticated, role-scoped file serving with PostgreSQL persistence & path confinement
  app.get('/api/files/:filename', requireAuth, async (req: AuthRequest, res: Response) => {
    const filename = path.basename(req.params.filename || '');
    if (!filename || filename.includes('..') || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return res.status(400).json({ error: 'Nama file tidak valid.' });
    }

    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    const ext = path.extname(filename).toLowerCase();
    const inlineMime = INLINE_SAFE_MIME_BY_EXT[ext];
    const fileUrl = `/api/files/${filename}`;

    try {
      await ensureSeeded();
      const rows = await db
        .select()
        .from(uploadedFiles)
        .where(eq(uploadedFiles.filename, filename))
        .limit(1);

      const record = rows[0] ?? null;
      const resolved = path.resolve(uploadsDir, filename);
      const hasLocalFile = resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved);

      if (!record && !hasLocalFile) {
        return res.status(404).json({ error: 'File tidak ditemukan.' });
      }

      const allowed = await canUserAccessFile(req.authUser!, fileUrl, record?.uploadedBy ?? null);
      if (!allowed) {
        return res.status(403).json({ error: 'Anda tidak memiliki izin untuk mengakses file ini.' });
      }

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');

      const resolvedMime =
        inlineMime || DOCUMENT_MIME_BY_EXT[ext] || record?.mimeType || 'application/octet-stream';
      const safeOriginalName = path
        .basename(record?.originalName || filename)
        .replace(/["\r\n]/g, '_');

      res.setHeader('Content-Type', resolvedMime);
      res.setHeader(
        'Content-Disposition',
        `${inlineMime && !forceDownload ? 'inline' : 'attachment'}; filename="${safeOriginalName}"`
      );

      if (record) {
        const buffer = Buffer.from(record.dataBase64, 'base64');
        return res.send(buffer);
      }

      return res.sendFile(resolved);
    } catch (error) {
      console.error('Load uploaded file failed:', error);
      return res.status(500).json({ error: 'Gagal memuat file.' });
    }
  });

  // =========================================================================
  // TEACHER ENDPOINTS
  // =========================================================================

  app.get('/api/teacher/meta', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const assignedPairs = await db
        .select({
          subjectId: teacherSubjects.subjectId,
          classId: teacherSubjects.classId,
        })
        .from(teacherSubjects)
        .where(eq(teacherSubjects.teacherId, user.id));

      const assignedClassIds = Array.from(new Set(assignedPairs.map((t) => t.classId)));
      const assignedSubjectIds = Array.from(new Set(assignedPairs.map((t) => t.subjectId)));

      const classFilter =
        assignedClassIds.length > 0
          ? inArray(classes.id, assignedClassIds)
          : user.schoolId
            ? eq(classes.schoolId, user.schoolId)
            : undefined;
      const subjFilter =
        assignedSubjectIds.length > 0
          ? inArray(subjects.id, assignedSubjectIds)
          : user.schoolId
            ? eq(subjects.schoolId, user.schoolId)
            : undefined;

      const [allClasses, allSubjects] = await Promise.all([
        db.select().from(classes).where(classFilter).orderBy(asc(classes.name)),
        db.select().from(subjects).where(subjFilter).orderBy(asc(subjects.name)),
      ]);
      res.json({
        classes: allClasses,
        subjects: allSubjects,
      });
    } catch (error) {
      console.error('Failed to load teacher meta:', error);
      res.status(500).json({ error: 'Gagal memuat daftar kelas dan mata pelajaran.' });
    }
  });

  app.get('/api/teacher/dashboard', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const teacherAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          status: assignments.status,
          givenDate: assignments.givenDate,
          dueDate: assignments.dueDate,
          dueTime: assignments.dueTime,
          subjectId: assignments.subjectId,
          subjectName: subjects.name,
          subjectColor: subjects.colorToken,
          createdAt: assignments.createdAt,
        })
        .from(assignments)
        .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(eq(assignments.teacherId, teacher.id))
        .orderBy(desc(assignments.createdAt));

      const assignmentIds = teacherAssignments.map((a) => a.id);
      if (assignmentIds.length === 0) {
        return res.json({
          stats: {
            totalAssignments: 0,
            totalRecipients: 0,
            submittedCount: 0,
            notSubmittedCount: 0,
            lateCount: 0,
            reviewedCount: 0,
          },
          recentAssignments: [],
          progressList: [],
          subjectProgress: [],
          recentActivities: [],
          upcomingDeadlines: [],
        });
      }

      const [recipientsRows, submissionRows] = await Promise.all([
        db
          .select({
            assignmentId: assignmentRecipients.assignmentId,
            classId: assignmentRecipients.classId,
            className: classes.name,
            studentId: classMembers.studentId,
            studentName: users.fullName,
          })
          .from(assignmentRecipients)
          .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
          .leftJoin(classMembers, eq(classMembers.classId, classes.id))
          .leftJoin(users, eq(classMembers.studentId, users.id))
          .where(inArray(assignmentRecipients.assignmentId, assignmentIds)),
        db
          .select({
            id: submissions.id,
            assignmentId: submissions.assignmentId,
            studentId: submissions.studentId,
            studentName: users.fullName,
            workStatus: submissions.workStatus,
            isLate: submissions.isLate,
            submittedAt: submissions.submittedAt,
            updatedAt: submissions.updatedAt,
          })
          .from(submissions)
          .innerJoin(users, eq(submissions.studentId, users.id))
          .where(inArray(submissions.assignmentId, assignmentIds))
          .orderBy(desc(submissions.updatedAt)),
      ]);

      const uniqueStudents = new Set<number>();
      const recipientsByAssignment = new Map<number, { classNames: Set<string>; studentIds: Set<number> }>();

      for (const r of recipientsRows) {
        if (!recipientsByAssignment.has(r.assignmentId)) {
          recipientsByAssignment.set(r.assignmentId, {
            classNames: new Set(),
            studentIds: new Set(),
          });
        }
        const entry = recipientsByAssignment.get(r.assignmentId)!;
        entry.classNames.add(r.className);
        if (r.studentId) {
          entry.studentIds.add(r.studentId);
          uniqueStudents.add(r.studentId);
        }
      }

      const submittedStatuses = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
      let totalExpectedSlots = 0;
      let totalSubmittedSlots = 0;
      let totalLateSlots = 0;
      let totalReviewedSlots = 0;

      const subsByAssignment = new Map<number, typeof submissionRows>();
      for (const s of submissionRows) {
        if (!subsByAssignment.has(s.assignmentId)) subsByAssignment.set(s.assignmentId, []);
        subsByAssignment.get(s.assignmentId)!.push(s);
      }

      const publishedAssignments = teacherAssignments.filter((a) => a.status === 'published');
      const subjectAgg = new Map<string, { subjectName: string; totalSlots: number; submittedSlots: number }>();

      const progressList = publishedAssignments.map((a) => {
        const rec = recipientsByAssignment.get(a.id);
        const totalStudents = rec?.studentIds.size ?? 0;
        const subs = subsByAssignment.get(a.id) ?? [];
        const submittedSubs = subs.filter((s) => submittedStatuses.has(s.workStatus));
        const lateSubs = submittedSubs.filter((s) => s.isLate || s.workStatus === 'late');
        const reviewedSubs = submittedSubs.filter((s) => s.workStatus === 'reviewed');

        totalExpectedSlots += totalStudents;
        totalSubmittedSlots += submittedSubs.length;
        totalLateSlots += lateSubs.length;
        totalReviewedSlots += reviewedSubs.length;

        if (!subjectAgg.has(a.subjectName)) {
          subjectAgg.set(a.subjectName, { subjectName: a.subjectName, totalSlots: 0, submittedSlots: 0 });
        }
        const sa = subjectAgg.get(a.subjectName)!;
        sa.totalSlots += totalStudents;
        sa.submittedSlots += submittedSubs.length;

        const pct = totalStudents > 0 ? Math.round((submittedSubs.length / totalStudents) * 100) : 0;

        return {
          id: a.id,
          title: a.title,
          subjectName: a.subjectName,
          classNames: Array.from(rec?.classNames ?? []),
          dueDate: a.dueDate,
          dueTime: a.dueTime,
          totalStudents,
          submittedCount: submittedSubs.length,
          lateCount: lateSubs.length,
          reviewedCount: reviewedSubs.length,
          percentage: pct,
        };
      });

      const subjectProgress = Array.from(subjectAgg.values()).map((s) => ({
        ...s,
        percentage: s.totalSlots > 0 ? Math.round((s.submittedSlots / s.totalSlots) * 100) : 0,
      }));

      const titleByAssignment = new Map(teacherAssignments.map((a) => [a.id, a]));
      const recentActivities: {
        id: string;
        studentName: string;
        assignmentTitle: string;
        subjectName: string;
        status: string;
        timestamp: string;
        assignmentId: number;
      }[] = [];

      for (const s of submissionRows.slice(0, 8)) {
        if (!submittedStatuses.has(s.workStatus)) continue;
        const a = titleByAssignment.get(s.assignmentId);
        if (!a) continue;
        recentActivities.push({
          id: `sub-${s.id}`,
          studentName: s.studentName,
          assignmentTitle: a.title,
          subjectName: a.subjectName,
          status: s.workStatus,
          timestamp: (s.submittedAt || s.updatedAt).toISOString(),
          assignmentId: a.id,
        });
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const upcomingSorted = publishedAssignments
        .filter((a) => a.dueDate >= todayStr)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const fallbackDeadlines = publishedAssignments
        .slice()
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate));

      res.json({
        stats: {
          totalAssignments: teacherAssignments.length,
          totalRecipients: uniqueStudents.size,
          submittedCount: totalSubmittedSlots,
          notSubmittedCount: Math.max(0, totalExpectedSlots - totalSubmittedSlots),
          lateCount: totalLateSlots,
          reviewedCount: totalReviewedSlots,
        },
        recentAssignments: teacherAssignments.slice(0, 5).map((a) => ({
          ...a,
          classNames: Array.from(recipientsByAssignment.get(a.id)?.classNames ?? []),
        })),
        progressList,
        subjectProgress,
        recentActivities,
        upcomingDeadlines: (upcomingSorted.length > 0 ? upcomingSorted : fallbackDeadlines).slice(0, 8),
      });
    } catch (error) {
      console.error('Teacher dashboard failed:', error);
      res.status(500).json({ error: 'Gagal memuat dashboard guru.' });
    }
  });

  app.get('/api/teacher/assignments', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const rows = await db
        .select({
          id: assignments.id,
          teacherId: assignments.teacherId,
          subjectId: assignments.subjectId,
          subjectName: subjects.name,
          subjectColor: subjects.colorToken,
          title: assignments.title,
          description: assignments.description,
          instructions: assignments.instructions,
          givenDate: assignments.givenDate,
          dueDate: assignments.dueDate,
          dueTime: assignments.dueTime,
          attachmentUrl: assignments.attachmentUrl,
          attachmentName: assignments.attachmentName,
          allowedFormats: assignments.allowedFormats,
          extraNotes: assignments.extraNotes,
          allowResubmission: assignments.allowResubmission,
          gradingEnabled: assignments.gradingEnabled,
          status: assignments.status,
          revisionNote: assignments.revisionNote,
          updatedAt: assignments.updatedAt,
          createdAt: assignments.createdAt,
        })
        .from(assignments)
        .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(eq(assignments.teacherId, teacher.id))
        .orderBy(desc(assignments.createdAt));

      const ids = rows.map((r) => r.id);
      if (ids.length === 0) return res.json({ assignments: [] });

      const [recRows, subRows] = await Promise.all([
        db
          .select({
            assignmentId: assignmentRecipients.assignmentId,
            classId: assignmentRecipients.classId,
            className: classes.name,
            studentId: classMembers.studentId,
          })
          .from(assignmentRecipients)
          .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
          .leftJoin(classMembers, eq(classMembers.classId, classes.id))
          .where(inArray(assignmentRecipients.assignmentId, ids)),
        db
          .select({
            assignmentId: submissions.assignmentId,
            workStatus: submissions.workStatus,
          })
          .from(submissions)
          .where(inArray(submissions.assignmentId, ids)),
      ]);

      const submittedStatuses = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
      const enriched = rows.map((a) => {
        const recs = recRows.filter((r) => r.assignmentId === a.id);
        const classIds = Array.from(new Set(recs.map((r) => r.classId)));
        const classNames = Array.from(new Set(recs.map((r) => r.className)));
        const totalStudents = new Set(recs.map((r) => r.studentId).filter(Boolean)).size;
        const subs = subRows.filter((s) => s.assignmentId === a.id && submittedStatuses.has(s.workStatus));

        return {
          ...a,
          classIds,
          classNames,
          totalStudents,
          submittedCount: subs.length,
        };
      });

      res.json({ assignments: enriched });
    } catch (error) {
      console.error('Get teacher assignments failed:', error);
      res.status(500).json({ error: 'Gagal memuat daftar tugas guru.' });
    }
  });

  app.post('/api/teacher/assignments', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const {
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
        status,
      } = req.body ?? {};

      if (!title || typeof title !== 'string' || title.trim().length < 3) {
        return res.status(400).json({ error: 'Judul tugas minimal 3 karakter.' });
      }
      if (!subjectId || !Number.isInteger(Number(subjectId))) {
        return res.status(400).json({ error: 'Pilih mata pelajaran.' });
      }
      if (!Array.isArray(classIds) || classIds.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal satu kelas penerima tugas.' });
      }
      if (!dueDate || typeof dueDate !== 'string') {
        return res.status(400).json({ error: 'Tanggal deadline pengumpulan wajib diisi.' });
      }

      const [created] = await db
        .insert(assignments)
        .values({
          teacherId: teacher.id,
          subjectId: Number(subjectId),
          title: title.trim(),
          description: (description || '').trim(),
          instructions: (instructions || '').trim(),
          givenDate: givenDate || new Date().toISOString().slice(0, 10),
          dueDate,
          dueTime: dueTime || '23:59',
          attachmentUrl: attachmentUrl || null,
          attachmentName: attachmentName || null,
          allowedFormats:
            Array.isArray(allowedFormats) && allowedFormats.length > 0
              ? allowedFormats
              : ['pdf', 'image', 'gdrive', 'text'],
          extraNotes: (extraNotes || '').trim(),
          allowResubmission: allowResubmission !== false,
          gradingEnabled: gradingEnabled !== false,
          status: status === 'draft' ? 'draft' : 'published',
        })
        .returning();

      const validClassIds = classIds.map((c: unknown) => Number(c)).filter((n) => Number.isInteger(n));
      await db.insert(assignmentRecipients).values(
        validClassIds.map((cId: number) => ({
          assignmentId: created.id,
          classId: cId,
        }))
      );

      if (created.status === 'published') {
        const recipients = await db
          .select({ studentId: classMembers.studentId })
          .from(classMembers)
          .where(inArray(classMembers.classId, validClassIds));
        const uniqueStudentIds = Array.from(new Set(recipients.map((r) => r.studentId)));
        if (uniqueStudentIds.length > 0) {
          await db.insert(notifications).values(
            uniqueStudentIds.map((sid) => ({
              userId: sid,
              type: 'assignment_new',
              title: 'Tugas Baru Dipublikasikan',
              message: `${teacher.fullName} memberikan tugas "${created.title}" (Deadline: ${created.dueDate} ${created.dueTime}).`,
              linkPath: `/assignments/${created.id}`,
            }))
          );
        }
      }

      res.status(201).json({ assignment: created });
    } catch (error) {
      console.error('Create assignment failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan tugas baru.' });
    }
  });

  app.patch('/api/teacher/assignments/:id', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const assignmentId = Number(req.params.id);
      if (!Number.isInteger(assignmentId)) {
        return res.status(400).json({ error: 'ID tugas tidak valid.' });
      }

      const existing = await db
        .select()
        .from(assignments)
        .where(and(eq(assignments.id, assignmentId), eq(assignments.teacherId, teacher.id)))
        .limit(1);

      if (!existing.length) {
        return res.status(404).json({ error: 'Tugas tidak ditemukan atau bukan milik Anda.' });
      }

      const prev = existing[0];
      const {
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
        status,
        revisionNote,
      } = req.body ?? {};

      const wasPublished = prev.status === 'published';
      const nextDueDate = dueDate ?? prev.dueDate;
      const nextDueTime = dueTime ?? prev.dueTime;
      const nextInstructions = typeof instructions === 'string' ? instructions.trim() : prev.instructions;

      let computedRevisionNote = revisionNote ?? prev.revisionNote;
      if (
        wasPublished &&
        (nextDueDate !== prev.dueDate ||
          nextDueTime !== prev.dueTime ||
          nextInstructions !== prev.instructions)
      ) {
        computedRevisionNote =
          (typeof revisionNote === 'string' && revisionNote.trim()) ||
          `Diperbarui oleh guru pada ${new Date().toLocaleDateString('id-ID')}: periksa kembali instruksi atau batas waktu pengumpulan.`;
      }

      const [updated] = await db
        .update(assignments)
        .set({
          title: typeof title === 'string' && title.trim() ? title.trim() : prev.title,
          subjectId: subjectId ? Number(subjectId) : prev.subjectId,
          description: typeof description === 'string' ? description.trim() : prev.description,
          instructions: nextInstructions,
          givenDate: givenDate ?? prev.givenDate,
          dueDate: nextDueDate,
          dueTime: nextDueTime,
          attachmentUrl: attachmentUrl !== undefined ? attachmentUrl : prev.attachmentUrl,
          attachmentName: attachmentName !== undefined ? attachmentName : prev.attachmentName,
          allowedFormats:
            Array.isArray(allowedFormats) && allowedFormats.length > 0
              ? allowedFormats
              : prev.allowedFormats,
          extraNotes: typeof extraNotes === 'string' ? extraNotes.trim() : prev.extraNotes,
          allowResubmission:
            typeof allowResubmission === 'boolean' ? allowResubmission : prev.allowResubmission,
          gradingEnabled:
            typeof gradingEnabled === 'boolean' ? gradingEnabled : prev.gradingEnabled,
          status: status === 'draft' || status === 'published' ? status : prev.status,
          revisionNote: computedRevisionNote,
          updatedAt: new Date(),
        })
        .where(eq(assignments.id, assignmentId))
        .returning();

      if (Array.isArray(classIds) && classIds.length > 0) {
        const validClassIds = classIds.map((c: unknown) => Number(c)).filter((n) => Number.isInteger(n));
        await db.delete(assignmentRecipients).where(eq(assignmentRecipients.assignmentId, assignmentId));
        await db.insert(assignmentRecipients).values(
          validClassIds.map((cId: number) => ({ assignmentId, classId: cId }))
        );
      }

      if (updated.status === 'published') {
        const recClasses = await db
          .select({ classId: assignmentRecipients.classId })
          .from(assignmentRecipients)
          .where(eq(assignmentRecipients.assignmentId, assignmentId));
        const cIds = recClasses.map((r) => r.classId);
        if (cIds.length > 0) {
          const members = await db
            .select({ studentId: classMembers.studentId })
            .from(classMembers)
            .where(inArray(classMembers.classId, cIds));
          const uniqueIds = Array.from(new Set(members.map((m) => m.studentId)));
          if (uniqueIds.length > 0) {
            await db.insert(notifications).values(
              uniqueIds.map((sid) => ({
                userId: sid,
                type: wasPublished ? 'assignment_updated' : 'assignment_new',
                title: wasPublished ? 'Pembaruan Tugas dari Guru' : 'Tugas Baru Dipublikasikan',
                message: wasPublished
                  ? `Tugas "${updated.title}" diperbarui (${updated.revisionNote || 'periksa detail terbaru'}).`
                  : `${teacher.fullName} mempublikasikan tugas "${updated.title}".`,
                linkPath: `/assignments/${updated.id}`,
              }))
            );
          }
        }
      }

      res.json({ assignment: updated });
    } catch (error) {
      console.error('Update assignment failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui tugas.' });
    }
  });

  app.delete('/api/teacher/assignments/:id', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const assignmentId = Number(req.params.id);
      const existing = await db
        .select()
        .from(assignments)
        .where(and(eq(assignments.id, assignmentId), eq(assignments.teacherId, teacher.id)))
        .limit(1);

      if (!existing.length) {
        return res.status(404).json({ error: 'Tugas tidak ditemukan atau bukan milik Anda.' });
      }

      await db.delete(assignments).where(eq(assignments.id, assignmentId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete assignment failed:', error);
      res.status(500).json({ error: 'Gagal menghapus tugas.' });
    }
  });

  app.get('/api/teacher/assignments/:id/detail', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const assignmentId = Number(req.params.id);
      const rows = await db
        .select({
          id: assignments.id,
          teacherId: assignments.teacherId,
          subjectId: assignments.subjectId,
          subjectName: subjects.name,
          subjectColor: subjects.colorToken,
          title: assignments.title,
          description: assignments.description,
          instructions: assignments.instructions,
          givenDate: assignments.givenDate,
          dueDate: assignments.dueDate,
          dueTime: assignments.dueTime,
          attachmentUrl: assignments.attachmentUrl,
          attachmentName: assignments.attachmentName,
          allowedFormats: assignments.allowedFormats,
          extraNotes: assignments.extraNotes,
          allowResubmission: assignments.allowResubmission,
          gradingEnabled: assignments.gradingEnabled,
          status: assignments.status,
          revisionNote: assignments.revisionNote,
        })
        .from(assignments)
        .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(and(eq(assignments.id, assignmentId), eq(assignments.teacherId, teacher.id)))
        .limit(1);

      if (!rows.length) {
        return res.status(404).json({ error: 'Tugas tidak ditemukan.' });
      }

      const roster = await db
        .select({
          studentId: users.id,
          fullName: users.fullName,
          studentNumber: users.studentNumber,
          avatarUrl: users.avatarUrl,
          classId: classes.id,
          className: classes.name,
        })
        .from(assignmentRecipients)
        .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
        .innerJoin(classMembers, eq(classMembers.classId, classes.id))
        .innerJoin(users, eq(classMembers.studentId, users.id))
        .where(eq(assignmentRecipients.assignmentId, assignmentId))
        .orderBy(asc(classes.name), asc(users.fullName));

      const subs = await db
        .select({
          id: submissions.id,
          studentId: submissions.studentId,
          workStatus: submissions.workStatus,
          fileUrl: submissions.fileUrl,
          fileName: submissions.fileName,
          driveLink: submissions.driveLink,
          textAnswer: submissions.textAnswer,
          version: submissions.version,
          history: submissions.history,
          submittedAt: submissions.submittedAt,
          isLate: submissions.isLate,
        })
        .from(submissions)
        .where(eq(submissions.assignmentId, assignmentId));

      const subIds = subs.map((s) => s.id);
      const feedbacks = subIds.length
        ? await db.select().from(submissionFeedback).where(inArray(submissionFeedback.submissionId, subIds))
        : [];

      const subMap = new Map(
        subs.map((s) => [
          s.studentId,
          {
            ...s,
            attachments: extractSubmissionAttachments(s.history, s.fileUrl, s.fileName),
          },
        ])
      );
      const fbMap = new Map(feedbacks.map((f) => [f.submissionId, f]));

      const seenStudent = new Set<number>();
      const studentsRoster = roster
        .filter((r) => {
          if (seenStudent.has(r.studentId)) return false;
          seenStudent.add(r.studentId);
          return true;
        })
        .map((r) => {
          const s = subMap.get(r.studentId) ?? null;
          const fb = s ? fbMap.get(s.id) ?? null : null;
          return {
            ...r,
            submission: s,
            feedback: fb,
          };
        });

      res.json({ assignment: rows[0], roster: studentsRoster });
    } catch (error) {
      console.error('Get teacher assignment detail failed:', error);
      res.status(500).json({ error: 'Gagal memuat detail penerima tugas.' });
    }
  });

  app.get('/api/teacher/submissions', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const teacherAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueDate: assignments.dueDate,
          dueTime: assignments.dueTime,
          status: assignments.status,
          gradingEnabled: assignments.gradingEnabled,
          subjectId: subjects.id,
          subjectName: subjects.name,
        })
        .from(assignments)
        .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(eq(assignments.teacherId, teacher.id))
        .orderBy(desc(assignments.createdAt));

      if (teacherAssignments.length === 0) {
        return res.json({ submissions: [], assignmentSummaries: [], notSubmittedItems: [] });
      }

      const assignmentIds = teacherAssignments.map((a) => a.id);
      const [subRows, recRosterRows] = await Promise.all([
        db
          .select({
            id: submissions.id,
            assignmentId: submissions.assignmentId,
            studentId: submissions.studentId,
            studentName: users.fullName,
            studentNumber: users.studentNumber,
            workStatus: submissions.workStatus,
            fileUrl: submissions.fileUrl,
            fileName: submissions.fileName,
            driveLink: submissions.driveLink,
            textAnswer: submissions.textAnswer,
            version: submissions.version,
            history: submissions.history,
            submittedAt: submissions.submittedAt,
            isLate: submissions.isLate,
          })
          .from(submissions)
          .innerJoin(users, eq(submissions.studentId, users.id))
          .where(inArray(submissions.assignmentId, assignmentIds))
          .orderBy(desc(submissions.submittedAt)),
        db
          .select({
            assignmentId: assignmentRecipients.assignmentId,
            classId: classes.id,
            className: classes.name,
            studentId: users.id,
            studentName: users.fullName,
            studentNumber: users.studentNumber,
          })
          .from(assignmentRecipients)
          .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
          .leftJoin(classMembers, eq(classMembers.classId, classes.id))
          .leftJoin(users, eq(classMembers.studentId, users.id))
          .where(inArray(assignmentRecipients.assignmentId, assignmentIds))
          .orderBy(asc(classes.name), asc(users.fullName)),
      ]);

      const submittedStatuses = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
      const activeSubs = subRows.filter((s) => submittedStatuses.has(s.workStatus));

      const studentIds = Array.from(new Set(activeSubs.map((s) => s.studentId)));
      const subIds = activeSubs.map((s) => s.id);

      const [memberRows, feedbackRows] = await Promise.all([
        studentIds.length
          ? db
              .select({
                studentId: classMembers.studentId,
                classId: classes.id,
                className: classes.name,
              })
              .from(classMembers)
              .innerJoin(classes, eq(classMembers.classId, classes.id))
              .where(inArray(classMembers.studentId, studentIds))
          : [],
        subIds.length
          ? db.select().from(submissionFeedback).where(inArray(submissionFeedback.submissionId, subIds))
          : [],
      ]);

      const assignmentMap = new Map(teacherAssignments.map((a) => [a.id, a]));
      const classMap = new Map(memberRows.map((m) => [m.studentId, m]));
      const fbMap = new Map(feedbackRows.map((f) => [f.submissionId, f]));

      const list = activeSubs.map((s) => {
        const a = assignmentMap.get(s.assignmentId)!;
        const c = classMap.get(s.studentId);
        const fb = fbMap.get(s.id) ?? null;
        return {
          ...s,
          attachments: extractSubmissionAttachments(s.history, s.fileUrl, s.fileName),
          assignmentTitle: a.title,
          subjectId: a.subjectId,
          subjectName: a.subjectName,
          gradingEnabled: a.gradingEnabled,
          classId: c?.classId ?? null,
          className: c?.className ?? '-',
          feedback: fb,
        };
      });

      const activeSubByPair = new Map<string, (typeof activeSubs)[number]>();
      for (const s of activeSubs) {
        activeSubByPair.set(`${s.assignmentId}:${s.studentId}`, s);
      }

      const notSubmittedItems: {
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
      }[] = [];

      const assignmentSummaries = teacherAssignments
        .filter((a) => a.status === 'published')
        .map((a) => {
          const rowsForAssign = recRosterRows.filter((r) => r.assignmentId === a.id);
          const classIds = Array.from(new Set(rowsForAssign.map((r) => r.classId)));
          const classNames = Array.from(new Set(rowsForAssign.map((r) => r.className)));

          const seenStudents = new Set<number>();
          const submittedStudents: {
            studentId: number;
            fullName: string;
            classId: number;
            className: string;
            workStatus: string;
            isLate: boolean;
          }[] = [];
          const notSubmittedStudents: {
            studentId: number;
            fullName: string;
            studentNumber: string | null;
            classId: number;
            className: string;
          }[] = [];

          for (const r of rowsForAssign) {
            if (!r.studentId || !r.studentName || seenStudents.has(r.studentId)) continue;
            seenStudents.add(r.studentId);
            const active = activeSubByPair.get(`${a.id}:${r.studentId}`);
            if (active) {
              submittedStudents.push({
                studentId: r.studentId,
                fullName: r.studentName,
                classId: r.classId,
                className: r.className,
                workStatus: active.workStatus,
                isLate: active.isLate,
              });
            } else {
              notSubmittedStudents.push({
                studentId: r.studentId,
                fullName: r.studentName,
                studentNumber: r.studentNumber,
                classId: r.classId,
                className: r.className,
              });
              notSubmittedItems.push({
                assignmentId: a.id,
                assignmentTitle: a.title,
                subjectId: a.subjectId,
                subjectName: a.subjectName,
                dueDate: a.dueDate,
                dueTime: a.dueTime,
                studentId: r.studentId,
                studentName: r.studentName,
                studentNumber: r.studentNumber,
                classId: r.classId,
                className: r.className,
                workStatus: 'not_started',
              });
            }
          }

          return {
            assignmentId: a.id,
            title: a.title,
            subjectId: a.subjectId,
            subjectName: a.subjectName,
            dueDate: a.dueDate,
            dueTime: a.dueTime,
            classIds,
            classNames,
            totalStudents: seenStudents.size,
            submittedCount: submittedStudents.length,
            notSubmittedCount: notSubmittedStudents.length,
            submittedStudents,
            notSubmittedStudents,
          };
        });

      res.json({ submissions: list, assignmentSummaries, notSubmittedItems });
    } catch (error) {
      console.error('Get teacher submissions failed:', error);
      res.status(500).json({ error: 'Gagal memuat daftar pengumpulan siswa.' });
    }
  });

  app.post('/api/teacher/submissions/:id/review', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const submissionId = Number(req.params.id);
      const { status, score, comment } = req.body ?? {};

      if (!['reviewing', 'reviewed', 'needs_revision'].includes(status)) {
        return res.status(400).json({ error: 'Status pemeriksaan tidak valid.' });
      }

      const subRows = await db
        .select({
          submissionId: submissions.id,
          studentId: submissions.studentId,
          assignmentId: submissions.assignmentId,
          assignmentTitle: assignments.title,
          teacherId: assignments.teacherId,
        })
        .from(submissions)
        .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
        .where(eq(submissions.id, submissionId))
        .limit(1);

      if (!subRows.length || subRows[0].teacherId !== teacher.id) {
        return res.status(404).json({ error: 'Pengumpulan tidak ditemukan atau bukan milik tugas Anda.' });
      }

      const parsedScore =
        score === null || score === undefined || score === ''
          ? null
          : Math.max(0, Math.min(100, Math.round(Number(score))));

      await db
        .update(submissions)
        .set({ workStatus: status, updatedAt: new Date() })
        .where(eq(submissions.id, submissionId));

      const [fb] = await db
        .insert(submissionFeedback)
        .values({
          submissionId,
          teacherId: teacher.id,
          score: parsedScore,
          comment: (comment || '').trim(),
          status,
        })
        .onConflictDoUpdate({
          target: submissionFeedback.submissionId,
          set: {
            teacherId: teacher.id,
            score: parsedScore,
            comment: (comment || '').trim(),
            status,
            updatedAt: new Date(),
          },
        })
        .returning();

      const statusText =
        status === 'reviewed'
          ? 'sudah diperiksa'
          : status === 'needs_revision'
            ? 'perlu diperbaiki'
            : 'sedang diperiksa';

      await db.insert(notifications).values({
        userId: subRows[0].studentId,
        type: 'feedback_given',
        title: `Status Tugas: ${status === 'reviewed' ? 'Sudah Diperiksa' : status === 'needs_revision' ? 'Perlu Diperbaiki' : 'Sedang Diperiksa'}`,
        message: `${teacher.fullName} menandai "${subRows[0].assignmentTitle}" ${statusText}${parsedScore !== null ? ` (Nilai: ${parsedScore})` : ''}.`,
        linkPath: `/assignments/${subRows[0].assignmentId}`,
      });

      res.json({ feedback: fb, workStatus: status });
    } catch (error) {
      console.error('Review submission failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan hasil pemeriksaan tugas.' });
    }
  });

  app.get('/api/teacher/analytics', requireAuth, requireTeacher, async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.authUser!;
      const teacherAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          status: assignments.status,
          subjectId: subjects.id,
          subjectName: subjects.name,
        })
        .from(assignments)
        .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(eq(assignments.teacherId, teacher.id));

      const published = teacherAssignments.filter((a) => a.status === 'published');
      const ids = published.map((a) => a.id);
      if (ids.length === 0) {
        return res.json({
          summary: { totalAssignments: 0, totalSubmissions: 0, pendingSubmissions: 0, averageRate: 0 },
          perAssignment: [],
          perSubject: [],
          perClass: [],
        });
      }

      const [recRows, subRows] = await Promise.all([
        db
          .select({
            assignmentId: assignmentRecipients.assignmentId,
            classId: classes.id,
            className: classes.name,
            studentId: classMembers.studentId,
          })
          .from(assignmentRecipients)
          .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
          .leftJoin(classMembers, eq(classMembers.classId, classes.id))
          .where(inArray(assignmentRecipients.assignmentId, ids)),
        db
          .select({
            assignmentId: submissions.assignmentId,
            studentId: submissions.studentId,
            workStatus: submissions.workStatus,
            isLate: submissions.isLate,
          })
          .from(submissions)
          .where(inArray(submissions.assignmentId, ids)),
      ]);

      const submittedSet = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
      let totalExpected = 0;
      let totalSubmitted = 0;

      const subjectAgg = new Map<string, { subjectName: string; totalSlots: number; submittedSlots: number }>();
      const classAgg = new Map<string, { className: string; totalSlots: number; submittedSlots: number; lateSlots: number }>();

      const perAssignment = published.map((a) => {
        const recs = recRows.filter((r) => r.assignmentId === a.id);
        const studentIds = new Set(recs.map((r) => r.studentId).filter(Boolean));
        const total = studentIds.size;
        const subs = subRows.filter((s) => s.assignmentId === a.id && submittedSet.has(s.workStatus));
        const late = subs.filter((s) => s.isLate || s.workStatus === 'late').length;

        totalExpected += total;
        totalSubmitted += subs.length;

        if (!subjectAgg.has(a.subjectName)) {
          subjectAgg.set(a.subjectName, { subjectName: a.subjectName, totalSlots: 0, submittedSlots: 0 });
        }
        const sa = subjectAgg.get(a.subjectName)!;
        sa.totalSlots += total;
        sa.submittedSlots += subs.length;

        const seenClasses = new Set<number>();
        for (const r of recs) {
          if (seenClasses.has(r.classId)) continue;
          seenClasses.add(r.classId);
          const classStudents = recs.filter((x) => x.classId === r.classId && x.studentId).map((x) => x.studentId!);
          const classSubs = subs.filter((s) => classStudents.includes(s.studentId));
          const classLate = classSubs.filter((s) => s.isLate || s.workStatus === 'late');

          if (!classAgg.has(r.className)) {
            classAgg.set(r.className, { className: r.className, totalSlots: 0, submittedSlots: 0, lateSlots: 0 });
          }
          const ca = classAgg.get(r.className)!;
          ca.totalSlots += classStudents.length;
          ca.submittedSlots += classSubs.length;
          ca.lateSlots += classLate.length;
        }

        return {
          id: a.id,
          title: a.title,
          subjectName: a.subjectName,
          totalStudents: total,
          submittedCount: subs.length,
          notSubmittedCount: Math.max(0, total - subs.length),
          lateCount: late,
          percentage: total > 0 ? Math.round((subs.length / total) * 100) : 0,
        };
      });

      res.json({
        summary: {
          totalAssignments: published.length,
          totalSubmissions: totalSubmitted,
          pendingSubmissions: Math.max(0, totalExpected - totalSubmitted),
          averageRate: totalExpected > 0 ? Math.round((totalSubmitted / totalExpected) * 100) : 0,
        },
        perAssignment,
        perSubject: Array.from(subjectAgg.values()).map((s) => ({
          ...s,
          percentage: s.totalSlots > 0 ? Math.round((s.submittedSlots / s.totalSlots) * 100) : 0,
        })),
        perClass: Array.from(classAgg.values()).map((c) => ({
          ...c,
          percentage: c.totalSlots > 0 ? Math.round((c.submittedSlots / c.totalSlots) * 100) : 0,
        })),
      });
    } catch (error) {
      console.error('Teacher analytics failed:', error);
      res.status(500).json({ error: 'Gagal memuat rekapitulasi guru.' });
    }
  });

  // =========================================================================
  // STUDENT ENDPOINTS
  // =========================================================================

  async function getStudentAssignmentsList(studentId: number) {
    const myClasses = await db
      .select({ classId: classMembers.classId, className: classes.name })
      .from(classMembers)
      .innerJoin(classes, eq(classMembers.classId, classes.id))
      .where(eq(classMembers.studentId, studentId));

    const classIds = myClasses.map((c) => c.classId);
    if (classIds.length === 0) return [];

    const recRows = await db
      .select({
        assignmentId: assignmentRecipients.assignmentId,
        className: classes.name,
      })
      .from(assignmentRecipients)
      .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
      .where(inArray(assignmentRecipients.classId, classIds));

    const assignmentIds = Array.from(new Set(recRows.map((r) => r.assignmentId)));
    if (assignmentIds.length === 0) return [];

    const rows = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        description: assignments.description,
        instructions: assignments.instructions,
        givenDate: assignments.givenDate,
        dueDate: assignments.dueDate,
        dueTime: assignments.dueTime,
        attachmentUrl: assignments.attachmentUrl,
        attachmentName: assignments.attachmentName,
        allowedFormats: assignments.allowedFormats,
        extraNotes: assignments.extraNotes,
        allowResubmission: assignments.allowResubmission,
        gradingEnabled: assignments.gradingEnabled,
        status: assignments.status,
        revisionNote: assignments.revisionNote,
        updatedAt: assignments.updatedAt,
        teacherId: users.id,
        teacherName: users.fullName,
        teacherAvatar: users.avatarUrl,
        subjectId: subjects.id,
        subjectName: subjects.name,
        subjectColor: subjects.colorToken,
      })
      .from(assignments)
      .innerJoin(users, eq(assignments.teacherId, users.id))
      .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
      .where(and(inArray(assignments.id, assignmentIds), eq(assignments.status, 'published')))
      .orderBy(asc(assignments.dueDate), asc(assignments.dueTime));

    const [mySubs, mySchedules] = await Promise.all([
      db
        .select()
        .from(submissions)
        .where(and(eq(submissions.studentId, studentId), inArray(submissions.assignmentId, assignmentIds))),
      db
        .select()
        .from(workSchedules)
        .where(and(eq(workSchedules.studentId, studentId), inArray(workSchedules.assignmentId, assignmentIds))),
    ]);

    const subIds = mySubs.map((s) => s.id);
    const fbRows = subIds.length
      ? await db.select().from(submissionFeedback).where(inArray(submissionFeedback.submissionId, subIds))
      : [];

    const subMap = new Map(mySubs.map((s) => [s.assignmentId, s]));
    const fbMap = new Map(fbRows.map((f) => [f.submissionId, f]));
    const schedMap = new Map(mySchedules.map((w) => [w.assignmentId, w]));

    return rows.map((a) => {
      const rawSub = subMap.get(a.id) ?? null;
      const sub = rawSub
        ? {
            ...rawSub,
            attachments: extractSubmissionAttachments(rawSub.history, rawSub.fileUrl, rawSub.fileName),
          }
        : null;
      const fb = sub ? fbMap.get(sub.id) ?? null : null;
      const sched = schedMap.get(a.id) ?? null;
      const classNames = Array.from(
        new Set(recRows.filter((r) => r.assignmentId === a.id).map((r) => r.className))
      );
      return {
        ...a,
        classNames,
        submission: sub,
        feedback: fb,
        schedule: sched,
        workStatus: sub?.workStatus ?? 'not_started',
      };
    });
  }

  app.get('/api/student/dashboard', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const [teacherAssignments, myPersonalTasks, mySchedules] = await Promise.all([
        getStudentAssignmentsList(student.id),
        db
          .select()
          .from(personalTasks)
          .where(eq(personalTasks.studentId, student.id))
          .orderBy(asc(personalTasks.dueDate)),
        db
          .select()
          .from(workSchedules)
          .where(eq(workSchedules.studentId, student.id))
          .orderBy(asc(workSchedules.scheduledDate), asc(workSchedules.scheduledTime)),
      ]);

      const submittedStatuses = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
      const submittedCount = teacherAssignments.filter((a) => submittedStatuses.has(a.workStatus)).length;
      const lateCount = teacherAssignments.filter(
        (a) => a.submission?.isLate || a.workStatus === 'late'
      ).length;
      const pendingCount = teacherAssignments.length - submittedCount;

      const urgentAssignments = teacherAssignments
        .filter((a) => !submittedStatuses.has(a.workStatus) || a.workStatus === 'needs_revision')
        .slice(0, 5);

      const recentFeedback = teacherAssignments
        .filter((a) => a.feedback && (a.feedback.comment || a.feedback.score !== null))
        .slice(0, 4);

      res.json({
        stats: {
          totalTeacherTasks: teacherAssignments.length,
          totalPersonalTasks: myPersonalTasks.length,
          submittedCount,
          pendingCount,
          lateCount,
          scheduledCount: mySchedules.filter((s) => s.status !== 'completed').length,
        },
        urgentAssignments,
        personalTasks: myPersonalTasks.slice(0, 4),
        upcomingSchedules: mySchedules.slice(0, 5),
        recentFeedback,
      });
    } catch (error) {
      console.error('Student dashboard failed:', error);
      res.status(500).json({ error: 'Gagal memuat dashboard siswa.' });
    }
  });

  app.get('/api/student/assignments', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const list = await getStudentAssignmentsList(req.authUser!.id);
      res.json({ assignments: list });
    } catch (error) {
      console.error('Student assignments failed:', error);
      res.status(500).json({ error: 'Gagal memuat daftar tugas siswa.' });
    }
  });

  app.get('/api/student/assignments/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const assignmentId = Number(req.params.id);
      const list = await getStudentAssignmentsList(req.authUser!.id);
      const found = list.find((a) => a.id === assignmentId);
      if (!found) {
        return res.status(404).json({ error: 'Tugas tidak ditemukan untuk kelas Anda.' });
      }
      res.json({ assignment: found });
    } catch (error) {
      console.error('Student assignment detail failed:', error);
      res.status(500).json({ error: 'Gagal memuat detail tugas.' });
    }
  });

  // Update personal progress status WITHOUT submitting
  app.patch('/api/student/assignments/:id/status', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const assignmentId = Number(req.params.id);
      const { workStatus } = req.body ?? {};

      if (!['not_started', 'in_progress', 'done_not_submitted'].includes(workStatus)) {
        return res.status(400).json({ error: 'Status pengerjaan tidak valid.' });
      }

      const list = await getStudentAssignmentsList(student.id);
      const target = list.find((a) => a.id === assignmentId);
      if (!target) {
        return res.status(404).json({ error: 'Tugas tidak ditemukan untuk kelas Anda.' });
      }

      if (
        target.submission &&
        ['submitted', 'late', 'reviewing', 'reviewed'].includes(target.submission.workStatus)
      ) {
        return res.status(400).json({ error: 'Tugas sudah dikirimkan kepada guru.' });
      }

      const [updated] = await db
        .insert(submissions)
        .values({
          assignmentId,
          studentId: student.id,
          workStatus,
        })
        .onConflictDoUpdate({
          target: [submissions.assignmentId, submissions.studentId],
          set: { workStatus, updatedAt: new Date() },
        })
        .returning();

      res.json({ submission: updated });
    } catch (error) {
      console.error('Update work status failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui status pengerjaan.' });
    }
  });

  // Submit or resubmit assignment
  app.post('/api/student/assignments/:id/submit', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const assignmentId = Number(req.params.id);
      const { fileUrl, fileName, attachments: rawAttachments, driveLink, textAnswer } = req.body ?? {};

      const list = await getStudentAssignmentsList(student.id);
      const target = list.find((a) => a.id === assignmentId);
      if (!target) {
        return res.status(404).json({ error: 'Tugas tidak ditemukan untuk kelas Anda.' });
      }

      const normalizedAttachments = normalizeAttachments(rawAttachments, fileUrl, fileName);
      const primaryFileUrl = normalizedAttachments[0]?.fileUrl ?? null;
      const primaryFileName = normalizedAttachments[0]?.fileName ?? null;

      if (
        normalizedAttachments.length === 0 &&
        !driveLink &&
        (!textAnswer || !String(textAnswer).trim())
      ) {
        return res.status(400).json({
          error: 'Unggah minimal satu foto atau dokumen, tautan valid, atau jawaban teks sebelum mengirim.',
        });
      }

      // Verify every /api/files/... attachment actually exists in persistent storage
      const internalFilenames = normalizedAttachments
        .map((att) => att.fileUrl)
        .filter((u) => u.startsWith('/api/files/'))
        .map((u) => path.basename(u.split('?')[0]));

      if (internalFilenames.length > 0) {
        const storedRows = await db
          .select({ filename: uploadedFiles.filename })
          .from(uploadedFiles)
          .where(inArray(uploadedFiles.filename, internalFilenames));
        const storedSet = new Set(storedRows.map((r) => r.filename));
        const missing = internalFilenames.filter((fname) => {
          if (storedSet.has(fname)) return false;
          const resolved = path.resolve(uploadsDir, fname);
          return !(resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved));
        });
        if (missing.length > 0) {
          return res.status(400).json({
            error: 'Sebagian file belum tersimpan di server. Silakan unggah ulang foto atau dokumen Anda sebelum mengirim.',
          });
        }
      }

      const trimmedDriveLink = typeof driveLink === 'string' ? driveLink.trim() : '';
      if (trimmedDriveLink) {
        if (!isSafeHttpUrl(trimmedDriveLink)) {
          return res.status(400).json({ error: 'Tautan eksternal harus diawali http:// atau https://.' });
        }
        const isPlaceholderDrive =
          /^https?:\/\/drive\.google\.com\/file\/d\/(demo-|amelia-|\.\.\.)/i.test(trimmedDriveLink) ||
          (/drive\.google\.com\/file\/d\/([^/?#]+)/i.test(trimmedDriveLink) &&
            (trimmedDriveLink.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i)?.[1]?.length ?? 0) < 12);
        if (isPlaceholderDrive) {
          return res.status(400).json({
            error: 'Tautan Google Drive tidak valid. Silakan unggah foto atau file PDF/Word langsung di form pengumpulan.',
          });
        }
      }

      const existing = target.submission;
      const alreadySubmitted =
        existing && ['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision'].includes(existing.workStatus);

      if (alreadySubmitted && !target.allowResubmission && existing?.workStatus !== 'needs_revision') {
        return res.status(400).json({ error: 'Guru tidak mengizinkan pengumpulan ulang pada tugas ini.' });
      }

      const deadlineMs = parseDeadlineMs(target.dueDate, target.dueTime);
      const now = new Date();
      const isLate = now.getTime() > deadlineMs;
      const nextStatus = isLate ? 'late' : 'submitted';
      const nextVersion = (existing?.version ?? 0) + 1;

      const nextHistory = [
        ...(existing?.history ?? []),
        {
          version: nextVersion,
          submittedAt: now.toISOString(),
          fileUrl: primaryFileUrl,
          fileName: primaryFileName,
          attachments: normalizedAttachments,
          driveLink: driveLink ? driveLink.trim() : null,
          textAnswer: textAnswer ? String(textAnswer).trim() : null,
          isLate,
        },
      ];

      const [saved] = await db
        .insert(submissions)
        .values({
          assignmentId,
          studentId: student.id,
          workStatus: nextStatus,
          fileUrl: primaryFileUrl,
          fileName: primaryFileName,
          driveLink: driveLink ? driveLink.trim() : null,
          textAnswer: textAnswer ? String(textAnswer).trim() : null,
          version: nextVersion,
          history: nextHistory,
          submittedAt: now,
          isLate,
        })
        .onConflictDoUpdate({
          target: [submissions.assignmentId, submissions.studentId],
          set: {
            workStatus: nextStatus,
            fileUrl: primaryFileUrl,
            fileName: primaryFileName,
            driveLink: driveLink ? driveLink.trim() : null,
            textAnswer: textAnswer ? String(textAnswer).trim() : null,
            version: nextVersion,
            history: nextHistory,
            submittedAt: now,
            isLate,
            updatedAt: now,
          },
        })
        .returning();

      // Mark any linked schedule completed
      await db
        .update(workSchedules)
        .set({ status: 'completed', updatedAt: now })
        .where(
          and(
            eq(workSchedules.studentId, student.id),
            eq(workSchedules.assignmentId, assignmentId)
          )
        );

      // Notify teacher
      await db.insert(notifications).values({
        userId: target.teacherId,
        type: 'submission_received',
        title: isLate ? 'Pengumpulan Terlambat Masuk' : alreadySubmitted ? 'Revisi Tugas Dikumpulkan' : 'Pengumpulan Tugas Masuk',
        message: `${student.fullName} mengumpulkan "${target.title}"${nextVersion > 1 ? ` (Revisi v${nextVersion})` : ''}.`,
        linkPath: '/submissions',
      });

      res.json({ submission: { ...saved, attachments: normalizedAttachments } });
    } catch (error) {
      console.error('Submit assignment failed:', error);
      res.status(500).json({ error: 'Gagal mengirim pengumpulan tugas.' });
    }
  });

  // Personal Tasks CRUD
  app.get('/api/student/personal-tasks', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(personalTasks)
        .where(eq(personalTasks.studentId, req.authUser!.id))
        .orderBy(asc(personalTasks.dueDate));
      res.json({ tasks: rows });
    } catch (error) {
      console.error('Load personal tasks failed:', error);
      res.status(500).json({ error: 'Gagal memuat tugas pribadi.' });
    }
  });

  app.post('/api/student/personal-tasks', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const { title, subjectName, description, dueDate, dueTime, priority, extraNotes, scheduledDate, scheduledTime } =
        req.body ?? {};
      if (!title || typeof title !== 'string' || title.trim().length < 2) {
        return res.status(400).json({ error: 'Judul tugas pribadi wajib diisi.' });
      }
      if (!dueDate) {
        return res.status(400).json({ error: 'Tanggal deadline wajib diisi.' });
      }

      const [created] = await db
        .insert(personalTasks)
        .values({
          studentId: student.id,
          title: title.trim(),
          subjectName: (subjectName || 'Umum').trim(),
          description: (description || '').trim(),
          dueDate,
          dueTime: dueTime || '23:59',
          priority: ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
          status: 'todo',
          extraNotes: (extraNotes || '').trim(),
        })
        .returning();

      if (scheduledDate && scheduledTime) {
        await db.insert(workSchedules).values({
          studentId: student.id,
          personalTaskId: created.id,
          scheduledDate,
          scheduledTime,
          reminderType: 'at_start',
          status: 'scheduled',
        });
      }

      res.status(201).json({ task: created });
    } catch (error) {
      console.error('Create personal task failed:', error);
      res.status(500).json({ error: 'Gagal menambahkan tugas pribadi.' });
    }
  });

  app.patch('/api/student/personal-tasks/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const id = Number(req.params.id);
      const existing = await db
        .select()
        .from(personalTasks)
        .where(and(eq(personalTasks.id, id), eq(personalTasks.studentId, student.id)))
        .limit(1);
      if (!existing.length) {
        return res.status(404).json({ error: 'Tugas pribadi tidak ditemukan.' });
      }
      const prev = existing[0];
      const { title, subjectName, description, dueDate, dueTime, priority, status, extraNotes } = req.body ?? {};
      const [updated] = await db
        .update(personalTasks)
        .set({
          title: typeof title === 'string' && title.trim() ? title.trim() : prev.title,
          subjectName: typeof subjectName === 'string' ? subjectName.trim() : prev.subjectName,
          description: typeof description === 'string' ? description.trim() : prev.description,
          dueDate: dueDate ?? prev.dueDate,
          dueTime: dueTime ?? prev.dueTime,
          priority: ['low', 'medium', 'high'].includes(priority) ? priority : prev.priority,
          status: ['todo', 'in_progress', 'done'].includes(status) ? status : prev.status,
          extraNotes: typeof extraNotes === 'string' ? extraNotes.trim() : prev.extraNotes,
          updatedAt: new Date(),
        })
        .where(eq(personalTasks.id, id))
        .returning();
      res.json({ task: updated });
    } catch (error) {
      console.error('Update personal task failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui tugas pribadi.' });
    }
  });

  app.delete('/api/student/personal-tasks/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(personalTasks)
        .where(and(eq(personalTasks.id, id), eq(personalTasks.studentId, req.authUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete personal task failed:', error);
      res.status(500).json({ error: 'Gagal menghapus tugas pribadi.' });
    }
  });

  // Work Schedules & Reminders
  app.get('/api/student/schedules', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const studentId = req.authUser!.id;
      const rows = await db
        .select()
        .from(workSchedules)
        .where(eq(workSchedules.studentId, studentId))
        .orderBy(asc(workSchedules.scheduledDate), asc(workSchedules.scheduledTime));

      const [myAssignments, myPersonal] = await Promise.all([
        getStudentAssignmentsList(studentId),
        db.select().from(personalTasks).where(eq(personalTasks.studentId, studentId)),
      ]);

      const aMap = new Map(myAssignments.map((a) => [a.id, a]));
      const pMap = new Map(myPersonal.map((p) => [p.id, p]));

      const enriched = rows.map((s) => {
        const a = s.assignmentId ? aMap.get(s.assignmentId) : null;
        const p = s.personalTaskId ? pMap.get(s.personalTaskId) : null;
        return {
          ...s,
          taskTitle: a?.title ?? p?.title ?? 'Tugas Terjadwal',
          subjectName: a?.subjectName ?? p?.subjectName ?? 'Pribadi',
          dueDate: a?.dueDate ?? p?.dueDate ?? s.scheduledDate,
          dueTime: a?.dueTime ?? p?.dueTime ?? '23:59',
          kind: a ? 'teacher' : 'personal',
        };
      });

      res.json({ schedules: enriched });
    } catch (error) {
      console.error('Get schedules failed:', error);
      res.status(500).json({ error: 'Gagal memuat jadwal pengerjaan.' });
    }
  });

  app.post('/api/student/schedules', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const { assignmentId, personalTaskId, scheduledDate, scheduledTime, reminderType } = req.body ?? {};
      if (!scheduledDate || !scheduledTime) {
        return res.status(400).json({ error: 'Tanggal dan jam pengerjaan wajib diisi.' });
      }
      if (!assignmentId && !personalTaskId) {
        return res.status(400).json({ error: 'Pilih tugas yang ingin dijadwalkan.' });
      }

      const validReminder = [
        'at_start',
        'one_hour_before_schedule',
        'one_day_before_deadline',
        'one_hour_before_deadline',
      ].includes(reminderType)
        ? reminderType
        : 'at_start';

      const [created] = await db
        .insert(workSchedules)
        .values({
          studentId: student.id,
          assignmentId: assignmentId ? Number(assignmentId) : null,
          personalTaskId: personalTaskId ? Number(personalTaskId) : null,
          scheduledDate,
          scheduledTime,
          reminderType: validReminder,
          status: 'scheduled',
          notified: false,
        })
        .returning();

      res.status(201).json({ schedule: created });
    } catch (error) {
      console.error('Create schedule failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan jadwal pengerjaan.' });
    }
  });

  app.patch('/api/student/schedules/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const student = req.authUser!;
      const id = Number(req.params.id);
      const { action, scheduledDate, scheduledTime, reminderType, status } = req.body ?? {};

      const existing = await db
        .select()
        .from(workSchedules)
        .where(and(eq(workSchedules.id, id), eq(workSchedules.studentId, student.id)))
        .limit(1);

      if (!existing.length) {
        return res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      }
      const prev = existing[0];
      let nextDate = scheduledDate ?? prev.scheduledDate;
      let nextTime = scheduledTime ?? prev.scheduledTime;
      let nextStatus = status ?? prev.status;

      if (action === 'start') {
        nextStatus = 'in_progress';
        if (prev.assignmentId) {
          await db
            .insert(submissions)
            .values({
              assignmentId: prev.assignmentId,
              studentId: student.id,
              workStatus: 'in_progress',
            })
            .onConflictDoUpdate({
              target: [submissions.assignmentId, submissions.studentId],
              set: { workStatus: 'in_progress', updatedAt: new Date() },
            });
        } else if (prev.personalTaskId) {
          await db
            .update(personalTasks)
            .set({ status: 'in_progress', updatedAt: new Date() })
            .where(eq(personalTasks.id, prev.personalTaskId));
        }
      } else if (action === 'snooze_1h') {
        const dt = new Date(`${prev.scheduledDate}T${prev.scheduledTime}:00`);
        dt.setHours(dt.getHours() + 1);
        nextDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        nextTime = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        nextStatus = 'snoozed';
      } else if (action === 'reschedule_tomorrow') {
        const dt = new Date(`${prev.scheduledDate}T${prev.scheduledTime}:00`);
        dt.setDate(dt.getDate() + 1);
        nextDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        nextStatus = 'scheduled';
      } else if (action === 'complete') {
        nextStatus = 'completed';
        if (prev.assignmentId) {
          const existingSub = await db
            .select()
            .from(submissions)
            .where(
              and(
                eq(submissions.assignmentId, prev.assignmentId),
                eq(submissions.studentId, student.id)
              )
            )
            .limit(1);
          const curStatus = existingSub[0]?.workStatus;
          if (!curStatus || curStatus === 'not_started' || curStatus === 'in_progress') {
            await db
              .insert(submissions)
              .values({
                assignmentId: prev.assignmentId,
                studentId: student.id,
                workStatus: 'done_not_submitted',
              })
              .onConflictDoUpdate({
                target: [submissions.assignmentId, submissions.studentId],
                set: { workStatus: 'done_not_submitted', updatedAt: new Date() },
              });
          }
        } else if (prev.personalTaskId) {
          await db
            .update(personalTasks)
            .set({ status: 'done', updatedAt: new Date() })
            .where(eq(personalTasks.id, prev.personalTaskId));
        }
      }

      const [updated] = await db
        .update(workSchedules)
        .set({
          scheduledDate: nextDate,
          scheduledTime: nextTime,
          reminderType: reminderType ?? prev.reminderType,
          status: nextStatus,
          notified: action === 'snooze_1h' || action === 'reschedule_tomorrow' ? false : prev.notified,
          updatedAt: new Date(),
        })
        .where(eq(workSchedules.id, id))
        .returning();

      res.json({ schedule: updated });
    } catch (error) {
      console.error('Update schedule failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui jadwal pengerjaan.' });
    }
  });

  app.delete('/api/student/schedules/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(workSchedules)
        .where(and(eq(workSchedules.id, id), eq(workSchedules.studentId, req.authUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete schedule failed:', error);
      res.status(500).json({ error: 'Gagal menghapus jadwal.' });
    }
  });

  // Student Notes CRUD
  app.get('/api/student/notes', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(notes)
        .where(eq(notes.studentId, req.authUser!.id))
        .orderBy(desc(notes.updatedAt));
      res.json({ notes: rows });
    } catch (error) {
      console.error('Load notes failed:', error);
      res.status(500).json({ error: 'Gagal memuat catatan pribadi.' });
    }
  });

  app.post('/api/student/notes', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const { title, category, content } = req.body ?? {};
      if (!title || typeof title !== 'string' || title.trim().length < 1) {
        return res.status(400).json({ error: 'Judul catatan wajib diisi.' });
      }
      const validCat = ['pelajaran', 'ide_tugas', 'kelompok', 'pengingat'].includes(category)
        ? category
        : 'pelajaran';
      const [created] = await db
        .insert(notes)
        .values({
          studentId: req.authUser!.id,
          title: title.trim(),
          category: validCat,
          content: (content || '').trim(),
        })
        .returning();
      res.status(201).json({ note: created });
    } catch (error) {
      console.error('Create note failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan catatan.' });
    }
  });

  app.patch('/api/student/notes/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const existing = await db
        .select()
        .from(notes)
        .where(and(eq(notes.id, id), eq(notes.studentId, req.authUser!.id)))
        .limit(1);
      if (!existing.length) {
        return res.status(404).json({ error: 'Catatan tidak ditemukan.' });
      }
      const prev = existing[0];
      const { title, category, content } = req.body ?? {};
      const [updated] = await db
        .update(notes)
        .set({
          title: typeof title === 'string' && title.trim() ? title.trim() : prev.title,
          category: ['pelajaran', 'ide_tugas', 'kelompok', 'pengingat'].includes(category)
            ? category
            : prev.category,
          content: typeof content === 'string' ? content.trim() : prev.content,
          updatedAt: new Date(),
        })
        .where(eq(notes.id, id))
        .returning();
      res.json({ note: updated });
    } catch (error) {
      console.error('Update note failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui catatan.' });
    }
  });

  app.delete('/api/student/notes/:id', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(notes)
        .where(and(eq(notes.id, id), eq(notes.studentId, req.authUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete note failed:', error);
      res.status(500).json({ error: 'Gagal menghapus catatan.' });
    }
  });

  // Student Statistics
  app.get('/api/student/analytics', requireAuth, requireStudent, async (req: AuthRequest, res: Response) => {
    try {
      const studentId = req.authUser!.id;
      const [teacherTasks, pTasks] = await Promise.all([
        getStudentAssignmentsList(studentId),
        db.select().from(personalTasks).where(eq(personalTasks.studentId, studentId)),
      ]);

      const submittedStatuses = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
      const submittedTeacher = teacherTasks.filter((t) => submittedStatuses.has(t.workStatus));
      const donePersonal = pTasks.filter((p) => p.status === 'done');
      const lateTeacher = teacherTasks.filter((t) => t.submission?.isLate || t.workStatus === 'late');

      const totalTasks = teacherTasks.length + pTasks.length;
      const completedTasks = submittedTeacher.length + donePersonal.length;
      const pendingTasks = Math.max(0, totalTasks - completedTasks);
      const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      // Group by subject
      const bySubjectMap = new Map<string, { subjectName: string; total: number; done: number }>();
      for (const t of teacherTasks) {
        if (!bySubjectMap.has(t.subjectName)) {
          bySubjectMap.set(t.subjectName, { subjectName: t.subjectName, total: 0, done: 0 });
        }
        const entry = bySubjectMap.get(t.subjectName)!;
        entry.total += 1;
        if (submittedStatuses.has(t.workStatus)) entry.done += 1;
      }

      // Weekly submission & schedule activity (last 7 days)
      const dayLabels = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
      const activityByDay: { label: string; date: string; submitted: number; due: number }[] = [];
      for (let i = -3; i <= 3; i++) {
        const d = new Date();
        d.setDate(d.getDate() + i);
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const submittedOnDay = teacherTasks.filter((t) => {
          const sDate = t.submission?.submittedAt?.toISOString().slice(0, 10);
          return sDate === dateStr;
        }).length;
        const dueOnDay =
          teacherTasks.filter((t) => t.dueDate === dateStr).length +
          pTasks.filter((p) => p.dueDate === dateStr).length;
        activityByDay.push({
          label: dayLabels[d.getDay()],
          date: dateStr,
          submitted: submittedOnDay,
          due: dueOnDay,
        });
      }

      res.json({
        summary: {
          totalTasks,
          completedTasks,
          pendingTasks,
          submittedCount: submittedTeacher.length,
          lateCount: lateTeacher.length,
          completionRate,
        },
        bySubject: Array.from(bySubjectMap.values()),
        activityByDay,
      });
    } catch (error) {
      console.error('Student analytics failed:', error);
      res.status(500).json({ error: 'Gagal memuat statistik siswa.' });
    }
  });

  // =========================================================================
  // SHARED CALENDAR & NOTIFICATIONS / REMINDERS
  // =========================================================================

  app.get('/api/calendar', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const events: {
        id: string;
        title: string;
        date: string;
        time: string;
        category: 'teacher_deadline' | 'teacher_given' | 'personal_deadline' | 'work_schedule';
        color: 'red' | 'yellow' | 'green' | 'blue' | 'purple';
        statusLabel: string;
        subjectName: string;
        metaText: string;
        linkPath: string;
      }[] = [];

      const nowMs = Date.now();
      const computeDeadlineColor = (dueDate: string, dueTime: string, isDone: boolean): 'red' | 'yellow' | 'green' | 'blue' => {
        if (isDone) return 'blue';
        const diffHours = (parseDeadlineMs(dueDate, dueTime) - nowMs) / 3600000;
        if (diffHours <= 24) return 'red';
        if (diffHours <= 72) return 'yellow';
        return 'green';
      };

      if (user.role === 'student') {
        const [teacherTasks, pTasks, schedules] = await Promise.all([
          getStudentAssignmentsList(user.id),
          db.select().from(personalTasks).where(eq(personalTasks.studentId, user.id)),
          db.select().from(workSchedules).where(eq(workSchedules.studentId, user.id)),
        ]);

        const submittedSet = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);
        const aMap = new Map(teacherTasks.map((t) => [t.id, t]));
        const pMap = new Map(pTasks.map((p) => [p.id, p]));

        for (const t of teacherTasks) {
          const isDone = submittedSet.has(t.workStatus);
          events.push({
            id: `assign-${t.id}`,
            title: t.title,
            date: t.dueDate,
            time: t.dueTime,
            category: 'teacher_deadline',
            color: computeDeadlineColor(t.dueDate, t.dueTime, isDone),
            statusLabel: isDone ? 'Sudah Dikumpulkan' : 'Deadline Tugas Guru',
            subjectName: t.subjectName,
            metaText: `${t.subjectName} · ${t.teacherName}`,
            linkPath: `/assignments/${t.id}`,
          });
        }

        for (const p of pTasks) {
          const isDone = p.status === 'done';
          events.push({
            id: `personal-${p.id}`,
            title: p.title,
            date: p.dueDate,
            time: p.dueTime,
            category: 'personal_deadline',
            color: computeDeadlineColor(p.dueDate, p.dueTime, isDone),
            statusLabel: isDone ? 'Selesai' : 'Tugas Pribadi',
            subjectName: p.subjectName || 'Pribadi',
            metaText: `Tugas Pribadi · Prioritas ${p.priority}`,
            linkPath: '/tasks',
          });
        }

        for (const s of schedules) {
          const linked = s.assignmentId ? aMap.get(s.assignmentId) : s.personalTaskId ? pMap.get(s.personalTaskId) : null;
          events.push({
            id: `sched-${s.id}`,
            title: `Jadwal: ${linked?.title ?? 'Pengerjaan Tugas'}`,
            date: s.scheduledDate,
            time: s.scheduledTime,
            category: 'work_schedule',
            color: s.status === 'completed' ? 'blue' : 'purple',
            statusLabel: s.status === 'completed' ? 'Jadwal Selesai' : 'Jadwal Pengerjaan',
            subjectName: (linked as { subjectName?: string } | null)?.subjectName ?? 'Jadwal',
            metaText: `Rencana pengerjaan pukul ${s.scheduledTime}`,
            linkPath: s.assignmentId ? `/assignments/${s.assignmentId}` : '/tasks',
          });
        }
      } else {
        const rows = await db
          .select({
            id: assignments.id,
            title: assignments.title,
            givenDate: assignments.givenDate,
            dueDate: assignments.dueDate,
            dueTime: assignments.dueTime,
            status: assignments.status,
            subjectName: subjects.name,
          })
          .from(assignments)
          .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
          .where(user.role === 'admin' ? undefined : eq(assignments.teacherId, user.id));

        const ids = rows.map((r) => r.id);
        const recRows = ids.length
          ? await db
              .select({
                assignmentId: assignmentRecipients.assignmentId,
                className: classes.name,
                studentId: classMembers.studentId,
              })
              .from(assignmentRecipients)
              .innerJoin(classes, eq(assignmentRecipients.classId, classes.id))
              .leftJoin(classMembers, eq(classMembers.classId, classes.id))
              .where(inArray(assignmentRecipients.assignmentId, ids))
          : [];

        const subRows = ids.length
          ? await db.select().from(submissions).where(inArray(submissions.assignmentId, ids))
          : [];

        const submittedSet = new Set(['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision']);

        for (const a of rows) {
          const recs = recRows.filter((r) => r.assignmentId === a.id);
          const classNames = Array.from(new Set(recs.map((r) => r.className))).join(', ');
          const totalStudents = new Set(recs.map((r) => r.studentId).filter(Boolean)).size;
          const submittedCount = subRows.filter(
            (s) => s.assignmentId === a.id && submittedSet.has(s.workStatus)
          ).length;
          const allDone = totalStudents > 0 && submittedCount >= totalStudents;

          events.push({
            id: `due-${a.id}`,
            title: `Deadline: ${a.title}`,
            date: a.dueDate,
            time: a.dueTime,
            category: 'teacher_deadline',
            color: computeDeadlineColor(a.dueDate, a.dueTime, allDone),
            statusLabel: `${submittedCount}/${totalStudents} mengumpulkan`,
            subjectName: a.subjectName,
            metaText: `${a.subjectName} · ${classNames || 'Semua Kelas'}`,
            linkPath: `/assignments`,
          });

          events.push({
            id: `given-${a.id}`,
            title: `Diberikan: ${a.title}`,
            date: a.givenDate,
            time: '08:00',
            category: 'teacher_given',
            color: 'purple',
            statusLabel: a.status === 'draft' ? 'Draft' : 'Tanggal Diberikan',
            subjectName: a.subjectName,
            metaText: `${a.subjectName} · ${classNames || 'Semua Kelas'}`,
            linkPath: `/assignments`,
          });
        }
      }

      res.json({ events });
    } catch (error) {
      console.error('Calendar endpoint failed:', error);
      res.status(500).json({ error: 'Gagal memuat kalender akademik.' });
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;

      // Evaluate dynamic schedule & deadline reminders for students
      if (user.role === 'student') {
        const [schedules, teacherTasks] = await Promise.all([
          db
            .select()
            .from(workSchedules)
            .where(and(eq(workSchedules.studentId, user.id), eq(workSchedules.notified, false))),
          getStudentAssignmentsList(user.id),
        ]);

        const aMap = new Map(teacherTasks.map((t) => [t.id, t]));
        const nowMs = Date.now();

        for (const s of schedules) {
          if (s.status === 'completed') continue;
          const linked = s.assignmentId ? aMap.get(s.assignmentId) : null;
          let triggerMs = parseDeadlineMs(s.scheduledDate, s.scheduledTime);

          if (s.reminderType === 'one_hour_before_schedule') {
            triggerMs -= 3600000;
          } else if (s.reminderType === 'one_day_before_deadline' && linked) {
            triggerMs = parseDeadlineMs(linked.dueDate, linked.dueTime) - 86400000;
          } else if (s.reminderType === 'one_hour_before_deadline' && linked) {
            triggerMs = parseDeadlineMs(linked.dueDate, linked.dueTime) - 3600000;
          }

          if (nowMs >= triggerMs) {
            await db.insert(notifications).values({
              userId: user.id,
              type: 'schedule_reminder',
              title: 'Pengingat Jadwal Pengerjaan',
              message: `Saatnya mengerjakan "${linked?.title ?? 'Tugas Terjadwal'}" (Jadwal: ${s.scheduledDate} ${s.scheduledTime}).`,
              linkPath: s.assignmentId ? `/assignments/${s.assignmentId}` : '/tasks',
            });
            await db
              .update(workSchedules)
              .set({ notified: true })
              .where(eq(workSchedules.id, s.id));
          }
        }
      }

      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(30);

      res.json({ notifications: rows });
    } catch (error) {
      console.error('Load notifications failed:', error);
      res.status(500).json({ error: 'Gagal memuat notifikasi.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark notification read failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui status notifikasi.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.authUser!.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark all notifications read failed:', error);
      res.status(500).json({ error: 'Gagal menandai semua notifikasi.' });
    }
  });

  app.post('/api/notifications/test', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const [created] = await db
        .insert(notifications)
        .values({
          userId: user.id,
          type: 'schedule_reminder',
          title: 'Pengingat Tugas Akademikku',
          message:
            user.role === 'admin'
              ? 'Notifikasi aktif! Sistem pengingat Tugas Akademikku berjalan normal.'
              : user.role === 'teacher'
                ? 'Notifikasi aktif! Anda akan menerima pemberitahuan saat siswa mengumpulkan tugas.'
                : 'Notifikasi aktif! Anda akan mendapat pengingat jadwal pengerjaan dan deadline tugas.',
          linkPath: user.role === 'admin' ? '/' : user.role === 'teacher' ? '/submissions' : '/tasks',
        })
        .returning();
      res.status(201).json({ notification: created });
    } catch (error) {
      console.error('Test notification failed:', error);
      res.status(500).json({ error: 'Gagal membuat notifikasi percobaan.' });
    }
  });

  // =========================================================================
  // ADMIN / PENGELOLA ENDPOINTS
  // =========================================================================

  app.get('/api/admin/overview', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const currentUser = req.authUser!;
      const [allSchools, allClasses, allSubjects, allUsers, allAssignments, allSubs] =
        await Promise.all([
          db.select().from(schools).orderBy(asc(schools.id)),
          db.select().from(classes).orderBy(asc(classes.name)),
          db.select().from(subjects).orderBy(asc(subjects.name)),
          db
            .select({
              id: users.id,
              fullName: users.fullName,
              username: users.username,
              email: users.email,
              role: users.role,
              studentNumber: users.studentNumber,
              schoolId: users.schoolId,
              createdAt: users.createdAt,
            })
            .from(users)
            .orderBy(asc(users.role), asc(users.fullName)),
          db
            .select({
              id: assignments.id,
              title: assignments.title,
              status: assignments.status,
              dueDate: assignments.dueDate,
              dueTime: assignments.dueTime,
              givenDate: assignments.givenDate,
              teacherId: assignments.teacherId,
              subjectId: assignments.subjectId,
            })
            .from(assignments)
            .orderBy(desc(assignments.createdAt)),
          db.select().from(submissions),
        ]);

      const [memberRows, teacherSubjRows, recRows] = await Promise.all([
        db.select().from(classMembers),
        db.select().from(teacherSubjects),
        db.select().from(assignmentRecipients),
      ]);

      const classMap = new Map(allClasses.map((c) => [c.id, c]));
      const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const isTeacher = currentUser.role === 'teacher';
      const myTeacherSubjRows = isTeacher
        ? teacherSubjRows.filter((ts) => ts.teacherId === currentUser.id)
        : [];
      const mySubjectIds = new Set(myTeacherSubjRows.map((ts) => ts.subjectId));
      const myClassIds = new Set(myTeacherSubjRows.map((ts) => ts.classId));

      const visibleClasses =
        isTeacher && myClassIds.size > 0
          ? allClasses.filter((c) => myClassIds.has(c.id))
          : allClasses;
      const visibleSubjects =
        isTeacher && mySubjectIds.size > 0
          ? allSubjects.filter((s) => mySubjectIds.has(s.id))
          : allSubjects;
      const visibleAssignments = isTeacher
        ? allAssignments.filter((a) => a.teacherId === currentUser.id)
        : allAssignments;
      const visibleAssignmentIds = new Set(visibleAssignments.map((a) => a.id));
      const visibleSubs = isTeacher
        ? allSubs.filter((s) => visibleAssignmentIds.has(s.assignmentId))
        : allSubs;

      const enrichedUsers = allUsers.map((u) => {
        const stuClasses = memberRows
          .filter((m) => m.studentId === u.id)
          .map((m) => classMap.get(m.classId))
          .filter(Boolean);
        const tSubjs = teacherSubjRows
          .filter((ts) => ts.teacherId === u.id)
          .map((ts) => ({
            subjectId: ts.subjectId,
            subjectName: subjMap.get(ts.subjectId)?.name || '',
            classId: ts.classId,
            className: classMap.get(ts.classId)?.name || '',
          }));
        return { ...u, classes: stuClasses, teachingSubjects: tSubjs };
      });

      const enrichedAssignments = visibleAssignments.map((a) => {
        const recs = recRows.filter((r) => r.assignmentId === a.id);
        const classNames = Array.from(
          new Set(recs.map((r) => classMap.get(r.classId)?.name).filter(Boolean))
        );
        const subsCount = visibleSubs.filter(
          (s) =>
            s.assignmentId === a.id &&
            ['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision'].includes(s.workStatus)
        ).length;
        return {
          ...a,
          teacherName: userMap.get(a.teacherId)?.fullName || '-',
          subjectName: subjMap.get(a.subjectId)?.name || '-',
          classNames,
          submissionsCount: subsCount,
        };
      });

      res.json({
        school: allSchools[0] ?? null,
        stats: {
          teachers: allUsers.filter((u) => u.role === 'teacher').length,
          students: allUsers.filter((u) => u.role === 'student').length,
          classes: visibleClasses.length,
          subjects: visibleSubjects.length,
          assignments: visibleAssignments.length,
          submissions: visibleSubs.filter((s) =>
            ['submitted', 'late', 'reviewing', 'reviewed', 'needs_revision'].includes(s.workStatus)
          ).length,
        },
        classes: visibleClasses,
        subjects: visibleSubjects,
        users: enrichedUsers,
        assignments: enrichedAssignments,
      });
    } catch (error) {
      console.error('Admin overview failed:', error);
      res.status(500).json({ error: 'Gagal memuat data pengelola.' });
    }
  });

  app.patch('/api/admin/school', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { id, name, code, address } = req.body ?? {};
      if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Nama sekolah wajib diisi.' });
      }
      const targetId = Number(id) || (await db.select().from(schools).limit(1))[0]?.id;
      if (!targetId) return res.status(404).json({ error: 'Sekolah tidak ditemukan.' });

      const [updated] = await db
        .update(schools)
        .set({
          name: name.trim(),
          code: typeof code === 'string' && code.trim() ? code.trim() : undefined,
          address: typeof address === 'string' ? address.trim() : undefined,
        })
        .where(eq(schools.id, targetId))
        .returning();
      res.json({ school: updated });
    } catch (error) {
      console.error('Update school failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui data sekolah.' });
    }
  });

  app.post('/api/admin/classes', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { name, gradeLevel, academicYear } = req.body ?? {};
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Nama kelas wajib diisi.' });
      }
      const schoolRow = (await db.select().from(schools).limit(1))[0];
      if (!schoolRow) return res.status(400).json({ error: 'Data sekolah belum ada.' });
      const [created] = await db
        .insert(classes)
        .values({
          schoolId: schoolRow.id,
          name: name.trim(),
          gradeLevel: (gradeLevel || name.trim().split(' ')[0] || 'XI').trim(),
          academicYear: (academicYear || '2026/2027').trim(),
        })
        .returning();

      if (req.authUser!.role === 'teacher') {
        const mySubjs = await db
          .select({ subjectId: teacherSubjects.subjectId })
          .from(teacherSubjects)
          .where(eq(teacherSubjects.teacherId, req.authUser!.id));
        const uniqueSubjIds = Array.from(new Set(mySubjs.map((s) => s.subjectId)));
        if (uniqueSubjIds.length > 0) {
          await db
            .insert(teacherSubjects)
            .values(
              uniqueSubjIds.map((subjectId) => ({
                teacherId: req.authUser!.id,
                subjectId,
                classId: created.id,
              }))
            )
            .onConflictDoNothing();
        }
      }

      res.status(201).json({ classItem: created });
    } catch (error) {
      console.error('Create class failed:', error);
      res.status(500).json({ error: 'Gagal menambah kelas.' });
    }
  });

  app.patch('/api/admin/classes/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { name, gradeLevel, academicYear } = req.body ?? {};
      const [updated] = await db
        .update(classes)
        .set({
          name: typeof name === 'string' && name.trim() ? name.trim() : undefined,
          gradeLevel: typeof gradeLevel === 'string' && gradeLevel.trim() ? gradeLevel.trim() : undefined,
          academicYear: typeof academicYear === 'string' && academicYear.trim() ? academicYear.trim() : undefined,
        })
        .where(eq(classes.id, id))
        .returning();
      res.json({ classItem: updated });
    } catch (error) {
      console.error('Update class failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui kelas.' });
    }
  });

  app.delete('/api/admin/classes/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(classes).where(eq(classes.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete class failed:', error);
      res.status(500).json({ error: 'Kelas tidak dapat dihapus karena masih terkait data.' });
    }
  });

  app.post('/api/admin/subjects', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { name, code } = req.body ?? {};
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Nama mata pelajaran wajib diisi.' });
      }
      const schoolRow = (await db.select().from(schools).limit(1))[0];
      if (!schoolRow) return res.status(400).json({ error: 'Data sekolah belum ada.' });
      const [created] = await db
        .insert(subjects)
        .values({
          schoolId: schoolRow.id,
          name: name.trim(),
          code: (code || name.trim().slice(0, 4)).toUpperCase(),
          colorToken: 'sky',
        })
        .returning();

      if (req.authUser!.role === 'teacher') {
        const myClasses = await db
          .select({ classId: teacherSubjects.classId })
          .from(teacherSubjects)
          .where(eq(teacherSubjects.teacherId, req.authUser!.id));
        const classIdsToLink =
          myClasses.length > 0
            ? Array.from(new Set(myClasses.map((c) => c.classId)))
            : (
                await db
                  .select({ id: classes.id })
                  .from(classes)
                  .where(eq(classes.schoolId, schoolRow.id))
              ).map((c) => c.id);

        if (classIdsToLink.length > 0) {
          await db
            .insert(teacherSubjects)
            .values(
              classIdsToLink.map((classId) => ({
                teacherId: req.authUser!.id,
                subjectId: created.id,
                classId,
              }))
            )
            .onConflictDoNothing();
        }
      }

      res.status(201).json({ subject: created });
    } catch (error) {
      console.error('Create subject failed:', error);
      res.status(500).json({ error: 'Gagal menambah mata pelajaran.' });
    }
  });

  app.patch('/api/admin/subjects/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { name, code } = req.body ?? {};
      const [updated] = await db
        .update(subjects)
        .set({
          name: typeof name === 'string' && name.trim() ? name.trim() : undefined,
          code: typeof code === 'string' && code.trim() ? code.trim().toUpperCase() : undefined,
        })
        .where(eq(subjects.id, id))
        .returning();
      res.json({ subject: updated });
    } catch (error) {
      console.error('Update subject failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui mata pelajaran.' });
    }
  });

  app.delete('/api/admin/subjects/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const subjAssignments = await db
        .select({ id: assignments.id, teacherId: assignments.teacherId })
        .from(assignments)
        .where(eq(assignments.subjectId, id));

      if (req.authUser!.role === 'teacher') {
        const usedByMe = subjAssignments.some((a) => a.teacherId === req.authUser!.id);
        if (usedByMe) {
          return res.status(400).json({ error: 'Mata pelajaran masih digunakan pada tugas Anda.' });
        }
        await db
          .delete(teacherSubjects)
          .where(
            and(
              eq(teacherSubjects.teacherId, req.authUser!.id),
              eq(teacherSubjects.subjectId, id)
            )
          );
        const remainingLinks = await db
          .select({ id: teacherSubjects.id })
          .from(teacherSubjects)
          .where(eq(teacherSubjects.subjectId, id))
          .limit(1);
        if (subjAssignments.length === 0 && remainingLinks.length === 0) {
          await db.delete(subjects).where(eq(subjects.id, id));
        }
        return res.json({ ok: true });
      }

      if (subjAssignments.length > 0) {
        return res.status(400).json({ error: 'Mata pelajaran masih digunakan pada tugas.' });
      }
      await db.delete(subjects).where(eq(subjects.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete subject failed:', error);
      res.status(500).json({ error: 'Mata pelajaran masih digunakan pada tugas.' });
    }
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const { fullName, username, password, role, studentNumber, classId, subjectId } =
        req.body ?? {};
      if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
        return res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
      }
      if (!['teacher', 'student', 'admin'].includes(role)) {
        return res.status(400).json({ error: 'Peran pengguna tidak valid.' });
      }
      const schoolRow = (await db.select().from(schools).limit(1))[0];
      const slug =
        fullName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || 'user';
      const finalUsername =
        username && typeof username === 'string' && username.trim().length >= 3
          ? username.trim().toLowerCase()
          : `${slug}_${crypto.randomBytes(2).toString('hex')}`;
      const finalPassword =
        password && typeof password === 'string' && password.length >= 5 ? password : '12345';

      const [created] = await db
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          email: `${finalUsername}@sekolahku.local`,
          username: finalUsername,
          passwordHash: hashPassword(finalPassword),
          fullName: fullName.trim(),
          role,
          schoolId: schoolRow?.id ?? null,
          studentNumber: role === 'student' ? (studentNumber || '').trim() || null : null,
        })
        .returning({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          role: users.role,
        });

      if (role === 'student' && classId) {
        await db
          .insert(classMembers)
          .values({ classId: Number(classId), studentId: created.id })
          .onConflictDoNothing();
      } else if (role === 'teacher' && classId && subjectId) {
        await db
          .insert(teacherSubjects)
          .values({
            teacherId: created.id,
            subjectId: Number(subjectId),
            classId: Number(classId),
          })
          .onConflictDoNothing();
      }

      res.status(201).json({ user: created });
    } catch (error) {
      console.error('Admin create user failed:', error);
      res.status(500).json({ error: 'Gagal menambahkan pengguna baru (cek username unik).' });
    }
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { fullName, username, password, role, studentNumber, classId, subjectId } =
        req.body ?? {};
      const existing = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!existing.length) {
        return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      }
      const prev = existing[0];
      const nextRole = ['teacher', 'student', 'admin'].includes(role) ? role : prev.role;

      const updates: Partial<typeof users.$inferInsert> = {
        fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : prev.fullName,
        username:
          typeof username === 'string' && username.trim().length >= 3
            ? username.trim().toLowerCase()
            : prev.username,
        role: nextRole,
        studentNumber:
          nextRole === 'student'
            ? typeof studentNumber === 'string'
              ? studentNumber.trim() || null
              : prev.studentNumber
            : null,
      };
      if (password && typeof password === 'string' && password.length >= 5) {
        updates.passwordHash = hashPassword(password);
      }

      const [updated] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, id))
        .returning({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          role: users.role,
          studentNumber: users.studentNumber,
        });

      if (nextRole === 'student' && classId) {
        await db.delete(classMembers).where(eq(classMembers.studentId, id));
        await db
          .insert(classMembers)
          .values({ classId: Number(classId), studentId: id })
          .onConflictDoNothing();
      } else if (nextRole === 'teacher' && classId && subjectId) {
        await db.delete(teacherSubjects).where(eq(teacherSubjects.teacherId, id));
        await db
          .insert(teacherSubjects)
          .values({
            teacherId: id,
            subjectId: Number(subjectId),
            classId: Number(classId),
          })
          .onConflictDoNothing();
      }

      res.json({ user: updated });
    } catch (error) {
      console.error('Admin update user failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui data pengguna.' });
    }
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (id === req.authUser!.id) {
        return res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang login.' });
      }
      await db.delete(users).where(eq(users.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete user failed:', error);
      res.status(500).json({ error: 'Gagal menghapus pengguna.' });
    }
  });

  app.patch('/api/admin/assignments/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { title, dueDate, dueTime, status, instructions } = req.body ?? {};
      const existing = await db.select().from(assignments).where(eq(assignments.id, id)).limit(1);
      if (!existing.length) return res.status(404).json({ error: 'Tugas tidak ditemukan.' });
      const prev = existing[0];
      const [updated] = await db
        .update(assignments)
        .set({
          title: typeof title === 'string' && title.trim() ? title.trim() : prev.title,
          dueDate: dueDate ?? prev.dueDate,
          dueTime: dueTime ?? prev.dueTime,
          status: status === 'draft' || status === 'published' ? status : prev.status,
          instructions: typeof instructions === 'string' ? instructions : prev.instructions,
          updatedAt: new Date(),
        })
        .where(eq(assignments.id, id))
        .returning();
      res.json({ assignment: updated });
    } catch (error) {
      console.error('Admin update assignment failed:', error);
      res.status(500).json({ error: 'Gagal memperbarui tugas.' });
    }
  });

  app.delete('/api/admin/assignments/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(assignments).where(eq(assignments.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete assignment failed:', error);
      res.status(500).json({ error: 'Gagal menghapus tugas.' });
    }
  });

  return app;
}

