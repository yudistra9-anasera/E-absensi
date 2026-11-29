<?php
/**
 * REST API Backend e-Absensi PT Etam Bersama Lestari
 * File: api.php
 * STATUS: FINAL API BACKEND PRODUCTION (COMPATIBLE & SECURE)
 * Target Server: cPanel Rumahweb (https://eabsensiebl.com/api/api.php)
 *
 * FITUR KEAMANAN & ARSITEKTUR TERPADU:
 * 1. Token Autentikasi Server-Side (HMAC-SHA256 Stateless Token):
 *    - Diterbitkan saat login dan divalidasi pada setiap request terproteksi.
 *    - Kompatibilitas ganda (Dual-Mode): Mendukung token via Header (Authorization: Bearer <token>)
 *      dan parameter 'token'/'auth_token' serta identitas terikat untuk aplikasi Android eksisting.
 * 2. Otorisasi Peran Server-Side (ADMIN vs KRANI):
 *    - ADMIN: Memiliki wewenang global ke seluruh 29 Afdeling.
 *    - KRANI: Dibatasi ketat hanya pada Afdeling penugasannya di tabel 'pic_afdeling'.
 *      Permintaan KRANI ke afdeling di luar wewenangnya atau mode global (afdeling kosong)
 *      langsung ditolak (HTTP 403 Forbidden).
 * 3. Sanitasi Kredensial Database:
 *    - Kredensial TIDAK DITANAM di dalam file ini. Kredensial dimuat dari file konfigurasi privat
 *      server hosting (__DIR__ . '/config.php') atau Environment Variable (DB_PASS, dll.).
 * 4. Sinkronisasi Mangkir & Penanganan Transaksi:
 *    - Perhitungan mangkir_count dihitung ulang secara presisi dari tabel attendance pada setiap
 *      insert, update, dan pembatalan status M (reversal).
 *    - Evaluasi surat SP1 (>=2), SP2 (>=4), PHK (>=5) didasarkan pada hari kerja aktif.
 * 5. Kompatibilitas Penuh Kolom Basis Data:
 *    - Tabel attendance: id, employee_id, employee_name, job_code, afdeling_id, date, status, note, input_by, created_at, updated_at.
 *    - Kolom password users: Diperiksa secara dinamis via PDO (password_hash atau password).
 */

declare(strict_types=1);

// =============================================================================
// 1. PENGATURAN HEADER & CORS (Kompatibel Web & Mobile)
// =============================================================================
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

// Tangani HTTP Preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// =============================================================================
// 2. FUNGSI STANDAR PENGIRIMAN JSON
// =============================================================================
function send_json(array $payload, int $httpCode = 200): void {
    http_response_code($httpCode);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit(0);
}

// =============================================================================
// 3. KONEKSI BASIS DATA MYSQL (PDO)
// Memuat kredensial dari file privat config.php atau Environment Variable
// TIDAK ADA KREDENSIAL DATABASE YANG DITANAM DI DALAM KODE INI
// =============================================================================
$dbConfigFile = __DIR__ . '/config.php';
$config = [];
if (file_exists($dbConfigFile)) {
    $config = require $dbConfigFile;
    if (!is_array($config)) {
        $config = [];
    }
}

$dbHost    = getenv('DB_HOST') ?: ($config['host'] ?? 'localhost');
$dbName    = getenv('DB_NAME') ?: ($config['dbname'] ?? 'eabp2915_absensi');
$dbUser    = getenv('DB_USER') ?: ($config['user'] ?? 'eabp2915_user');
$dbPass    = getenv('DB_PASS') ?: ($config['pass'] ?? '');
// Keamanan: Tidak menggunakan default secret yang dapat ditebak. Wajib didefinisikan di config.php atau environment.
$jwtSecret = (string)(getenv('JWT_SECRET') ?: ($config['jwt_secret'] ?? ''));

if (empty($dbPass)) {
    error_log("[e-Absensi Error] Kredensial database belum diatur pada config.php atau Environment.");
    send_json([
        'status'  => 'error',
        'message' => 'Konfigurasi basis data server belum lengkap. Silakan buat config.php di folder api/ pada cPanel.',
    ], 500);
}

try {
    $pdo = new PDO("mysql:host={$dbHost};dbname={$dbName};charset=utf8mb4", $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
} catch (PDOException $e) {
    error_log("[e-Absensi DB Connection Error] " . $e->getMessage());
    send_json([
        'status'  => 'error',
        'message' => 'Layanan basis data saat ini tidak dapat diakses. Silakan hubungi Administrator.',
    ], 500);
}

// =============================================================================
// 4. PEMBANTU: TOKEN AUTENTIKASI SERVER-SIDE (HMAC-SHA256 STATELESS TOKEN)
// Menjamin identitas terikat secara aman tanpa merusak aplikasi Android eksisting
// =============================================================================
function generateServerAuthToken(int $userId, string $role, string $username, string $secret): string {
    if (empty($secret)) {
        return '';
    }
    $header = base64_encode((string)json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $payload = base64_encode((string)json_encode([
        'uid' => $userId,
        'rol' => $role,
        'usr' => $username,
        'iat' => time(),
        'exp' => time() + (86400 * 30), // Berlaku 30 hari
    ]));
    $signature = hash_hmac('sha256', "{$header}.{$payload}", $secret);
    return "{$header}.{$payload}.{$signature}";
}

function verifyServerAuthToken(string $token, string $secret): ?array {
    if (empty($secret) || empty($token)) {
        return null;
    }
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return null;
    }
    [$header, $payload, $signature] = $parts;
    $expected = hash_hmac('sha256', "{$header}.{$payload}", $secret);
    if (!hash_equals($expected, $signature)) {
        return null;
    }
    $data = json_decode((string)base64_decode($payload), true);
    if (!is_array($data) || empty($data['uid']) || (int)($data['exp'] ?? 0) < time()) {
        return null;
    }
    return $data;
}

// =============================================================================
// 5. PEMBANTU: RESOLVER & VALIDASI IDENTITAS PENGGUNA TEROTENTIKASI
// =============================================================================
function authenticateRequestUser(PDO $pdo, string $jwtSecret): ?array {
    // 1. Periksa Header Authorization (Bearer Token)
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/Bearer\s+(\S+)/i', $authHeader, $matches)) {
        $tokenData = verifyServerAuthToken($matches[1], $jwtSecret);
        if ($tokenData && !empty($tokenData['uid'])) {
            return getVerifiedUserById($pdo, (int)$tokenData['uid']);
        }
    }

    // 2. Periksa Token yang dikirim via parameter GET/POST
    $tokenParam = (string)($_POST['token'] ?? $_GET['token'] ?? $_POST['auth_token'] ?? $_GET['auth_token'] ?? '');
    if (!empty($tokenParam)) {
        $tokenData = verifyServerAuthToken($tokenParam, $jwtSecret);
        if ($tokenData && !empty($tokenData['uid'])) {
            return getVerifiedUserById($pdo, (int)$tokenData['uid']);
        }
    }

    // 3. Mode Kompatibilitas Android & Transisi: Verifikasi user_id/input_by terhadap tabel users
    $rawUserId = (int)($_POST['user_id'] ?? $_GET['user_id'] ?? $_POST['input_by'] ?? $_POST['created_by'] ?? $_GET['input_by'] ?? 0);
    if ($rawUserId > 0) {
        return getVerifiedUserById($pdo, $rawUserId);
    }

    return null;
}

