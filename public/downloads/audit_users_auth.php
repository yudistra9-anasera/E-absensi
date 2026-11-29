<?php
/**
 * CLI AUDIT SCRIPT: Audit Status & Hash Password Tabel Users e-Absensi
 * PT ETAM BERSAMA LESTARI
 *
 * Cara Menjalankan di Server cPanel via SSH / Terminal:
 * php /home/eabp2915/public_html/api/audit_users_auth.php
 *
 * Sesuai Standar Keamanan Master Prompt:
 * - TIDAK membocorkan nilai hash, plaintext, atau kredensial.
 * - Memeriksa format algoritma hash (BCRYPT, ARGON2, MD5, Plaintext, Empty).
 * - Memeriksa kompatibilitas dengan fungsi native password_verify().
 * - Memeriksa status keaktifan akun (is_active) dan role (ADMIN/KRANI).
 */

declare(strict_types=1);

// Cegah akses via browser publik
if (php_sapi_name() !== 'cli') {
    http_response_code(403);
    echo "AKSES DITOLAK: Skrip ini hanya boleh dijalankan melalui CLI Terminal cPanel.\n";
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

echo "========================================================================================\n";
echo "   LAPORAN AUDIT INTEGRITAS OTENTIKASI TABEL USERS — PT ETAM BERSAMA LESTARI\n";
echo "========================================================================================\n";
echo sprintf("%-4s | %-20s | %-22s | %-8s | %-6s | %-16s | %-12s\n", 
    "ID", "Username", "Full Name", "Role", "Active", "Hash Type", "Verify Ready"
);
echo "----------------------------------------------------------------------------------------\n";

// Periksa nama kolom password di tabel users (apakah 'password_hash' atau 'password')
$colStmt = $pdo->query("SHOW COLUMNS FROM `users`");
$columns = $colStmt->fetchAll(PDO::FETCH_COLUMN);

$pwdCol = in_array('password_hash', $columns) ? 'password_hash' : (in_array('password', $columns) ? 'password' : null);

if (!$pwdCol) {
    echo "ERROR: Kolom password tidak ditemukan pada tabel users (tersedia: " . implode(', ', $columns) . ")\n";
    exit(1);
}

$stmt = $pdo->query("SELECT id, username, full_name, role, is_active, `{$pwdCol}` AS hash_val FROM users ORDER BY id ASC");
$users = $stmt->fetchAll();

$stats = [
    'total' => count($users),
    'active' => 0,
    'inactive' => 0,
    'valid_bcrypt' => 0,
    'valid_argon' => 0,
    'legacy_md5' => 0,
    'plaintext_or_unknown' => 0,
    'empty_hash' => 0,
];

foreach ($users as $u) {
    $val = $u['hash_val'] ?? '';
    $hashType = 'UNKNOWN';
    $verifyReady = 'TIDAK';

    $info = password_get_info($val);
    if ($info['algo'] !== null && $info['algo'] !== 0) {
        if ($info['algoName'] === 'bcrypt') {
            $hashType = 'BCRYPT ($2y$)';
            $verifyReady = 'YA (STANDAR)';
            $stats['valid_bcrypt']++;
        } elseif (strpos($info['algoName'], 'argon') !== false) {
            $hashType = 'ARGON2';
            $verifyReady = 'YA (STANDAR)';
            $stats['valid_argon']++;
        } else {
            $hashType = strtoupper($info['algoName']);
            $verifyReady = 'YA';
        }
    } elseif (empty($val)) {
        $hashType = 'KOSONG (NULL)';
        $verifyReady = 'TIDAK';
        $stats['empty_hash']++;
    } elseif (preg_match('/^[a-f0-9]{32}$/i', $val)) {
        $hashType = 'LEGACY MD5';
        $verifyReady = 'TIDAK (BUTUH RESET)';
        $stats['legacy_md5']++;
    } else {
        $hashType = 'PLAINTEXT/CUSTOM';
        $verifyReady = 'TIDAK (BUTUH RESET)';
        $stats['plaintext_or_unknown']++;
    }

    $isActiveStr = ($u['is_active'] == 1) ? 'AKTIF' : 'NONAKTIF';
    if ($u['is_active'] == 1) {
        $stats['active']++;
    } else {
        $stats['inactive']++;
    }

    echo sprintf("%-4d | %-20s | %-22s | %-8s | %-6s | %-16s | %-12s\n",
        $u['id'],
        substr($u['username'], 0, 20),
        substr($u['full_name'] ?? '-', 0, 22),
        $u['role'] ?? 'KRANI',
        $isActiveStr,
        $hashType,
        $verifyReady
    );
}

echo "========================================================================================\n";
echo "RINGKASAN HASIL AUDIT:\n";
echo "- Total Akun Pengguna    : {$stats['total']}\n";
echo "- Akun Berstatus Aktif   : {$stats['active']}\n";
echo "- Akun Berstatus Nonaktif: {$stats['inactive']}\n";
echo "- Format Valid BCRYPT    : {$stats['valid_bcrypt']} akun\n";
echo "- Format Legacy MD5      : {$stats['legacy_md5']} akun\n";
echo "- Format Plaintext/Custom: {$stats['plaintext_or_unknown']} akun\n";
echo "- Password Kosong        : {$stats['empty_hash']} akun\n";
echo "========================================================================================\n";
if ($stats['legacy_md5'] > 0 || $stats['plaintext_or_unknown'] > 0 || $stats['empty_hash'] > 0) {
    echo "REKOMENDASI: Terdapat akun yang tidak menggunakan standar password_hash() BCRYPT.\n";
    echo "Jalankan skrip pemulihan 'recover_users_passwords.php' untuk mereset akun-akun tersebut.\n";
} else {
    echo "STATUS: Seluruh akun telah menggunakan format hash modern yang kompatibel dengan password_verify().\n";
}
echo "========================================================================================\n";
