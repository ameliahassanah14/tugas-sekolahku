# Tugas Sekolahku

Aplikasi web **Sistem Manajemen Tugas, Jadwal Akademik, dan Pengumpulan Tugas Digital** untuk membantu guru dan siswa mengelola pemberian tugas, jadwal pengerjaan, pengingat *deadline*, pengumpulan hasil tugas, serta penilaian dan umpan balik secara terpusat.

> **Catatan Data:** Seluruh akun demonstrasi, nama sekolah (`SMA Nusantara Cendekia`), nama siswa, dan tugas contoh pada proyek ini menggunakan **data buatan (fiktif)** untuk keperluan simulasi dan demonstrasi mata kuliah.

---

## Ringkasan Alur & Pengguna

- **Guru** (termasuk akses **Kelola Data**): membuat/mengedit/menghapus tugas, menentukan kelas penerima & tenggat waktu, memeriksa pengumpulan siswa (sudah mengumpulkan, belum mengumpulkan, terlambat), memberi nilai & komentar, melihat kalender/rekapitulasi, serta mengelola data sekolah, guru, siswa, kelas, dan mata pelajaran.
- **Siswa**: melihat daftar tugas dari guru, mengatur status & jadwal pengerjaan pribadi, mencatat catatan belajar, mengumpulkan hasil tugas (unggah file, tautan Google Drive, atau jawaban teks), serta melihat nilai dan catatan dari guru.

---

## Struktur Data Sederhana (ERD Utama)

Berikut entitas utama yang digunakan aplikasi untuk menyimpan dan menghubungkan data:

| Daftar (Entitas) | Rincian (Atribut Utama) | Kode Unik (PK) | Kode Penghubung (FK) |
| :--- | :--- | :--- | :--- |
| **Sekolah (`schools`)** | Nama sekolah, kode sekolah, alamat | `id` | – |
| **Pengguna (`users`)** | Nama lengkap, username, peran (`teacher`/`student`), NIS | `id` | `school_id` |
| **Kelas (`classes`)** | Nama kelas (`XI IPA 1`), tingkat, tahun ajaran | `id` | `school_id` |
| **Mata Pelajaran (`subjects`)** | Nama mapel, kode mapel | `id` | `school_id` |
| **Tugas (`assignments`)** | Judul, instruksi, tanggal beri, deadline, status | `id` | `teacher_id`, `subject_id` |
| **Penerima Tugas (`assignment_recipients`)** | Penghubung tugas dengan kelas penerima | `id` | `assignment_id`, `class_id` |
| **Pengumpulan (`submissions`)** | Status pengerjaan, file/link/jawaban, waktu kirim, terlambat | `id` | `assignment_id`, `student_id` |
| **Umpan Balik (`submission_feedback`)** | Nilai, komentar guru, status pemeriksaan | `id` | `submission_id`, `teacher_id` |

Hubungan utama (1 : N / N : M):
- Satu **Sekolah** memiliki banyak **Kelas**, **Mata Pelajaran**, dan **Pengguna** (`1 : N`).
- Satu **Guru** dapat membuat banyak **Tugas** (`1 : N`).
- Satu **Tugas** dapat memiliki banyak **Pengumpulan** dari siswa (`1 : N`), dan satu **Siswa** dapat mengirimkan banyak **Pengumpulan** (`1 : N`).
- Satu **Pengumpulan** mendapat satu **Umpan Balik/Nilai** dari guru (`1 : 1`).

---

## Cara Menjalankan di Komputer Sendiri (Localhost)

Pastikan **Node.js (LTS)** sudah terpasang di komputer Anda.

1. Pasang seluruh pustaka yang dibutuhkan (cukup sekali di awal):
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env` dan isi variabel lingkungan yang diperlukan (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, dll.). **Jangan pernah mengunggah berkas `.env` ke GitHub.**
3. Jalankan aplikasi dalam mode pengembangan (*localhost*):
   ```bash
   npm run dev
   ```
4. Buka alamat yang tampil di terminal (misalnya `http://localhost:3000`).

### Pengujian Build Produksi
Sebelum melakukan *deploy*, pastikan aplikasi dapat di-*build* tanpa error:
```bash
npm run build
```
Untuk menjalankan versi produksi secara lokal:
```bash
npm start
```
