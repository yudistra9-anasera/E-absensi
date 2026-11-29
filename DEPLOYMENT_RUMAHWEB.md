# PANDUAN DEPLOYMENT FRONTEND WEB e-ABSENSI KE RUMAHWEB

Panduan teknis resmi deployment web e-Absensi ke subdomain:
**https://dashboard.eabsensiebl.com**

---

## 1. Arsitektur & Lingkungan

- **Frontend Web Dashboard**: `https://dashboard.eabsensiebl.com`
- **Backend API Live**: `https://eabsensiebl.com/api/api.php` (Existing Rumahweb PHP)
- **Database MySQL**: `eabp2915_absensi` (Existing Rumahweb MySQL)
- **Document Root Subdomain**: `/home/eabp2915/public_html/dashboard.eabsensiebl.com`
- **Aplikasi Android & Web**: Menggunakan backend PHP dan database yang sama tanpa modifikasi skema.

---

## 2. Paket Deployment Production (`eabsensi-dashboard-dist.zip`)

Paket deployment telah dibuild secara resmi menggunakan Vite ke folder `dist/` dan dikemas menjadi:
**`eabsensi-dashboard-dist.zip`** (Ukuran: ~96 KB)

Struktur isi tingkat teratas ZIP:
```
eabsensi-dashboard-dist.zip
├── .htaccess                 <- Konfigurasi Apache (SPA Rewrite Fallback & Security Headers)
├── index.html                <- Entry point HTML production
├── e-absensi-logo.svg        <- Asset Logo Resmi PT Etam Bersama Lestari
├── e-absensi-emblem.svg      <- Asset Emblem Resmi
└── assets/
    ├── index-Dh1dVzLx.js     <- Bundle JavaScript (terhubung langsung ke API live)
    └── index-BQx92lM1.css    <- Bundle CSS styling
```

> **Catatan Keamanan**: Paket ZIP ini **hanya** berisi hasil kompilasi statis `dist/`. Tidak ada `node_modules`, tidak ada file `.env`, tidak ada kredensial database, dan tidak ada source map.

---

## 3. Langkah-Langkah Deployment ke cPanel Rumahweb

### Langkah 1: Buka File Manager di cPanel
1. Login ke akun **cPanel Rumahweb** (`https://eabsensiebl.com:2083` atau portal Rumahweb).
2. Di pojok kanan atas File Manager, klik tombol **Settings** (ikon gerigi).
3. Pastikan centang opsi **"Show Hidden Files (dotfiles)"** aktif, lalu klik **Save**.
   *(Langkah ini sangat penting agar file `.htaccess` terlihat dan ikut diekstrak).*

### Langkah 2: Masuk ke Folder Document Root
1. Di panel navigasi kiri File Manager, buka path:
   **`/home/eabp2915/public_html/dashboard.eabsensiebl.com`**
2. Jika ada file default (seperti `default.html` atau file placeholder), Anda dapat memindahkannya atau membersihkannya.

### Langkah 3: Upload & Ekstrak ZIP
1. Klik tombol **Upload** di toolbar atas File Manager.
2. Unggah file **`eabsensi-dashboard-dist.zip`**.
3. Tunggu hingga progress bar mencapai 100% (berwarna hijau).
4. Kembali ke tab File Manager, lalu klik **Reload**.
5. Klik kanan pada file **`eabsensi-dashboard-dist.zip`**, lalu pilih **Extract**.
6. Masukkan direktori tujuan ekstraksi:
   `/home/eabp2915/public_html/dashboard.eabsensiebl.com`
7. Klik **Extract File(s)**.
8. Setelah selesai diekstrak, Anda dapat menghapus file `eabsensi-dashboard-dist.zip` dari server.

### Langkah 4: Verifikasi File & Permissions
Pastikan file berikut sudah berada di tingkat teratas folder `/home/eabp2915/public_html/dashboard.eabsensiebl.com`:
- `.htaccess` (Permission: `0644`)
- `index.html` (Permission: `0644`)
- `e-absensi-logo.svg` (Permission: `0644`)
- `e-absensi-emblem.svg` (Permission: `0644`)
- folder `assets/` (Permission: `0755`)

### Langkah 5: Pastikan SSL (HTTPS) Aktif
1. Di cPanel, buka menu **SSL/TLS Status**.
2. Cari domain `dashboard.eabsensiebl.com`.
3. Klik **Run AutoSSL** jika sertifikat belum terpasang otomatis.
4. Pastikan status sertifikat aktif (ikon gembok hijau).

---

## 4. Konfigurasi Apache `.htaccess` yang Disertakan

File `.htaccess` yang disertakan di dalam `dist/` sudah otomatis menangani:
1. **SPA Routing Fallback**: Refresh halaman di route manapun tidak akan menyebabkan error `404 Not Found`.
2. **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`.
3. **MIME Types**: Support `.js`, `.mjs`, `.svg`, `.json`, `.woff2`.
4. **Caching**: Cache statis untuk file di folder `assets/`.

---

## 5. Checklist Verifikasi Setelah Deploy

1. Buka browser dan akses: `https://dashboard.eabsensiebl.com`
2. Pastikan halaman login PT ETAM BERSAMA LESTARI muncul dengan logo resmi.
3. Login menggunakan akun:
   - Admin: `admin` / password terdaftar
   - Krani: `inexs.panambu` / password terdaftar
4. Verifikasi bahwa data KPI Dashboard menampilkan total karyawan dan absensi riil dari database `eabp2915_absensi`.
5. Tekan tombol Refresh (F5) pada browser — pastikan halaman tidak error 404.
