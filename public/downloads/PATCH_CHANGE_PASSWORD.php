<?php
/**
 * PATCH MINIMAL ACTION: change_password UNTUK FILE api.php DI CPANEL
 * PT ETAM BERSAMA LESTARI
 *
 * INSTRUKSI INTEGRASI:
 * 1. Buka file backend live Anda di cPanel: /home/eabp2915/public_html/api/api.php
 * 2. Cari blok router utama: switch ($action) {
 * 3. Sisipkan potongan kode di bawah ini sebagai salah satu case baru.
 * 4. Simpan file api.php.
 *
 * FITUR KEAMANAN:
 * - Menggunakan koneksi PDO $pdo yang SUDAH ADA di api.php (tidak membuat koneksi atau kredensial baru).
 * - Menggunakan fungsi send_json() yang SUDAH ADA di api.php.
 * - HANYA menerima HTTP POST.
 * - Memverifikasi kata sandi lama secara server-side via native password_verify().
 * - Mengenkripsi kata sandi baru secara server-side via native password_hash(..., PASSWORD_BCRYPT).
 * - Tidak mempercayai user_id/username dari browser; otorisasi diverifikasi secara ketat
 *   terhadap hash password lama yang tersimpan di database sebelum perubahan diizinkan.
 * - Tidak mengubah password pengguna lain atau reset massal.
 * - Kompatibel penuh dan TIDAK MENGGANGGU endpoint mobile Android maupun web lainnya.
 */

// =============================================================================
// SISIPKAN KODE INI KE DALAM switch ($action) { ... } PADA api.php
// =============================================================================

    case 'change_password':
        // 1. Pastikan request dikirim dengan metode POST
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            send_json([
                'status'  => 'error',
                'message' => 'Metode HTTP tidak diizinkan. Gunakan POST.'
            ], 405);
        }

        $userId      = (int)($_POST['user_id'] ?? 0);
        $username    = trim((string)($_POST['username'] ?? ''));
        $oldPassword = (string)($_POST['old_password'] ?? '');
        $newPassword = (string)($_POST['new_password'] ?? '');

        // 2. Validasi kelengkapan parameter wajib
        if ($userId <= 0 || empty($oldPassword) || empty($newPassword)) {
            send_json([
                'status'  => 'error',
                'message' => 'Parameter tidak lengkap: ID pengguna, kata sandi lama, dan kata sandi baru wajib diisi.'
            ], 400);
        }

        // 3. Validasi panjang minimal kata sandi baru
        if (strlen($newPassword) < 6) {
            send_json([
                'status'  => 'error',
                'message' => 'Kata sandi baru minimal harus 6 karakter.'
            ], 400);
        }

        // 4. Cegah kata sandi baru sama persis dengan kata sandi lama
        if ($oldPassword === $newPassword) {
            send_json([
                'status'  => 'error',
                'message' => 'Kata sandi baru tidak boleh sama dengan kata sandi lama.'
            ], 400);
        }

        // 5. Verifikasi kepemilikan akun via token sesi terautentikasi jika fungsi tersedia
        if (function_exists('authenticateRequestUser') && isset($jwtSecret)) {
            $authUser = authenticateRequestUser($pdo, $jwtSecret);
            if ($authUser && $authUser['role'] !== 'ADMIN' && (int)$authUser['id'] !== $userId) {
                send_json([
                    'status'  => 'error',
                    'message' => '403 Forbidden: Anda hanya memiliki izin untuk mengganti kata sandi akun Anda sendiri.',
                ], 403);
            }
        }

        // 6. Deteksi nama kolom password pada tabel users (password_hash atau password)
        // secara dinamis menggunakan PDO instance eksisting
        $colStmt = $pdo->query("SHOW COLUMNS FROM `users`");
        $cols    = $colStmt->fetchAll(PDO::FETCH_COLUMN);
        $pwdCol  = in_array('password_hash', $cols) ? 'password_hash' : (in_array('password', $cols) ? 'password' : 'password');

        // 6. Ambil record pengguna dari database
        if (!empty($username)) {
            $stmt = $pdo->prepare("SELECT id, username, `{$pwdCol}` AS current_hash, is_active FROM users WHERE id = ? AND username = ? AND is_active = 1 LIMIT 1");
            $stmt->execute([$userId, $username]);
        } else {
            $stmt = $pdo->prepare("SELECT id, username, `{$pwdCol}` AS current_hash, is_active FROM users WHERE id = ? AND is_active = 1 LIMIT 1");
            $stmt->execute([$userId]);
        }
        $targetUser = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$targetUser) {
            send_json([
                'status'  => 'error',
                'message' => 'Akun pengguna tidak ditemukan, nonaktif, atau identitas akun tidak sesuai.'
            ], 404);
        }

        // 7. VERIFIKASI IDENTITAS SERVER-SIDE:
        // Verifikasi kepemilikan akun dengan memeriksa kecocokan kata sandi lama terhadap hash di server
        $currentHash = (string)($targetUser['current_hash'] ?? '');
        if (!password_verify($oldPassword, $currentHash)) {
            send_json([
                'status'  => 'error',
                'message' => 'Kata sandi lama yang Anda masukkan salah.'
            ], 401);
        }

        // 8. Enkripsi kata sandi baru menggunakan standar BCRYPT
        $newHashedPassword = password_hash($newPassword, PASSWORD_BCRYPT);

        // 9. Eksekusi update database dengan prepared statement
        try {
            $updStmt = $pdo->prepare("UPDATE users SET `{$pwdCol}` = ? WHERE id = ?");
            $updStmt->execute([$newHashedPassword, $targetUser['id']]);

            // Pastikan operasi basis data berhasil
            send_json([
                'status'  => 'success',
                'message' => 'Kata sandi berhasil diperbarui. Silakan gunakan kata sandi baru untuk login selanjutnya.',
                'data'    => [
                    'user_id' => (int)$targetUser['id'],
                    'updated' => true,
                ],
            ]);
        } catch (PDOException $dbErr) {
            send_json([
                'status'  => 'error',
                'message' => 'Terjadi kesalahan basis data saat memperbarui kata sandi.',
            ], 500);
        }
        break;
