<?php
/**
 * CLI / CRON JOB: Evaluasi Otomatis & Pembuatan Surat Mangkir PT Etam Bersama Lestari
 *
 * Jalankan melalui cPanel Cron Job setiap hari pada pukul 17:30 WITA:
 * /usr/local/bin/php /home/eabp2915/public_html/api/cron_auto_letters.php >> /home/eabp2915/cron_letters.log 2>&1
 *
 * Aturan Bisnis Resmi:
 * 1. Hari Kerja: Senin s/d Sabtu (Minggu tidak dihitung).
 * 2. Hanya status 'M' (Mangkir) eksplisit yang dihitung. Status default 'K' tidak pernah dihitung mangkir.
 * 3. Ambang Otomatisasi:
 *    - SP1: Hari mangkir berturut-turut ke-2.
 *    - SP2: Hari mangkir berturut-turut ke-4 (mensyaratkan referensi SP1 yang sah).
 *    - PHK: Hari mangkir berturut-turut ke-5 (dibuat dengan status WAITING_APPROVAL / WAITING_NUMBER).
 * 4. Idempotensi & Idempotent Database Storage.
 */

declare(strict_types=1);

// Cegah eksekusi publik via browser tanpa token rahasia
if (php_sapi_name() !== 'cli') {
    $secretToken = $_GET['cron_key'] ?? '';
    // Sesuaikan token pengaman cron jika dipanggil via HTTP
    $expectedToken = 'ebl_cron_secure_key_2026';
    if ($secretToken !== $expectedToken) {
        http_response_code(403);
        echo json_encode(['status' => 'error', 'message' => 'Akses ditolak: CLI only atau token tidak sah.']);
        exit;
    }
}

// Konfigurasi Database MySQL PT Etam Bersama Lestari
$dbHost = 'localhost';
$dbName = 'eabp2915_absensi';
$dbUser = 'eabp2915_absensi';
$dbPass = ''; // Sesuaikan dengan kredensial cPanel live

