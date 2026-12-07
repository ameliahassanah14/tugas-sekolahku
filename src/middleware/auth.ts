import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/auth-crypto.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  role: 'teacher' | 'student' | 'admin';
  schoolId: number | null;
  studentNumber: string | null;
  avatarUrl: string | null;
  darkMode: boolean;
  notifyBrowser: boolean;
  notifyBeforeHours: number;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token otentikasi kosong.' });
  }

  try {
    await ensureSeeded();
    if (token.startsWith('ts.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        return res.status(401).json({ error: 'Sesi kedaluwarsa atau tidak valid. Silakan masuk kembali.' });
      }
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          username: users.username,
          fullName: users.fullName,
          role: users.role,
          schoolId: users.schoolId,
          studentNumber: users.studentNumber,
          avatarUrl: users.avatarUrl,
          darkMode: users.darkMode,
          notifyBrowser: users.notifyBrowser,
          notifyBeforeHours: users.notifyBeforeHours,
        })
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      if (!rows.length) {
        return res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
      }
      req.authUser = {
        ...rows[0],
        role: rows[0].role as 'teacher' | 'student' | 'admin',
      };
      return next();
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        username: users.username,
        fullName: users.fullName,
        role: users.role,
        schoolId: users.schoolId,
        studentNumber: users.studentNumber,
        avatarUrl: users.avatarUrl,
        darkMode: users.darkMode,
        notifyBrowser: users.notifyBrowser,
        notifyBeforeHours: users.notifyBeforeHours,
      })
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (!rows.length) {
      return res.status(401).json({ error: 'Profil pengguna belum terdaftar.' });
    }
    req.authUser = {
      ...rows[0],
      role: rows[0].role as 'teacher' | 'student' | 'admin',
    };
    return next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(401).json({ error: 'Autentikasi gagal atau token tidak valid.' });
  }
};

export const requireTeacher = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser || (req.authUser.role !== 'teacher' && req.authUser.role !== 'admin')) {
    return res.status(403).json({ error: 'Akses ditolak: Halaman ini khusus untuk akun Guru.' });
  }
  return next();
};

export const requireStudent = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser || req.authUser.role !== 'student') {
    return res.status(403).json({ error: 'Akses ditolak: Halaman ini khusus untuk akun Siswa.' });
  }
  return next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser || (req.authUser.role !== 'teacher' && req.authUser.role !== 'admin')) {
    return res.status(403).json({ error: 'Akses ditolak: Fitur kelola sekolah khusus untuk akun Guru.' });
  }
  return next();
};
