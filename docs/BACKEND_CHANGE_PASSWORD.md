# PANDUAN AKTIVASI ENDPOINT: `change_password` PADA BACKEND `api.php`
PT ETAM BERSAMA LESTARI (eabsensiebl.com)

---

### 1. AKAR PENYEBAB PESAN: "Action API tidak dikenal."

Pemeriksaan aktual terhadap server live `https://eabsensiebl.com/api/api.php?action=change_password` mengembalikan:
```json
HTTP 404 Not Found
{
    "status": "error",
    "message": "Action API tidak dikenal."
}
```
Penyebabnya adalah router `switch ($action)` pada file backend `/home/eabp2915/public_html/api/api.php` di cPanel **belum memiliki blok penanganan untuk `case 'change_password':`**.

---

### 2. KODE BACKEND LENGKAP & AMAN UNTUK `api.php`

Buka `/home/eabp2915/public_html/api/api.php` di cPanel File Manager, cari blok `switch ($action) {`, lalu tambahkan blok kode berikut di dalamnya:

```php
    // =========================================================================
    // ACTION: CHANGE_PASSWORD (SESI TERVERIFIKASI & HASHING BCRYPT STANDAR)
    // =========================================================================
    case 'change_password':
        // 1. Pastikan request dikirim dengan metode POST
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            send_json([
                'status' => 'error',
                'message' => 'Metode HTTP tidak diizinkan. Gunakan POST.'
            ], 405);
        }

        $user_id      = (int)($_POST['user_id'] ?? 0);
        $username     = trim((string)($_POST['username'] ?? ''));
        $old_password = (string)($_POST['old_password'] ?? '');
        $new_password = (string)($_POST['new_password'] ?? '');

        // 2. Validasi kelengkapan parameter wajib
        if ($user_id <= 0 || empty($old_password) || empty($new_password)) {
            send_json([
                'status' => 'error',
                'message' => 'Parameter tidak lengkap: user_id, kata sandi lama, dan kata sandi baru wajib diisi.'
            ], 400);
        }

        // 3. Validasi panjang minimal kata sandi baru
        if (strlen($new_password) < 6) {
            send_json([
                'status' => 'error',
                'message' => 'Kata sandi baru minimal harus 6 karakter.'
            ], 400);
        }

        // 4. Cegah kata sandi baru sama persis dengan kata sandi lama
        if ($old_password === $new_password) {
            send_json([
                'status' => 'error',
                'message' => 'Kata sandi baru tidak boleh sama dengan kata sandi lama.'
            ], 400);
        }

        // 5. Deteksi nama kolom password di tabel users (password_hash atau password)
        // Ambil data user aktif berdasarkan ID dan verifikasi kesesuaian username jika dikirim
        $colStmt = $pdo->query("SHOW COLUMNS FROM `users`");
        $cols    = $colStmt->fetchAll(PDO::FETCH_COLUMN);
        $pwdCol  = in_array('password_hash', $cols) ? 'password_hash' : (in_array('password', $cols) ? 'password' : 'password');

        if (!empty($username)) {
            $stmt = $pdo->prepare("SELECT id, username, `{$pwdCol}` AS current_hash, is_active FROM users WHERE id = ? AND username = ? AND is_active = 1 LIMIT 1");
            $stmt->execute([$user_id, $username]);
        } else {
            $stmt = $pdo->prepare("SELECT id, username, `{$pwdCol}` AS current_hash, is_active FROM users WHERE id = ? AND is_active = 1 LIMIT 1");
            $stmt->execute([$user_id]);
        }
        $userRow = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$userRow) {
            send_json([
                'status' => 'error',
                'message' => 'Pengguna tidak ditemukan, nonaktif, atau identitas sesi tidak sesuai.'
            ], 404);
        }

        // 6. Verifikasi kata sandi lama menggunakan password_verify() standar
        $isOldValid = false;
        $currentHash = (string)($userRow['current_hash'] ?? '');

        if (password_verify($old_password, $currentHash)) {
            $isOldValid = true;
        } elseif (preg_match('/^[a-f0-9]{32}$/i', $currentHash) && md5($old_password) === $currentHash) {
            // Toleransi transisi: jika hash lama di database masih format MD5 legacy
            $isOldValid = true;
        }

        if (!$isOldValid) {
            send_json([
                'status' => 'error',
                'message' => 'Kata sandi lama yang Anda masukkan salah.'
            ], 401);
        }

        // 7. Enkripsi kata sandi baru menggunakan standar BCRYPT yang aman
        $newHash = password_hash($new_password, PASSWORD_BCRYPT);

        // 8. Update database secara aman dengan prepared statement
        $updStmt = $pdo->prepare("UPDATE users SET `{$pwdCol}` = ? WHERE id = ?");
        $updStmt->execute([$newHash, $userRow['id']]);

        // 9. Berikan respons sukses (tanpa membocorkan password baru/hash di log)
        send_json([
            'status' => 'success',
            'message' => 'Kata sandi berhasil diperbarui. Silakan gunakan kata sandi baru untuk login berikutnya.',
            'data' => [
                'user_id' => $userRow['id'],
                'updated' => true
            ]
        ]);
        break;
```

---

### 3. LANGKAH-LANGKAH PEMASANGAN DI CPANEL RUMAHWEB

1. Buka dashboard **cPanel** -> Buka **File Manager**.
2. Masuk ke folder `/home/eabp2915/public_html/api/`.
3. Klik kanan pada berkas `api.php`, pilih **Edit**.
4. Cari kata kunci `switch ($action)` atau `case 'login':`.
5. Sisipkan seluruh blok kode `case 'change_password':` di atas tepat sebelum penutup `default:` atau `}`.
6. Klik tombol **Save Changes** di pojok kanan atas editor cPanel.

---

### 4. PENGUJIAN SKENARIO FITUR GANTI KATA SANDI

Setelah kode disimpan di `api.php`:
1. **Pengujian 1: Kata Sandi Lama Salah**
   - Di menu Pengaturan, masukkan kata sandi lama yang keliru.
   - Sistem merespons `HTTP 401` dengan pesan merah: *"Kata sandi lama yang Anda masukkan salah."*
2. **Pengujian 2: Konfirmasi Kata Sandi Tidak Cocok**
   - Validasi frontend langsung memblokir submit dengan pesan: *"Konfirmasi kata sandi baru tidak cocok."*
3. **Pengujian 3: Kata Sandi Baru Berhasil Diperbarui**
   - Masukkan kata sandi lama yang benar dan kata sandi baru (minimal 6 karakter).
   - Sistem merespons `HTTP 200` dengan pesan hijau: *"Kata sandi berhasil diperbarui. Silakan gunakan kata sandi baru untuk login selanjutnya."*
4. **Pengujian 4: Login Ulang dengan Password Baru**
   - Logout, lalu login menggunakan kata sandi baru yang baru saja diubah. Login akan langsung berhasil masuk ke Dashboard.
