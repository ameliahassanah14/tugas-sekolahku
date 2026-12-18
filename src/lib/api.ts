let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 413) {
      throw new Error('Ukuran file terlalu besar untuk dikirim (maksimal sekitar 4 MB per unggahan).');
    }
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 1.2 * 1024 * 1024) {
    return file;
  }
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = file.size > 3.5 * 1024 * 1024 ? 1280 : 1600;
    const quality = file.size > 3.5 * 1024 * 1024 ? 0.78 : 0.84;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (!blob || blob.size >= file.size) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto-tugas';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export async function uploadFile(file: File): Promise<{
  fileUrl: string;
  fileName: string;
  mimeType?: string;
  kind?: 'photo' | 'document';
}> {
  const prepared = await compressImageIfNeeded(file);
  const formData = new FormData();
  formData.append('file', prepared);
  return apiRequest<{
    fileUrl: string;
    fileName: string;
    mimeType?: string;
    kind?: 'photo' | 'document';
  }>('/api/upload', {
    method: 'POST',
    body: formData,
  });
}

export async function fetchAuthenticatedFile(
  url: string,
  signal?: AbortSignal
): Promise<{ blob: Blob; contentType: string }> {
  const headers = new Headers();
  if (inMemoryAuthToken && url.startsWith('/api/files/')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const res = await fetch(url, { headers, signal });
  if (!res.ok) {
    let msg = `Gagal memuat file (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const contentType = res.headers.get('Content-Type') || blob.type || 'application/octet-stream';
  return { blob, contentType };
}

export async function downloadAuthenticatedFile(url: string, fileName?: string): Promise<void> {
  if (url.startsWith('/api/files/')) {
    const dlUrl = `${url}${url.includes('?') ? '&' : '?'}download=1`;
    const { blob } = await fetchAuthenticatedFile(dlUrl);
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName || 'lampiran';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return;
  }

  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const anchor = document.createElement('a');
      anchor.href = parsed.href;
      anchor.target = '_blank';
      anchor.rel = 'noreferrer';
      if (fileName) anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
  } catch {
    // Ignore invalid URL
  }
}

export function getFileTypeLabel(fileName?: string | null, mimeType?: string | null): string {
  const lowerName = (fileName || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();

  if (lowerName.endsWith('.pdf') || lowerMime === 'application/pdf') return 'Dokumen PDF';
  if (
    lowerName.endsWith('.docx') ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'Dokumen Word (.docx)';
  }
  if (lowerName.endsWith('.doc') || lowerMime === 'application/msword') {
    return 'Dokumen Word (.doc)';
  }
  if (lowerName.endsWith('.pptx') || lowerName.endsWith('.ppt')) return 'Presentasi PowerPoint';
  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) return 'Spreadsheet Excel';
  if (lowerName.endsWith('.txt') || lowerMime.startsWith('text/plain')) return 'Dokumen Teks (.txt)';
  if (lowerName.endsWith('.png') || lowerMime === 'image/png') return 'Gambar PNG';
  if (lowerName.endsWith('.webp') || lowerMime === 'image/webp') return 'Gambar WEBP';
  if (
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerMime === 'image/jpeg'
  ) {
    return 'Foto / Gambar JPG';
  }
  if (lowerMime.startsWith('image/')) return 'Foto / Gambar';
  return 'Lampiran File';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