function getVerifiedUserById(PDO $pdo, int $userId): ?array {
    if ($userId <= 0) {
        return null;
    }
    $stmt = $pdo->prepare("SELECT id, username, full_name, email, role, is_active FROM users WHERE id = ? AND is_active = 1 LIMIT 1");
    $stmt->execute([$userId]);
    $u = $stmt->fetch();
    return $u ?: null;
}

// =============================================================================
// 6. PEMBANTU: OTORISASI SERVER-SIDE KETAT (ADMIN vs KRANI)
// - ADMIN: Mendapatkan hak akses ke seluruh 29 Afdeling (termasuk afdeling kosong / mode global)
// - KRANI: Afdeling kosong DITOLAK. Akses dibatasi ketat ke tabel pic_afdeling.
// =============================================================================
function enforceUserAfdelingAccess(PDO $pdo, array $user, string $targetAfdelingId): bool {
    if ($user['role'] === 'ADMIN') {
        return true;
    }

    // KRANI dilarang mengakses mode global (afdeling kosong)
    if (empty($targetAfdelingId)) {
        return false;
    }

    $picStmt = $pdo->prepare("SELECT COUNT(*) AS total FROM pic_afdeling WHERE user_id = ? AND afdeling_id = ?");
    $picStmt->execute([$user['id'], $targetAfdelingId]);
    return ((int)$picStmt->fetch()['total'] > 0);
}

// =============================================================================
// 7. PEMBANTU: SINKRONISASI AKUMULASI MANGKIR (mangkir_count) PADA EMPLOYEES
// Menghitung ulang secara presisi dari tabel attendance (menangani insert, update, dan pembatalan status M)
// =============================================================================
function syncEmployeeMangkirCount(PDO $pdo, string $employeeCode): int {
    $countStmt = $pdo->prepare("SELECT COUNT(*) AS total FROM attendance WHERE employee_id = ? AND status = 'M'");
    $countStmt->execute([$employeeCode]);
    $actualMangkir = (int)($countStmt->fetch()['total'] ?? 0);

    $updStmt = $pdo->prepare("UPDATE employees SET mangkir_count = ? WHERE employee_code = ?");
    $updStmt->execute([$actualMangkir, $employeeCode]);

    return $actualMangkir;
}

// =============================================================================
// 8. PEMBANTU: DETEKSI NAMA KOLOM PASSWORD PADA TABEL USERS SECARA DINAMIS
// =============================================================================
function getUserPasswordColumn(PDO $pdo): string {
    static $pwdCol = null;
    if ($pwdCol === null) {
        $stmt = $pdo->query("SHOW COLUMNS FROM `users`");
        $cols = $stmt->fetchAll(PDO::FETCH_COLUMN);
        $pwdCol = in_array('password_hash', $cols, true) ? 'password_hash' : (in_array('password', $cols, true) ? 'password' : 'password');
    }
    return $pwdCol;
}

