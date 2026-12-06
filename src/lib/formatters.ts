import { WorkStatus } from '../types.ts';

export function formatIndonesianDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  const date =
    typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? new Date(`${dateStr}T00:00:00`)
      : new Date(dateStr);
  if (Number.isNaN(date.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatIndonesianDateTime(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getCountdownInfo(
  dueDate: string,
  dueTime: string
): { label: string; urgency: 'overdue' | 'urgent' | 'soon' | 'normal' } {
  const safeTime = /^\d{2}:\d{2}$/.test(dueTime) ? dueTime : '23:59';
  const target = new Date(`${dueDate}T${safeTime}:00`).getTime();
  const diff = target - Date.now();

  if (diff <= 0) {
    const absHours = Math.floor(Math.abs(diff) / 3600000);
    const days = Math.floor(absHours / 24);
    return {
      label: days > 0 ? `Terlewat ${days} hari` : `Terlewat ${Math.max(1, absHours)} jam`,
      urgency: 'overdue',
    };
  }

  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days === 0 && hours < 24) {
    return {
      label: hours > 0 ? `${hours} jam ${mins} menit lagi` : `${Math.max(1, mins)} menit lagi`,
      urgency: 'urgent',
    };
  }
  if (days <= 2) {
    return {
      label: `${days} hari ${hours} jam lagi`,
      urgency: 'soon',
    };
  }
  return {
    label: `${days} hari lagi`,
    urgency: 'normal',
  };
}

export function getWorkStatusDisplay(status: WorkStatus): {
  label: string;
  colorClass: string;
  dotColor: string;
} {
  switch (status) {
    case 'not_started':
      return {
        label: 'Belum dikerjakan',
        colorClass: 'text-slate-600 dark:text-slate-300',
        dotColor: 'text-slate-400',
      };
    case 'in_progress':
      return {
        label: 'Sedang dikerjakan',
        colorClass: 'text-sky-700 dark:text-sky-300',
        dotColor: 'text-sky-500',
      };
    case 'done_not_submitted':
      return {
        label: 'Selesai dikerjakan (belum dikirim)',
        colorClass: 'text-amber-700 dark:text-amber-300',
        dotColor: 'text-amber-500',
      };
    case 'submitted':
      return {
        label: 'Sudah dikumpulkan',
        colorClass: 'text-sky-700 dark:text-sky-300',
        dotColor: 'text-sky-600',
      };
    case 'late':
      return {
        label: 'Terlambat dikumpulkan',
        colorClass: 'text-rose-700 dark:text-rose-300',
        dotColor: 'text-rose-600',
      };
    case 'reviewing':
      return {
        label: 'Sedang diperiksa',
        colorClass: 'text-indigo-700 dark:text-indigo-300',
        dotColor: 'text-indigo-500',
      };
    case 'reviewed':
      return {
        label: 'Sudah diperiksa',
        colorClass: 'text-emerald-700 dark:text-emerald-300',
        dotColor: 'text-emerald-600',
      };
    case 'needs_revision':
      return {
        label: 'Perlu diperbaiki',
        colorClass: 'text-amber-700 dark:text-amber-300',
        dotColor: 'text-amber-600',
      };
  }
}

export function getFormatLabel(fmt: string): string {
  switch (fmt) {
    case 'pdf':
      return 'File PDF';
    case 'docx':
      return 'Dokumen Word';
    case 'image':
      return 'Foto / Gambar';
    case 'gdrive':
      return 'Tautan Google Drive';
    case 'text':
      return 'Jawaban Teks';
    default:
      return fmt;
  }
}

export function getReminderLabel(type: string): string {
  switch (type) {
    case 'at_start':
      return 'Saat jadwal pengerjaan dimulai';
    case 'one_hour_before_schedule':
      return '1 jam sebelum jadwal pengerjaan';
    case 'one_day_before_deadline':
      return '1 hari sebelum deadline';
    case 'one_hour_before_deadline':
      return '1 jam sebelum deadline';
    default:
      return type;
  }
}
