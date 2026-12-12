import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface DecodedFirebaseIdToken {
  uid: string;
  sub: string;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  [key: string]: unknown;
}

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

function getFirebaseProjectId(): string | undefined {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch (err) {
    console.warn('Could not read firebase-applet-config.json:', err);
  }
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT
  );
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && cachedCerts && Date.now() < certsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Gagal mengambil sertifikat publik Firebase (${res.status}).`);
  }

  const certs = (await res.json()) as Record<string, string>;
  let maxAgeSec = 3600;
  const cacheControl = res.headers.get('cache-control');
  if (cacheControl) {
    const match = cacheControl.match(/max-age=(\d+)/i);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) {
        maxAgeSec = parsed;
      }
    }
  }

  cachedCerts = certs;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

async function verifyIdToken(idToken: string): Promise<DecodedFirebaseIdToken> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Firebase ID token tidak valid.');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Format JWT Firebase ID token tidak valid.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Header Firebase ID token harus menggunakan RS256 dan memiliki kid.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let pemCert = certs[header.kid];
  if (!pemCert) {
    certs = await fetchGooglePublicCerts(true);
    pemCert = certs[header.kid];
  }
  if (!pemCert) {
    throw new Error('Sertifikat penanda tangan Firebase ID token tidak ditemukan.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = Buffer.from(signatureB64, 'base64url');
  const isValidSignature = verifier.verify(pemCert, signature);
  if (!isValidSignature) {
    throw new Error('Tanda tangan Firebase ID token tidak valid.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const clockSkewSec = 300;
  const projectId = getFirebaseProjectId();

  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';

  if (exp <= nowSec) {
    throw new Error('Firebase ID token sudah kedaluwarsa.');
  }
  if (iat > nowSec + clockSkewSec) {
    throw new Error('Waktu penerbitan Firebase ID token tidak valid.');
  }
  if (authTime > nowSec + clockSkewSec) {
    throw new Error('Waktu autentikasi Firebase ID token tidak valid.');
  }
  if (!sub || sub.length > 128) {
    throw new Error('Subject (uid) Firebase ID token tidak valid.');
  }
  if (projectId) {
    if (payload.aud !== projectId) {
      throw new Error('Audience Firebase ID token tidak cocok dengan projectId.');
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      throw new Error('Issuer Firebase ID token tidak cocok.');
    }
  }

  return {
    ...(payload as Record<string, unknown>),
    uid: sub,
    sub,
    aud: String(payload.aud || ''),
    iss: String(payload.iss || ''),
    iat,
    exp,
    auth_time: authTime,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified: typeof payload.email_verified === 'boolean' ? payload.email_verified : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
}

export const adminAuth = {
  verifyIdToken,
};
