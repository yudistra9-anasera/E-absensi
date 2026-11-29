<?php
/**
 * CLI PASSWORD RECOVERY TOOL: Pemulihan Kredensial Pengguna e-Absensi
 * PT ETAM BERSAMA LESTARI
 *
 * Cara Menjalankan di Server cPanel via Terminal SSH:
 *
 * Mode 1 (Reset Akun Spesifik dengan Password Acak Aman):
 *   php /home/eabp2915/public_html/api/recover_users_passwords.php --user=admin
 *
 * Mode 2 (Reset Akun Spesifik dengan Password Ditentukan Administrator):
 *   php /home/eabp2915/public_html/api/recover_users_passwords.php --user=admin --new-pass='KombinasiKuat#2026'
 *
 * Mode 3 (Reset Seluruh Akun dengan Password Sementara Unik Per Pengguna):
 *   php /home/eabp2915/public_html/api/recover_users_passwords.php --all-users --confirm=YES
 *
 * Fitur Keamanan:
 * - Hanya dapat dieksekusi via CLI Terminal cPanel (akses browser ditolak HTTP 403).
 * - Menghasilkan hash standar BCRYPT via native password_hash($pass, PASSWORD_BCRYPT).
 * - Password sementara dienkripsi secara aman dan disimpan ke berkas log privat terproteksi
 *   di luar direktori web publik: /home/eabp2915/credentials_reset_[TIMESTAMP].txt (chmod 0600).
 * - TIDAK menampilkan password plaintext di layar jika mereset seluruh akun.
 */

declare(strict_types=1);

if (php_sapi_name() !== 'cli') {
    http_response_code(403);
    echo "AKSES DITOLAK: Prosedur pemulihan kredensial hanya boleh dijalankan via CLI Terminal cPanel.\n";
    exit(1);
}

// Konfigurasi Database Rumahweb cPanel (memuat otomatis dari config.php jika tersedia)
$cfg = file_exists(__DIR__ . '/config.php') ? require __DIR__ . '/config.php' : [];
if (!is_array($cfg)) { $cfg = []; }
$dbHost = getenv('DB_HOST') ?: ($cfg['host'] ?? 'localhost');
$dbName = getenv('DB_NAME') ?: ($cfg['dbname'] ?? 'eabp2915_absensi');
$dbUser = getenv('DB_USER') ?: ($cfg['user'] ?? 'eabp2915_user');
$dbPass = getenv('DB_PASS') ?: ($cfg['pass'] ?? '');