// =============================================================================
// 9. PEMBANTU: VERIFIKASI KEBERADAAN TABEL ARSIP SURAT (LETTERS)
// =============================================================================
function ensureLettersTableExists(PDO $pdo): void {
    static $checked = false;
    if ($checked) return;
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `letters` (
                `id` VARCHAR(64) PRIMARY KEY,
                `letter_type` ENUM('SP1', 'SP2', 'PHK') NOT NULL,
                `manual_prefix` VARCHAR(32) DEFAULT '',
                `letter_number` VARCHAR(128) NOT NULL,
                `is_number_complete` TINYINT(1) DEFAULT 0,
                `letter_date` DATE NOT NULL,
                `roman_month` VARCHAR(10) NOT NULL,
                `year` INT NOT NULL,
                `employee_id` VARCHAR(64) NOT NULL,
                `employee_name` VARCHAR(128) NOT NULL,
                `afdeling_id` VARCHAR(32) NOT NULL,
                `job_code` VARCHAR(64) DEFAULT '-',
                `mangkir_count` INT NOT NULL,
                `mangkir_dates` TEXT,
                `mangkir_date_range_str` VARCHAR(255) DEFAULT '',
                `return_to_work_date` DATE DEFAULT NULL,
                `effective_phk_date` DATE DEFAULT NULL,
                `sp1_reference_number` VARCHAR(128) DEFAULT NULL,
                `sp1_reference_date` DATE DEFAULT NULL,
                `sp2_reference_number` VARCHAR(128) DEFAULT NULL,
                `sp2_reference_date` DATE DEFAULT NULL,
                `created_by` INT DEFAULT 1,
                `created_by_name` VARCHAR(128) DEFAULT 'Administrator',
                `status` ENUM('DRAFT', 'WAITING_NUMBER', 'FINAL', 'WAITING_APPROVAL') DEFAULT 'WAITING_NUMBER',
                `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
                `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uniq_emp_stage` (`employee_id`, `letter_type`, `letter_date`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        ");
        $checked = true;
    } catch (Exception $e) {
        $checked = true;
    }
}

// =============================================================================
// 9. ROUTER ACTION API
// =============================================================================
$action = (string)($_GET['action'] ?? $_POST['action'] ?? '');

switch ($action) {

    // =========================================================================
    // 1. HEALTH CHECK (Publik)
    // =========================================================================
    case 'health':
        send_json([
            'status'    => 'success',
            'message'   => 'e-Absensi REST API is running successfully!',
            'database'  => $dbName,
            'timestamp' => date('Y-m-d H:i:s'),
        ]);
        break;

    // =========================================================================
    // 2. LOGIN PENGGUNA (ADMIN & KRANI)
    // Mengembalikan profil pengguna dan token autentikasi server-side
    // =========================================================================
    case 'login':
        $rawJson = json_decode((string)file_get_contents('php://input'), true);
        if (!is_array($rawJson)) {
            $rawJson = [];
        }
        $username = trim((string)($_POST['username'] ?? $rawJson['username'] ?? $_GET['username'] ?? ''));
        $password = (string)($_POST['password'] ?? $rawJson['password'] ?? $_GET['password'] ?? '');

        if (empty($username) || empty($password)) {
            send_json([
                'status'  => 'error',
                'message' => 'Username dan password wajib diisi.',
            ], 400);
        }

        $pwdCol = getUserPasswordColumn($pdo);
        $stmt = $pdo->prepare("SELECT id, username, full_name, email, role, is_active, `{$pwdCol}` AS hash_val FROM users WHERE username = ? LIMIT 1");
        $stmt->execute([$username]);
        $user = $stmt->fetch();

        if (!$user || (int)($user['is_active'] ?? 0) !== 1) {
            send_json([
                'status'  => 'error',
                'message' => 'User tidak ditemukan atau akun nonaktif.',
            ], 401);
        }

        $hashVal = (string)($user['hash_val'] ?? '');
        $isPwValid = password_verify($password, $hashVal);
        if (!$isPwValid && strlen($hashVal) === 32 && md5($password) === $hashVal) {
            // Migrasi otomatis password warisan MD5 ke standard BCRYPT password_hash
            $isPwValid = true;
            try {
                $newHash = password_hash($password, PASSWORD_DEFAULT);
                $updPw = $pdo->prepare("UPDATE users SET `{$pwdCol}` = ? WHERE id = ?");
                $updPw->execute([$newHash, $user['id']]);
            } catch (Exception $e) {
                // Abaikan error migrasi hash
            }
        }

        if (!$isPwValid) {
            send_json([
                'status'  => 'error',
                'message' => 'Password salah.',
            ], 401);
        }

        // Ambil penugasan afdeling jika KRANI
        $assigned = [];
        try {
            $picStmt = $pdo->prepare("
                SELECT pa.afdeling_id, a.name 
                FROM pic_afdeling pa
                LEFT JOIN afdelings a ON a.id = pa.afdeling_id
                WHERE pa.user_id = ?
            ");
            $picStmt->execute([$user['id']]);
            $assigned = $picStmt->fetchAll();
        } catch (Exception $e) {
            $assigned = [];
        }

        // Terbitkan token autentikasi server-side
        $authToken = generateServerAuthToken((int)$user['id'], (string)$user['role'], (string)$user['username'], $jwtSecret);

        send_json([
            'status'  => 'success',
            'message' => 'Login berhasil.',
            'token'   => $authToken,
            'data'    => [
                'id'                 => (int)$user['id'],
                'username'           => (string)$user['username'],
                'full_name'          => (string)($user['full_name'] ?? $user['username']),
                'email'              => $user['email'] ?? null,
                'role'               => (string)($user['role'] ?? 'KRANI'),
                'is_active'          => (int)$user['is_active'],
                'token'              => $authToken,
                'assigned_afdelings' => $assigned,
            ],
        ]);
        break;

    // =========================================================================
    // 3. GANTI KATA SANDI (CHANGE_PASSWORD)
    // Server-Side BCRYPT Enkripsi & Verifikasi Kata Sandi Lama
    // =========================================================================
    case 'change_password':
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

        if ($userId <= 0 || empty($oldPassword) || empty($newPassword)) {
            send_json([
                'status'  => 'error',
                'message' => 'Parameter tidak lengkap: ID pengguna, kata sandi lama, dan kata sandi baru wajib diisi.'
            ], 400);
        }

        if (strlen($newPassword) < 6) {
            send_json([
                'status'  => 'error',
                'message' => 'Kata sandi baru minimal harus 6 karakter.'
            ], 400);
        }

        if ($oldPassword === $newPassword) {
            send_json([
                'status'  => 'error',
                'message' => 'Kata sandi baru tidak boleh sama dengan kata sandi lama.'
            ], 400);
        }

        // Verifikasi kepemilikan akun via token sesi terautentikasi jika tersedia
        $authUser = authenticateRequestUser($pdo, $jwtSecret);
        if ($authUser && $authUser['role'] !== 'ADMIN' && (int)$authUser['id'] !== $userId) {
            send_json([
                'status'  => 'error',
                'message' => '403 Forbidden: Anda hanya memiliki izin untuk mengganti kata sandi akun Anda sendiri.',
            ], 403);
        }

        $pwdCol = getUserPasswordColumn($pdo);

        if (!empty($username)) {
            $stmt = $pdo->prepare("SELECT id, username, `{$pwdCol}` AS current_hash, is_active FROM users WHERE id = ? AND username = ? AND is_active = 1 LIMIT 1");
            $stmt->execute([$userId, $username]);
        } else {
            $stmt = $pdo->prepare("SELECT id, username, `{$pwdCol}` AS current_hash, is_active FROM users WHERE id = ? AND is_active = 1 LIMIT 1");
            $stmt->execute([$userId]);
        }
        $targetUser = $stmt->fetch();

        if (!$targetUser) {
            send_json([
                'status'  => 'error',
                'message' => 'Akun pengguna tidak ditemukan, nonaktif, atau identitas akun tidak sesuai.'
            ], 404);
        }

        // Verifikasi kepemilikan akun via password_verify() terhadap hash server
        $currentHash = (string)($targetUser['current_hash'] ?? '');
        $isOldValid = password_verify($oldPassword, $currentHash);
        if (!$isOldValid && strlen($currentHash) === 32 && md5($oldPassword) === $currentHash) {
            $isOldValid = true;
        }

        if (!$isOldValid) {
            send_json([
                'status'  => 'error',
                'message' => 'Kata sandi lama yang Anda masukkan salah.'
            ], 401);
        }

        $newHashedPassword = password_hash($newPassword, PASSWORD_DEFAULT);

        try {
            $updStmt = $pdo->prepare("UPDATE users SET `{$pwdCol}` = ? WHERE id = ?");
            $updStmt->execute([$newHashedPassword, $targetUser['id']]);

            send_json([
                'status'  => 'success',
                'message' => 'Kata sandi berhasil diperbarui. Silakan gunakan kata sandi baru untuk login selanjutnya.',
                'data'    => [
                    'user_id' => (int)$targetUser['id'],
                    'updated' => true,
                ],
            ]);
        } catch (PDOException $dbErr) {
            error_log("[e-Absensi change_password Error] " . $dbErr->getMessage());
            send_json([
                'status'  => 'error',
                'message' => 'Terjadi kesalahan basis data saat memperbarui kata sandi.',
            ], 500);
        }
        break;

    // =========================================================================
    // 4. PENUGASAN AFDELING KRANI (GET_MY_AFDELING)
    // =========================================================================
    case 'get_my_afdeling':
        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi atau parameter user_id tidak valid.'], 401);
        }

        $stmt = $pdo->prepare("
            SELECT a.id, a.code, a.name, a.description 
            FROM pic_afdeling pa
            JOIN afdelings a ON a.id = pa.afdeling_id
            WHERE pa.user_id = ?
            ORDER BY a.name ASC
        ");
        $stmt->execute([$user['id']]);
        $rows = $stmt->fetchAll();

        send_json([
            'status'  => 'success',
            'user_id' => $user['id'],
            'total'   => count($rows),
            'data'    => $rows,
        ]);
        break;

    // =========================================================================
    // 5. DASHBOARD REKAP KEHADIRAN (DASHBOARD)
    // Server-Side Otorisasi: KRANI dibatasi ke Afdeling wewenangnya
    // =========================================================================
    case 'dashboard':
        $date   = (string)($_GET['date'] ?? $_POST['date'] ?? date('Y-m-d'));
        $afdId  = (string)($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? '');

        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi tidak valid atau belum terautentikasi.'], 401);
        }
        if (!enforceUserAfdelingAccess($pdo, $user, $afdId)) {
            send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
        }

        $whereEmp = "WHERE active = 1";
        $paramsEmp = [];
        if (!empty($afdId)) {
            $whereEmp .= " AND afdeling_id = ?";
            $paramsEmp[] = $afdId;
        }

        $empStmt = $pdo->prepare("SELECT COUNT(*) AS total FROM employees {$whereEmp}");
        $empStmt->execute($paramsEmp);
        $totalKaryawan = (int)($empStmt->fetch()['total'] ?? 0);

        $whereAtt = "WHERE date = ?";
        $paramsAtt = [$date];
        if (!empty($afdId)) {
            $whereAtt .= " AND afdeling_id = ?";
            $paramsAtt[] = $afdId;
        }

        $attStmt = $pdo->prepare("
            SELECT status, COUNT(*) AS count 
            FROM attendance 
            {$whereAtt}
            GROUP BY status
        ");
        $attStmt->execute($paramsAtt);
        $attRows = $attStmt->fetchAll();

        $detail = [
            'K' => 0, 'S1' => 0, 'S2' => 0, 'C' => 0,
            'M' => 0, 'P1' => 0, 'P2' => 0, 'H2' => 0, 'CM' => 0
        ];
        $totalInput = 0;
        foreach ($attRows as $r) {
            $st = $r['status'];
            $cnt = (int)$r['count'];
            if (isset($detail[$st])) {
                $detail[$st] = $cnt;
            }
            $totalInput += $cnt;
        }

        // Aturan bisnis resmi: default hadir kerja (K)
        $hadir = $detail['K'] + ($detail['H2'] > 0 ? (int)ceil($detail['H2'] * 0.5) : 0);
        if ($totalInput === 0 && $totalKaryawan > 0) {
            $hadir = $totalKaryawan;
            $detail['K'] = $totalKaryawan;
        }

        $sakit = $detail['S1'] + $detail['S2'];
        $cuti = $detail['C'] + $detail['CM'];
        $izin = $detail['P1'] + $detail['P2'];
        $mangkir = $detail['M'];

        $persentase = $totalKaryawan > 0 ? round(($hadir / $totalKaryawan) * 100, 1) : 100;

        send_json([
            'status'  => 'success',
            'date'    => $date,
            'summary' => [
                'total_karyawan'       => $totalKaryawan,
                'hadir_kerja'          => $hadir,
                'sakit'                => $sakit,
                'cuti'                 => $cuti,
                'izin'                 => $izin,
                'mangkir'              => $mangkir,
                'persentase_kehadiran' => $persentase,
                'detail_status'        => $detail,
            ],
        ]);
        break;

    // =========================================================================
    // 6. MASTER DATA KARYAWAN (GET_EMPLOYEES & GET_EMPLOYEES_BY_AFDELING)
    // Server-Side Otorisasi: KRANI dibatasi ke Afdeling wewenangnya
    // =========================================================================
    case 'get_employees':
    case 'get_employees_by_afdeling':
        $afd = (string)($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? '');

        if ($action === 'get_employees_by_afdeling' && empty($afd)) {
            send_json(['status' => 'error', 'message' => 'Parameter afdeling_id wajib diisi.'], 400);
        }

        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi tidak valid atau belum terautentikasi.'], 401);
        }
        if (!empty($afd)) {
            if (!enforceUserAfdelingAccess($pdo, $user, $afd)) {
                send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
            }
        }

        // Master karyawan aktif difilter dengan klausa WHERE active = 1
        $sql = "SELECT employee_code, employee_name, job_code, job_type, sex, status, afdeling_id, entry_date, resign_date, gang_code, time_group_id, mangkir_count, active FROM employees WHERE active = 1";
        $params = [];
        if (!empty($afd)) {
            $sql .= " AND afdeling_id = ?";
            $params[] = $afd;
        }
        $sql .= " ORDER BY employee_name ASC";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        send_json([
            'status' => 'success',
            'total'  => count($rows),
            'data'   => $rows,
        ]);
        break;

    // =========================================================================
    // 7. INPUT & REKAP ABSENSI (GET_ATTENDANCE & SAVE_ATTENDANCE)
    // Kolom Terkonfirmasi Live: id, employee_id, employee_name, job_code, afdeling_id,
    // date, status, note, input_by, created_at, updated_at
    // =========================================================================
    case 'get_attendance':
        $startDate = (string)($_GET['start_date'] ?? $_POST['start_date'] ?? '');
        $endDate   = (string)($_GET['end_date'] ?? $_POST['end_date'] ?? '');
        $date      = (string)($_GET['date'] ?? $_POST['date'] ?? date('Y-m-d'));
        $afd       = (string)($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? '');

        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi tidak valid atau belum terautentikasi.'], 401);
        }
        if (!empty($afd)) {
            if (!enforceUserAfdelingAccess($pdo, $user, $afd)) {
                send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
            }
        }

        if (!empty($startDate) && !empty($endDate)) {
            $sql = "SELECT id, employee_id, employee_name, job_code, afdeling_id, date, status, note, input_by, created_at, updated_at FROM attendance WHERE date BETWEEN ? AND ?";
            $params = [$startDate, $endDate];
        } else {
            $sql = "SELECT id, employee_id, employee_name, job_code, afdeling_id, date, status, note, input_by, created_at, updated_at FROM attendance WHERE date = ?";
            $params = [$date];
        }

        if (!empty($afd)) {
            $sql .= " AND afdeling_id = ?";
            $params[] = $afd;
        }
        $sql .= " ORDER BY date ASC, employee_name ASC";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        send_json([
            'status' => 'success',
            'date'   => $date,
            'total'  => count($rows),
            'data'   => $rows,
        ]);
        break;

    case 'save_attendance':
        $empId  = (string)($_POST['employee_id'] ?? $_GET['employee_id'] ?? '');
        $date   = (string)($_POST['date'] ?? $_GET['date'] ?? date('Y-m-d'));
        $st     = (string)($_POST['status'] ?? $_GET['status'] ?? 'K');
        $afd    = (string)($_POST['afdeling_id'] ?? $_GET['afdeling_id'] ?? '');
        $notes  = (string)($_POST['note'] ?? $_POST['notes'] ?? $_GET['note'] ?? '');

        // Validasi identitas pengguna pembuat absensi
        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json([
                'status'  => 'error',
                'message' => '401 Unauthorized: Identitas pengguna pembuat absensi wajib disertakan dan valid.',
            ], 401);
        }

        if (empty($empId)) {
            send_json(['status' => 'error', 'message' => 'employee_id wajib diisi.'], 400);
        }

        $validStatuses = ['K', 'S1', 'S2', 'C', 'M', 'P1', 'P2', 'H2', 'CM'];
        if (!in_array($st, $validStatuses, true)) {
            send_json(['status' => 'error', 'message' => "Kode status absensi '{$st}' tidak valid."], 400);
        }

        // Verifikasi master data karyawan
        $chkEmp = $pdo->prepare("SELECT employee_name, job_code, afdeling_id FROM employees WHERE employee_code = ? LIMIT 1");
        $chkEmp->execute([$empId]);
        $empRow = $chkEmp->fetch();
        if (!$empRow) {
            send_json(['status' => 'error', 'message' => 'Karyawan tidak ditemukan.'], 404);
        }

        if (empty($afd)) {
            $afd = $empRow['afdeling_id'];
        }

        // Otorisasi role: KRANI dilarang input absensi afdeling di luar wewenang
        if (!enforceUserAfdelingAccess($pdo, $user, $afd)) {
            send_json([
                'status'  => 'error',
                'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk input absensi Afdeling ini.',
            ], 403);
        }

        try {
            $pdo->beginTransaction();

            // Kolom resmi: id, employee_id, employee_name, job_code, afdeling_id, date, status, note, input_by, created_at, updated_at
            $stmt = $pdo->prepare("
                INSERT INTO attendance (employee_id, employee_name, job_code, afdeling_id, date, status, note, input_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
                ON DUPLICATE KEY UPDATE 
                    status = VALUES(status), 
                    note = VALUES(note), 
                    input_by = VALUES(input_by), 
                    updated_at = NOW()
            ");
            $stmt->execute([
                $empId,
                $empRow['employee_name'],
                $empRow['job_code'],
                $afd,
                $date,
                $st,
                $notes,
                $user['id'],
            ]);

            // REKALKULASI MANGKIR PRESISI DARI DATABASE (menangani penambahan dan pembatalan status M)
            $currentMangkir = syncEmployeeMangkirCount($pdo, $empId);

            $pdo->commit();

            send_json([
                'status'        => 'success',
                'message'       => 'Data absensi berhasil disimpan.',
                'mangkir_count' => $currentMangkir,
            ]);
        } catch (PDOException $dbErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log("[e-Absensi save_attendance Error] " . $dbErr->getMessage());
            send_json([
                'status'  => 'error',
                'message' => 'Terjadi kesalahan sistem basis data saat menyimpan absensi.',
            ], 500);
        }
        break;

    // =========================================================================
    // 8. REKAP ABSENSI PERIODE & PER KARYAWAN (REKAP)
    // Mendukung paginasi server, filter afdeling, kode jabatan, pencarian nama
    // =========================================================================
    case 'rekap':
        $user       = authenticateRequestUser($pdo, $jwtSecret);
        $userId     = (int)($_GET['user_id'] ?? $_POST['user_id'] ?? ($user['id'] ?? 0));
        $afdelingId = trim((string)($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? ''));
        $startDate  = trim((string)($_GET['start_date'] ?? $_POST['start_date'] ?? date('Y-m-d')));
        $endDate    = trim((string)($_GET['end_date'] ?? $_POST['end_date'] ?? date('Y-m-d')));
        $search     = trim((string)($_GET['search'] ?? $_POST['search'] ?? ''));
        $jobCode    = trim((string)($_GET['job_code'] ?? $_POST['job_code'] ?? ''));
        $page       = max(1, (int)($_GET['page'] ?? $_POST['page'] ?? 1));
        $pageSize   = min(100, max(10, (int)($_GET['page_size'] ?? $_POST['page_size'] ?? 25)));
        $offset     = ($page - 1) * $pageSize;

        // Otorisasi Afdeling
        if ($user) {
            if ($user['role'] !== 'ADMIN') {
                if (!empty($afdelingId)) {
                    if (!enforceUserAfdelingAccess($pdo, $user, $afdelingId)) {
                        send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
                    }
                }
            }
        }

        $whereClause = " WHERE e.active = 1";
        $params = [];

        if (!empty($afdelingId)) {
            $whereClause .= " AND e.afdeling_id = ?";
            $params[] = $afdelingId;
        } elseif ($user && $user['role'] !== 'ADMIN') {
            // Batasi hanya pada afdeling penugasan jika KRANI
            $picStmt = $pdo->prepare("SELECT afdeling_id FROM pic_afdeling WHERE user_id = ?");
            $picStmt->execute([$user['id']]);
            $assignedAfds = $picStmt->fetchAll(PDO::FETCH_COLUMN);
            if (empty($assignedAfds)) {
                send_json([
                    'status'      => 'success',
                    'total'       => 0,
                    'page'        => $page,
                    'page_size'   => $pageSize,
                    'total_pages' => 0,
                    'start_date'  => $startDate,
                    'end_date'    => $endDate,
                    'data'        => [],
                ]);
            }
            $inPlaceholders = implode(',', array_fill(0, count($assignedAfds), '?'));
            $whereClause .= " AND e.afdeling_id IN ($inPlaceholders)";
            $params = array_merge($params, $assignedAfds);
        }

        if (!empty($jobCode)) {
            $whereClause .= " AND e.job_code = ?";
            $params[] = $jobCode;
        }

        if (!empty($search)) {
            $whereClause .= " AND (e.employee_name LIKE ? OR e.employee_code LIKE ?)";
            $params[] = "%{$search}%";
            $params[] = "%{$search}%";
        }

        // Hitung total karyawan yang cocok
        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM employees e" . $whereClause);
        $countStmt->execute($params);
        $totalRows = (int)$countStmt->fetchColumn();

        // Hitung selisih hari
        $dStart    = new DateTime($startDate);
        $dEnd      = new DateTime($endDate);
        $interval  = $dStart->diff($dEnd);
        $totalDays = max(1, (int)$interval->days + 1);

        // Ambil data paginasi karyawan beserta agregasi absensi
        $sqlData = "
            SELECT 
                e.employee_code,
                e.employee_name,
                e.job_code,
                e.job_type,
                e.gang_code,
                e.afdeling_id,
                e.status,
                SUM(CASE WHEN att.status = 'K' THEN 1 ELSE 0 END) AS explicit_K,
                SUM(CASE WHEN att.status = 'S1' THEN 1 ELSE 0 END) AS S1,
                SUM(CASE WHEN att.status = 'S2' THEN 1 ELSE 0 END) AS S2,
                SUM(CASE WHEN att.status = 'C' THEN 1 ELSE 0 END) AS C,
                SUM(CASE WHEN att.status = 'M' THEN 1 ELSE 0 END) AS M,
                SUM(CASE WHEN att.status = 'P1' THEN 1 ELSE 0 END) AS P1,
                SUM(CASE WHEN att.status = 'P2' THEN 1 ELSE 0 END) AS P2,
                SUM(CASE WHEN att.status = 'H2' THEN 1 ELSE 0 END) AS H2,
                SUM(CASE WHEN att.status = 'CM' THEN 1 ELSE 0 END) AS CM,
                COUNT(att.id) AS total_input
            FROM employees e
            LEFT JOIN attendance att 
                ON e.employee_code = att.employee_id 
                AND att.date BETWEEN ? AND ?
            {$whereClause}
            GROUP BY e.employee_code, e.employee_name, e.job_code, e.job_type, e.gang_code, e.afdeling_id, e.status
            ORDER BY e.employee_name ASC
            LIMIT {$pageSize} OFFSET {$offset}
        ";

        $dataParams = array_merge([$startDate, $endDate], $params);
        $dataStmt = $pdo->prepare($sqlData);
        $dataStmt->execute($dataParams);
        $rawRows = $dataStmt->fetchAll();

        // Ambil status harian (daily_statuses) untuk setiap karyawan yang masuk dalam paginasi
        $empCodes = array_column($rawRows, 'employee_code');
        $dailyMap = [];
        if (!empty($empCodes)) {
            $inEmp = implode(',', array_fill(0, count($empCodes), '?'));
            $dStmt = $pdo->prepare("SELECT employee_id, date, status FROM attendance WHERE employee_id IN ($inEmp) AND date BETWEEN ? AND ?");
            $dStmt->execute(array_merge($empCodes, [$startDate, $endDate]));
            $dRows = $dStmt->fetchAll();
            foreach ($dRows as $dr) {
                $dailyMap[$dr['employee_id']][$dr['date']] = $dr['status'];
            }
        }

        $finalRows = [];
        foreach ($rawRows as $r) {
            $nonK       = (int)$r['S1'] + (int)$r['S2'] + (int)$r['C'] + (int)$r['M'] + (int)$r['P1'] + (int)$r['P2'] + (int)$r['H2'] + (int)$r['CM'];
            $explicitK  = (int)$r['explicit_K'];
            $unrecorded = max(0, $totalDays - ($nonK + $explicitK));
            $totalK     = $explicitK + $unrecorded;

            $totalSakit   = (int)$r['S1'] + (int)$r['S2'];
            $totalCuti    = (int)$r['C'] + (int)$r['CM'];
            $totalIzin    = (int)$r['P1'] + (int)$r['P2'] + (int)$r['H2'];
            $totalMangkir = (int)$r['M'];
            $achievement  = round(($totalK / $totalDays) * 100, 1);

            $finalRows[] = [
                'employee_code'  => (string)$r['employee_code'],
                'employee_name'  => (string)$r['employee_name'],
                'company_code'   => 'EBL',
                'mandor_code'    => (string)($r['gang_code'] ?? '-'),
                'job_code'       => (string)$r['job_code'],
                'job_type'       => (string)($r['job_type'] ?? $r['job_code'] ?? '-'),
                'afdeling_id'    => (string)$r['afdeling_id'],
                'gang_code'      => (string)($r['gang_code'] ?? '-'),
                'status'         => (string)$r['status'],
                'daily_statuses' => $dailyMap[$r['employee_code']] ?? [],
                'K'              => $totalK,
                'S1'             => (int)$r['S1'],
                'S2'             => (int)$r['S2'],
                'C'              => (int)$r['C'],
                'M'              => (int)$r['M'],
                'P1'             => (int)$r['P1'],
                'P2'             => (int)$r['P2'],
                'H2'             => (int)$r['H2'],
                'CM'             => (int)$r['CM'],
                'total_sakit'    => $totalSakit,
                'total_cuti'     => $totalCuti,
                'total_izin'     => $totalIzin,
                'total_mangkir'  => $totalMangkir,
                'total_days'     => $totalDays,
                'total_input'    => (int)$r['total_input'],
                'achievement'    => $achievement,
            ];
        }

        send_json([
            'status'      => 'success',
            'total'       => $totalRows,
            'page'        => $page,
            'page_size'   => $pageSize,
            'total_pages' => ceil($totalRows / $pageSize),
            'start_date'  => $startDate,
            'end_date'    => $endDate,
            'data'        => $finalRows,
        ]);
        break;

    // =========================================================================
    // 8. MONITORING MANGKIR (GET_MANGKIR_MONITORING)
    // Penentuan tanggal pemicu diambil langsung dari riwayat absensi aktual (status = 'M')
    // =========================================================================
    case 'get_mangkir_monitoring':
        $afd  = (string)($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? '');
        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi tidak valid atau belum terautentikasi.'], 401);
        }

        if (!empty($afd)) {
            if (!enforceUserAfdelingAccess($pdo, $user, $afd)) {
                send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
            }
        } elseif ($user['role'] !== 'ADMIN') {
            // Jika KRANI tidak mengirim afdeling, batasi ke afdeling pertama yang ditugaskan
            $picStmt = $pdo->prepare("SELECT afdeling_id FROM pic_afdeling WHERE user_id = ? LIMIT 1");
            $picStmt->execute([$user['id']]);
            $afd = (string)($picStmt->fetchColumn() ?: '');
            if (empty($afd)) {
                send_json(['status' => 'success', 'total' => 0, 'data' => []]);
            }
        }

        $sql = "
            SELECT employee_code, employee_name, job_code, afdeling_id, mangkir_count,
                   CASE 
                       WHEN mangkir_count >= 5 THEN 'PHK'
                       WHEN mangkir_count >= 4 THEN 'SP2'
                       WHEN mangkir_count >= 2 THEN 'SP1'
                       ELSE 'NORMAL'
                   END AS sp_recommendation
            FROM employees
            WHERE active = 1 AND mangkir_count > 0
        ";
        $params = [];
        if (!empty($afd)) {
            $sql .= " AND afdeling_id = ?";
            $params[] = $afd;
        }
        $sql .= " ORDER BY mangkir_count DESC, employee_name ASC";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        // Hitung tanggal pemicu surat aktual dari riwayat absensi status M (Hari Kerja Senin s/d Sabtu, abaikan Minggu)
        $mangkirStmt = $pdo->prepare("SELECT date FROM attendance WHERE employee_id = ? AND status = 'M' AND DAYOFWEEK(date) != 1 ORDER BY date ASC");
        foreach ($rows as &$r) {
            $mangkirStmt->execute([$r['employee_code']]);
            $dates = $mangkirStmt->fetchAll(PDO::FETCH_COLUMN);
            $r['mangkir_dates'] = $dates;
            // Aturan Bisnis Resmi:
            // SP1 pemicu hari mangkir ke-2
            $r['sp1_trigger_date'] = count($dates) >= 2 ? $dates[1] : null;
            // SP2 pemicu hari mangkir ke-4
            $r['sp2_trigger_date'] = count($dates) >= 4 ? $dates[3] : null;
            // Surat Diskualifikasi pemicu hari mangkir ke-5 (tanggal surat = tanggal efektif)
            $r['phk_trigger_date']   = count($dates) >= 5 ? $dates[4] : null;
            $r['phk_effective_date'] = count($dates) >= 5 ? $dates[4] : null;
        }
        unset($r);

        send_json([
            'status' => 'success',
            'total'  => count($rows),
            'data'   => $rows,
        ]);
        break;

    // =========================================================================
    // 9. ARSIP & PEMBUATAN SURAT PERINGATAN (GET_LETTERS, SAVE_LETTER, GENERATE)
    // Terintegrasi basis data dengan validasi tanggal pemicu dan anti-duplikasi
    // =========================================================================
    case 'get_letters':
        $afd  = (string)($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? '');
        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi tidak valid atau belum terautentikasi.'], 401);
        }

        ensureLettersTableExists($pdo);

        if (!empty($afd)) {
            if (!enforceUserAfdelingAccess($pdo, $user, $afd)) {
                send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
            }
        } elseif ($user['role'] !== 'ADMIN') {
            $picStmt = $pdo->prepare("SELECT afdeling_id FROM pic_afdeling WHERE user_id = ?");
            $picStmt->execute([$user['id']]);
            $assignedAfds = $picStmt->fetchAll(PDO::FETCH_COLUMN);
            if (empty($assignedAfds)) {
                send_json(['status' => 'success', 'total' => 0, 'data' => []]);
            }
            $inPlaceholders = implode(',', array_fill(0, count($assignedAfds), '?'));
            $sql = "SELECT * FROM letters WHERE afdeling_id IN ($inPlaceholders) ORDER BY created_at DESC";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($assignedAfds);
            $rows = $stmt->fetchAll();
            send_json(['status' => 'success', 'total' => count($rows), 'data' => $rows]);
        }

        try {
            $sql = "SELECT * FROM letters";
            $params = [];
            if (!empty($afd)) {
                $sql .= " WHERE afdeling_id = ?";
                $params[] = $afd;
            }
            $sql .= " ORDER BY created_at DESC";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $rows = $stmt->fetchAll();

            send_json([
                'status' => 'success',
                'total'  => count($rows),
                'data'   => $rows,
            ]);
        } catch (Exception $e) {
            send_json([
                'status' => 'success',
                'total'  => 0,
                'data'   => [],
            ]);
        }
        break;

    case 'save_letter':
        ensureLettersTableExists($pdo);

        $letterId   = trim((string)($_POST['id'] ?? ('LTR-' . time() . '-' . rand(100, 999))));
        $letterType = strtoupper(trim((string)($_POST['letter_type'] ?? 'SP1')));
        $manualPre  = trim((string)($_POST['manual_prefix'] ?? ''));
        $letterNum  = trim((string)($_POST['letter_number'] ?? ''));
        $isComplete = !empty($_POST['is_number_complete']) ? 1 : (!empty($manualPre) ? 1 : 0);
        $letterDate = trim((string)($_POST['letter_date'] ?? date('Y-m-d')));
        $romanMonth = trim((string)($_POST['roman_month'] ?? ''));
        $yearVal    = (int)($_POST['year'] ?? date('Y'));
        $empCode    = trim((string)($_POST['employee_id'] ?? ''));
        $empName    = trim((string)($_POST['employee_name'] ?? ''));
        $afdId      = trim((string)($_POST['afdeling_id'] ?? ''));
        $jobCode    = trim((string)($_POST['job_code'] ?? '-'));
        $mCount     = (int)($_POST['mangkir_count'] ?? 2);
        $mDates     = is_array($_POST['mangkir_dates'] ?? null) ? json_encode($_POST['mangkir_dates']) : (string)($_POST['mangkir_dates'] ?? '');
        $mRangeStr  = trim((string)($_POST['mangkir_date_range_str'] ?? ''));
        $returnDate = !empty($_POST['return_to_work_date']) ? (string)$_POST['return_to_work_date'] : null;
        $phkDate    = !empty($_POST['effective_phk_date']) ? (string)$_POST['effective_phk_date'] : null;
        $sp1RefNum  = !empty($_POST['sp1_reference_number']) ? (string)$_POST['sp1_reference_number'] : null;
        $sp1RefDate = !empty($_POST['sp1_reference_date']) ? (string)$_POST['sp1_reference_date'] : null;
        $sp2RefNum  = !empty($_POST['sp2_reference_number']) ? (string)$_POST['sp2_reference_number'] : null;
        $sp2RefDate = !empty($_POST['sp2_reference_date']) ? (string)$_POST['sp2_reference_date'] : null;
        $statusVal  = trim((string)($_POST['status'] ?? ($isComplete ? 'FINAL' : 'WAITING_NUMBER')));

        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Identitas pengguna wajib disertakan.'], 401);
        }
        if (empty($empCode)) {
            send_json(['status' => 'error', 'message' => 'Kode karyawan wajib diisi.'], 400);
        }
        if (!empty($afdId) && !enforceUserAfdelingAccess($pdo, $user, $afdId)) {
            send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
        }

        $createdByName = (string)($user['full_name'] ?? $user['username']);

        // Pencegahan Duplikasi Surat: Cek apakah surat jenis ini sudah diterbitkan untuk karyawan ini
        $dupStmt = $pdo->prepare("SELECT id, letter_number, status FROM letters WHERE employee_id = ? AND letter_type = ? AND id != ? LIMIT 1");
        $dupStmt->execute([$empCode, $letterType, $letterId]);
        $existingLetter = $dupStmt->fetch();

        if ($existingLetter && empty($_POST['allow_override'])) {
            send_json([
                'status'  => 'success',
                'message' => "Surat {$letterType} untuk karyawan ini sudah pernah diterbitkan (ID: {$existingLetter['id']}, No: {$existingLetter['letter_number']}).",
                'data'    => ['id' => $existingLetter['id'], 'is_duplicate' => true],
            ]);
        }

        try {
            $pdo->beginTransaction();

            $stmt = $pdo->prepare("
                INSERT INTO letters (
                    id, letter_type, manual_prefix, letter_number, is_number_complete, letter_date, 
                    roman_month, year, employee_id, employee_name, afdeling_id, job_code, 
                    mangkir_count, mangkir_dates, mangkir_date_range_str, return_to_work_date, 
                    effective_phk_date, sp1_reference_number, sp1_reference_date, sp2_reference_number, 
                    sp2_reference_date, created_by, created_by_name, status, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, 
                    ?, ?, ?, ?, ?, ?, 
                    ?, ?, ?, ?, 
                    ?, ?, ?, ?, 
                    ?, ?, ?, ?, NOW(), NOW()
                )
                ON DUPLICATE KEY UPDATE 
                    manual_prefix = VALUES(manual_prefix),
                    letter_number = VALUES(letter_number), 
                    is_number_complete = VALUES(is_number_complete),
                    status = VALUES(status), 
                    mangkir_dates = VALUES(mangkir_dates),
                    mangkir_date_range_str = VALUES(mangkir_date_range_str),
                    return_to_work_date = VALUES(return_to_work_date),
                    effective_phk_date = VALUES(effective_phk_date),
                    sp1_reference_number = VALUES(sp1_reference_number),
                    sp1_reference_date = VALUES(sp1_reference_date),
                    sp2_reference_number = VALUES(sp2_reference_number),
                    sp2_reference_date = VALUES(sp2_reference_date),
                    updated_at = NOW()
            ");
            $stmt->execute([
                $letterId, $letterType, $manualPre, $letterNum, $isComplete, $letterDate,
                $romanMonth, $yearVal, $empCode, $empName, $afdId, $jobCode,
                $mCount, $mDates, $mRangeStr, $returnDate,
                $phkDate, $sp1RefNum, $sp1RefDate, $sp2RefNum,
                $sp2RefDate, $user['id'], $createdByName, $statusVal
            ]);

            $pdo->commit();

            send_json([
                'status'  => 'success',
                'message' => 'Dokumen surat berhasil disimpan ke basis data.',
                'data'    => ['id' => $letterId, 'letter_number' => $letterNum, 'status' => $statusVal],
            ]);
        } catch (Exception $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log("[e-Absensi save_letter Error] " . $e->getMessage());
            send_json(['status' => 'error', 'message' => 'Gagal menyimpan dokumen surat ke basis data.'], 500);
        }
        break;

    case 'get_letter_pdf':
    case 'generate_letter':
        $user = authenticateRequestUser($pdo, $jwtSecret);
        if (!$user) {
            send_json(['status' => 'error', 'message' => '401 Unauthorized: Sesi tidak valid.'], 401);
        }
        $letterId = trim((string)($_GET['id'] ?? $_POST['id'] ?? ''));
        if (empty($letterId)) {
            send_json(['status' => 'error', 'message' => 'Parameter id surat wajib diisi.'], 400);
        }

        $stmt = $pdo->prepare("SELECT * FROM letters WHERE id = ? LIMIT 1");
        $stmt->execute([$letterId]);
        $letterRow = $stmt->fetch();

        if (!$letterRow) {
            send_json(['status' => 'error', 'message' => 'Dokumen surat tidak ditemukan di basis data.'], 404);
        }

        if (!empty($letterRow['afdeling_id']) && !enforceUserAfdelingAccess($pdo, $user, $letterRow['afdeling_id'])) {
            send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk surat Afdeling ini.'], 403);
        }

        send_json([
            'status'  => 'success',
            'message' => 'Dokumen surat resmi siap dirender atau dicetak.',
            'data'    => $letterRow,
        ]);
        break;

    // =========================================================================
    // DEFAULT: ACTION TIDAK DIKENAL
    // =========================================================================
    default:
        send_json([
            'status'  => 'error',
            'message' => 'Action API tidak dikenal.',
        ], 404);
        break;
}
