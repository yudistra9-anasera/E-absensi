# PANDUAN PEMASANGAN CPANEL & KONFIGURASI PRIVAT (api.php & config.php)
PT ETAM BERSAMA LESTARI

Dokumen ini memuat langkah-langkah resmi penerapan pembaruan backend e-Absensi ke hosting cPanel Rumahweb.

---

### 1. BERKAS YANG DIBUTUHKAN
1. **`api.php`** (File REST API Backend Utama):
   - Unduh langsung dari: **[`/downloads/api.php`](/downloads/api.php)**
2. **`config.php`** (File Konfigurasi Kredensial Privat Database):
   - Unduh template dari: **[`/downloads/config.php.example`](/downloads/config.php.example)**

---

### 2. LANGKAH-LANGKAH PEMASANGAN DI CPANEL FILE MANAGER

#### Langkah A: Siapkan Berkas Konfigurasi Privat (`config.php`)
1. Buka dashboard **cPanel** akun Rumahweb Anda -> Masuk ke **File Manager**.
2. Arahkan kursor ke direktori: `/home/eabp2915/public_html/api/`.
3. Buat berkas baru bernama **`config.php`** (atau unggah `config.php.example` dan ubah namanya menjadi `config.php`).
4. Isi berkas `config.php` dengan data kredensial database hosting Anda yang sah:
   ```php
   <?php
   return [
       'host'       => 'localhost',
       'dbname'     => 'eabp2915_absensi',
       'user'       => 'eabp2915_user',
       'pass'       => 'PASSWORD_MYSQL_ANDA', // Masukkan password database cPanel Anda
       'jwt_secret' => 'ebl_secret_token_absensi_2026_x9k2p',
   ];
   ```
5. **Kunci Akses Berkas**: Klik kanan pada `config.php`, pilih **Change Permissions**, ubah menjadi **`0600`** (hanya pemilik akun yang dapat membaca/menulis). File ini berada di samping `api.php` sehingga tidak dapat diakses langsung oleh browser publik.

#### Langkah B: Backup File `api.php` Lama
1. Di direktori `/home/eabp2915/public_html/api/`, klik kanan berkas `api.php` yang sedang berjalan saat ini.
2. Pilih **Rename** atau **Copy** menjadi `api.php.bak_20261012`.

#### Langkah C: Unggah Berkas `api.php` Final
1. Klik tombol **Upload** di bilah menu cPanel File Manager.
2. Unggah file **`api.php`** yang baru saja diunduh dari link `/downloads/api.php`.
3. Pastikan permission berkas `api.php` adalah `0644`.

---

### 3. PANDUAN PENGUJIAN DI PERAMBAN & DASHBOARD WEB

1. **Uji Status Kesehatan API**:
   - Buka browser ke: `https://eabsensiebl.com/api/api.php?action=health`
   - Pastikan muncul respons JSON:
     ```json
     {
         "status": "success",
         "message": "e-Absensi REST API is running successfully!",
         "database": "eabp2915_absensi"
     }
     ```
2. **Uji Form Ganti Password**:
   - Masuk ke Dashboard Web -> Buka menu **Pengaturan**.
   - Masukkan kata sandi lama dan kata sandi baru (minimal 6 karakter).
   - Klik **Simpan Kata Sandi Baru**.
   - Kotak hijau *"Kata sandi berhasil diperbarui..."* akan muncul dengan sukses.
3. **Uji Input & Rekap Absensi**:
   - Masuk ke menu **Absensi Harian**. Simpan absensi seorang karyawan.
   - Status absensi dan akumulasi mangkir akan tersinkronisasi secara otomatis.

---

### 4. PROSEDUR ROLLBACK
Jika terdapat kendala tak terduga pada server:
1. Masuk ke cPanel File Manager -> `/home/eabp2915/public_html/api/`.
2. Hapus `api.php` yang baru diunggah.
3. Ubah nama berkas cadangan `api.php.bak_20261012` kembali menjadi `api.php`.
4. Sistem backend langsung kembali ke kondisi semula.