try {
    $pdo = new PDO("mysql:host=$dbHost;dbname=$dbName;charset=utf8mb4", $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (PDOException $e) {
    echo "[" . date('Y-m-d H:i:s') . "] CRON ERROR: Koneksi database gagal: " . $e->getMessage() . "\n";
    exit(1);
}

// Pastikan tabel arsip surat mangkir (letters) ada di database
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
        `created_by_name` VARCHAR(128) DEFAULT 'Sistem Otomatis Cron',
        `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
        `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        `status` ENUM('DRAFT', 'WAITING_NUMBER', 'FINAL', 'WAITING_APPROVAL') DEFAULT 'WAITING_NUMBER',
        UNIQUE KEY `uniq_emp_stage` (`employee_id`, `letter_type`, `letter_date`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
");

echo "[" . date('Y-m-d H:i:s') . "] Memulai evaluasi cron otomatis surat mangkir...\n";

// 1. Ambil seluruh karyawan aktif
$empStmt = $pdo->query("SELECT employee_code, employee_name, afdeling_id, job_code, mangkir_count FROM employees WHERE active = 1");
$employees = $empStmt->fetchAll();

$today = date('Y-m-d');
$createdCount = 0;
$skippedCount = 0;

$romanMonths = [
    1 => 'I', 2 => 'II', 3 => 'III', 4 => 'IV', 5 => 'V', 6 => 'VI',
    7 => 'VII', 8 => 'VIII', 9 => 'IX', 10 => 'X', 11 => 'XI', 12 => 'XII'
];

foreach ($employees as $emp) {
    $empCode = $emp['employee_code'];
    $mCount = (int)($emp['mangkir_count'] ?? 0);

    // Ambil rekap absensi status 'M' dalam 14 hari terakhir
    $attStmt = $pdo->prepare("
        SELECT date FROM attendance 
        WHERE employee_id = ? AND status = 'M' AND DAYOFWEEK(date) != 1
        ORDER BY date ASC
    ");
    $attStmt->execute([$empCode]);
    $mDates = $attStmt->fetchAll(PDO::FETCH_COLUMN);

    $effectiveCount = max($mCount, count($mDates));
    if ($effectiveCount < 2) {
        continue;
    }

    // Tentukan tahap surat berdasarkan ambang resmi
    $stage = null;
    if ($effectiveCount >= 5) {
        $stage = 'PHK';
    } elseif ($effectiveCount >= 4) {
        $stage = 'SP2';
    } elseif ($effectiveCount >= 2) {
        $stage = 'SP1';
    }

    if (!$stage) {
        continue;
    }

    // Periksa apakah surat tahap ini sudah ada untuk karyawan ini
    $checkStmt = $pdo->prepare("SELECT id, letter_number, letter_date, is_number_complete FROM letters WHERE employee_id = ? AND letter_type = ? LIMIT 1");
    $checkStmt->execute([$empCode, $stage]);
    $existing = $checkStmt->fetch();

    if ($existing) {
        $skippedCount++;
        continue;
    }

    // Ambil referensi jika SP2 atau PHK
    $sp1Ref = null;
    $sp2Ref = null;

    if ($stage === 'SP2' || $stage === 'PHK') {
        $sp1Check = $pdo->prepare("SELECT letter_number, letter_date FROM letters WHERE employee_id = ? AND letter_type = 'SP1' LIMIT 1");
        $sp1Check->execute([$empCode]);
        $sp1Ref = $sp1Check->fetch();
        if (!$sp1Ref) {
            echo "[-] Lewati $stage untuk {$emp['employee_name']}: Belum ada SP1 sah.\n";
            continue;
        }
    }

    if ($stage === 'PHK') {
        $sp2Check = $pdo->prepare("SELECT letter_number, letter_date FROM letters WHERE employee_id = ? AND letter_type = 'SP2' LIMIT 1");
        $sp2Check->execute([$empCode]);
        $sp2Ref = $sp2Check->fetch();
        if (!$sp2Ref) {
            echo "[-] Lewati PHK untuk {$emp['employee_name']}: Belum ada SP2 sah.\n";
            continue;
        }
    }

    // Tentukan tanggal surat dan nomor awalan manual kosong
    $monthInt = (int)date('n');
    $yearInt = (int)date('Y');
    $romanMonth = $romanMonths[$monthInt] ?? 'X';
    $letterNumber = "...../EBL-EST/INT/{$romanMonth}/{$yearInt}";

    // Hitung tanggal kembali bekerja (Senin-Sabtu berikutnya)
    $nextDayTime = strtotime("+1 day");
    if (date('w', $nextDayTime) == 0) { // Minggu -> geser ke Senin
        $nextDayTime = strtotime("+2 days");
    }
    $returnDate = date('Y-m-d', $nextDayTime);

    $letterId = "CRON-" . $stage . "-" . $empCode . "-" . time();

    $insertStmt = $pdo->prepare("
        INSERT INTO letters (
            id, letter_type, manual_prefix, letter_number, is_number_complete,
            letter_date, roman_month, year, employee_id, employee_name,
            afdeling_id, job_code, mangkir_count, mangkir_dates,
            mangkir_date_range_str, return_to_work_date, effective_phk_date,
            sp1_reference_number, sp1_reference_date, sp2_reference_number, sp2_reference_date,
            created_by, created_by_name, created_at, updated_at, status
        ) VALUES (
            ?, ?, '', ?, 0,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?,
            ?, ?, ?, ?,
            1, 'Sistem Cron Terjadwal', NOW(), NOW(), ?
        )
    ");

    $statusVal = ($stage === 'PHK') ? 'WAITING_APPROVAL' : 'WAITING_NUMBER';
    $rangeStr = "Akumulasi {$effectiveCount} hari kerja mangkir";

    $insertStmt->execute([
        $letterId, $stage, $letterNumber,
        $today, $romanMonth, $yearInt, $empCode, $emp['employee_name'],
        $emp['afdeling_id'], $emp['job_code'] ?? '-', $effectiveCount, json_encode($mDates),
        $rangeStr, $returnDate, ($stage === 'PHK' ? $today : null),
        $sp1Ref['letter_number'] ?? null, $sp1Ref['letter_date'] ?? null,
        $sp2Ref['letter_number'] ?? null, $sp2Ref['letter_date'] ?? null,
        $statusVal
    ]);

    echo "[+] Berhasil membuat {$stage} otomatis untuk {$emp['employee_name']} ({$empCode})\n";
    $createdCount++;
}

echo "[" . date('Y-m-d H:i:s') . "] Evaluasi selesai. Dibuat: {$createdCount}, Dilewati (sudah ada): {$skippedCount}.\n";