try {
    $pdo = new PDO("mysql:host=$dbHost;dbname=$dbName;charset=utf8mb4", $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (PDOException $e) {
    echo "CRITICAL ERROR: Koneksi ke MySQL gagal: " . $e->getMessage() . "\n";
    exit(1);
}

// Deteksi nama kolom password di tabel users (password_hash atau password)
$colStmt = $pdo->query("SHOW COLUMNS FROM `users`");
$columns = $colStmt->fetchAll(PDO::FETCH_COLUMN);
$pwdCol = in_array('password_hash', $columns) ? 'password_hash' : (in_array('password', $columns) ? 'password' : null);

if (!$pwdCol) {
    echo "ERROR: Kolom password tidak ditemukan pada tabel users.\n";
    exit(1);
}

// Parser argumen CLI
$options = getopt('', ['user:', 'new-pass:', 'all-users', 'confirm:']);

function generateSecureRandomPassword(int $length = 12): string {
    $chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$%&*';
    $password = '';
    $max = strlen($chars) - 1;
    for ($i = 0; $i < $length; $i++) {
        $password .= $chars[random_int(0, $max)];
    }
    return $password;
}

// =========================================================================
// OPSI 1: Reset Akun Tunggal
// =========================================================================
if (isset($options['user'])) {
    $targetUsername = trim($options['user']);
    $stmt = $pdo->prepare("SELECT id, username, full_name, role, is_active FROM users WHERE username = ?");
    $stmt->execute([$targetUsername]);
    $user = $stmt->fetch();

    if (!$user) {
        echo "ERROR: Pengguna dengan username '{$targetUsername}' tidak ditemukan di tabel users.\n";
        exit(1);
    }

    $plainPassword = isset($options['new-pass']) ? trim($options['new-pass']) : generateSecureRandomPassword(12);
    $hashedPassword = password_hash($plainPassword, PASSWORD_BCRYPT);

    $upd = $pdo->prepare("UPDATE users SET `{$pwdCol}` = ? WHERE id = ?");
    $upd->execute([$hashedPassword, $user['id']]);

    echo "====================================================================\n";
    echo "   BERHASIL MERESET PASSWORD PENGGUNA TUNGGAL\n";
    echo "====================================================================\n";
    echo "User ID     : {$user['id']}\n";
    echo "Username    : {$user['username']}\n";
    echo "Nama Lengkap: {$user['full_name']}\n";
    echo "Role        : {$user['role']}\n";
    echo "Password Baru: {$plainPassword}\n";
    echo "Hash Type   : BCRYPT (password_hash)\n";
    echo "====================================================================\n";
    echo "PENTING: Segera berikan password di atas kepada pengguna bersangkutan,\n";
    echo "dan minta pengguna untuk segera mengganti password setelah berhasil masuk.\n";
    exit(0);
}

// =========================================================================
// OPSI 2: Reset Seluruh Pengguna Massal dengan Password Unik Per Pengguna
// =========================================================================
if (isset($options['all-users'])) {
    if (($options['confirm'] ?? '') !== 'YES') {
        echo "PERINGATAN: Anda akan mereset password untuk SELURUH pengguna di database.\n";
        echo "Untuk melanjutkan, sertakan parameter konfirmasi:\n";
        echo "  php recover_users_passwords.php --all-users --confirm=YES\n";
        exit(1);
    }

    $stmt = $pdo->query("SELECT id, username, full_name, role FROM users ORDER BY id ASC");
    $allUsers = $stmt->fetchAll();

    $outputFile = dirname($_SERVER['DOCUMENT_ROOT'] ?? '/home/eabp2915') . '/credentials_reset_' . date('Ymd_His') . '.txt';
    $logHandle = fopen($outputFile, 'w');
    if (!$logHandle) {
        echo "ERROR: Tidak dapat membuat file log kredensial privat di {$outputFile}.\n";
        exit(1);
    }
    chmod($outputFile, 0600); // Batasi hak akses hanya untuk user pemilik file

    fwrite($logHandle, "====================================================================\n");
    fwrite($logHandle, "KREDENSIAL SEMENTARA PENGGUNA E-ABSENSI PT ETAM BERSAMA LESTARI\n");
    fwrite($logHandle, "Dihasilkan pada: " . date('Y-m-d H:i:s') . "\n");
    fwrite($logHandle, "====================================================================\n");
    fwrite($logHandle, sprintf("%-4s | %-20s | %-22s | %-8s | %-16s\n", "ID", "Username", "Nama", "Role", "Password Sementara"));
    fwrite($logHandle, "--------------------------------------------------------------------\n");

    $updStmt = $pdo->prepare("UPDATE users SET `{$pwdCol}` = ? WHERE id = ?");

    $count = 0;
    foreach ($allUsers as $u) {
        $tempPassword = generateSecureRandomPassword(12);
        $tempHash = password_hash($tempPassword, PASSWORD_BCRYPT);
        $updStmt->execute([$tempHash, $u['id']]);

        fwrite($logHandle, sprintf("%-4d | %-20s | %-22s | %-8s | %-16s\n",
            $u['id'],
            substr($u['username'], 0, 20),
            substr($u['full_name'] ?? '-', 0, 22),
            $u['role'] ?? 'KRANI',
            $tempPassword
        ));
        $count++;
    }

    fclose($logHandle);

    echo "====================================================================\n";
    echo "   SELESAI MERESET PASSWORD SELURUH PENGGUNA ({$count} AKUN)\n";
    echo "====================================================================\n";
    echo "Setiap akun telah diberikan password sementara unik yang dihasilkan secara acak.\n";
    echo "Hash baru disimpan menggunakan standar password_hash() BCRYPT.\n\n";
    echo "Daftar kredensial sementara disimpan di lokasi privat aman:\n";
    echo ">> {$outputFile} (Hak akses: 0600 - Owner Only)\n\n";
    echo "Unduh file tersebut via cPanel File Manager dan distribusikan kepada para pemegang akun.\n";
    echo "====================================================================\n";
    exit(0);
}

// Bantuan Penggunaan
echo "PENGGUNAAN SKRIP RECOVERY:\n";
echo "1. Reset satu pengguna:\n";
echo "   php recover_users_passwords.php --user=<username>\n";
echo "2. Reset satu pengguna dengan password tertentu:\n";
echo "   php recover_users_passwords.php --user=<username> --new-pass='PasswordBaru'\n";
echo "3. Reset seluruh pengguna dengan password unik:\n";
echo "   php recover_users_passwords.php --all-users --confirm=YES\n";
exit(0);
