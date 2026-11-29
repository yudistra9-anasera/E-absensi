# PANDUAN BACKEND PHP TAMBAHAN (ACTION REKAPITULASI)

File ini berisi snippet endpoint tambahan untuk `api.php` di cPanel hosting (`eabsensiebl.com`), dirancang dengan standar PDO prepared statement, role-aware authorization, dan index-friendly SQL aggregation.

```php
    // =========================================================================
    // 9. REKAP ABSENSI PERIODE & PER KARYAWAN (ROLE-AWARE & SERVER-SIDE PAGINATION)
    // =========================================================================
    case 'rekap':
        $user_id = (int)($_GET['user_id'] ?? $_POST['user_id'] ?? 0);
        $afdeling_id = trim($_GET['afdeling_id'] ?? $_POST['afdeling_id'] ?? '');
        $start_date = trim($_GET['start_date'] ?? $_POST['start_date'] ?? date('Y-m-d'));
        $end_date = trim($_GET['end_date'] ?? $_POST['end_date'] ?? date('Y-m-d'));
        $search = trim($_GET['search'] ?? $_POST['search'] ?? '');
        $job_code = trim($_GET['job_code'] ?? $_POST['job_code'] ?? '');
        $page = max(1, (int)($_GET['page'] ?? $_POST['page'] ?? 1));
        $page_size = min(100, max(10, (int)($_GET['page_size'] ?? $_POST['page_size'] ?? 25)));
        $offset = ($page - 1) * $page_size;

        $where_afds = [];

        // 1. Role-aware Authorization Check
        if ($user_id > 0) {
            $userRoleStmt = $pdo->prepare("SELECT role FROM users WHERE id = ? LIMIT 1");
            $userRoleStmt->execute([$user_id]);
            $uRole = $userRoleStmt->fetchColumn();

            if ($uRole !== 'ADMIN') {
                $picAfdStmt = $pdo->prepare("SELECT afdeling_id FROM pic_afdeling WHERE user_id = ?");
                $picAfdStmt->execute([$user_id]);
                $myAfds = $picAfdStmt->fetchAll(PDO::FETCH_COLUMN);

                if ($afdeling_id !== '') {
                    if (!in_array($afdeling_id, $myAfds, true)) {
                        send_json(['status' => 'error', 'message' => '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.'], 403);
                    }
                    $where_afds[] = $pdo->quote($afdeling_id);
                } else {
                    foreach ($myAfds as $a) {
                        $where_afds[] = $pdo->quote($a);
                    }
                }
            } else {
                if ($afdeling_id !== '') {
                    $where_afds[] = $pdo->quote($afdeling_id);
                }
            }
        } else if ($afdeling_id !== '') {
            $where_afds[] = $pdo->quote($afdeling_id);
        }

        // 2. Base Employee Filter
        $sqlWhere = " WHERE e.active = 1";
        if (!empty($where_afds)) {
            $sqlWhere .= " AND e.afdeling_id IN (" . implode(',', $where_afds) . ")";
        }
        if ($job_code !== '') {
            $sqlWhere .= " AND e.job_code = " . $pdo->quote($job_code);
        }
        if ($search !== '') {
            $q = "%" . $search . "%";
            $sqlWhere .= " AND (e.employee_name LIKE " . $pdo->quote($q) . " OR e.employee_code LIKE " . $pdo->quote($q) . ")";
        }

        // 3. Count Total Employees Matching Filter
        $countStmt = $pdo->query("SELECT COUNT(*) FROM employees e" . $sqlWhere);
        $total_rows = (int)$countStmt->fetchColumn();

        // 4. Calculate day difference
        $dStart = new DateTime($start_date);
        $dEnd = new DateTime($end_date);
        $interval = $dStart->diff($dEnd);
        $total_days = max(1, $interval->days + 1);

        // 5. Query Paginated Employees + Aggregated Attendance
        $sqlData = "
            SELECT 
                e.employee_code,
                e.employee_name,
                e.job_code,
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
                AND att.date BETWEEN " . $pdo->quote($start_date) . " AND " . $pdo->quote($end_date) . "
            $sqlWhere
            GROUP BY e.employee_code
            ORDER BY e.employee_name ASC
            LIMIT $page_size OFFSET $offset
        ";

        $stmtData = $pdo->query($sqlData);
        $rawRows = $stmtData->fetchAll();

        // 6. Apply Android Rule K Logic
        $finalRows = [];
        foreach ($rawRows as $r) {
            $nonK = (int)$r['S1'] + (int)$r['S2'] + (int)$r['C'] + (int)$r['M'] + (int)$r['P1'] + (int)$r['P2'] + (int)$r['H2'] + (int)$r['CM'];
            $explicitK = (int)$r['explicit_K'];
            $unrecorded = max(0, $total_days - ($nonK + $explicitK));
            $totalK = $explicitK + $unrecorded;

            $totalSakit = (int)$r['S1'] + (int)$r['S2'];
            $totalCuti = (int)$r['C'] + (int)$r['CM'];
            $totalIzin = (int)$r['P1'] + (int)$r['P2'] + (int)$r['H2'];
            $totalMangkir = (int)$r['M'];
            $achievement = round(($totalK / $total_days) * 100, 1);

            $finalRows[] = [
                'employee_code' => $r['employee_code'],
                'employee_name' => $r['employee_name'],
                'job_code' => $r['job_code'],
                'afdeling_id' => $r['afdeling_id'],
                'status' => $r['status'],
                'K' => $totalK,
                'S1' => (int)$r['S1'],
                'S2' => (int)$r['S2'],
                'C' => (int)$r['C'],
                'M' => (int)$r['M'],
                'P1' => (int)$r['P1'],
                'P2' => (int)$r['P2'],
                'H2' => (int)$r['H2'],
                'CM' => (int)$r['CM'],
                'total_sakit' => $totalSakit,
                'total_cuti' => $totalCuti,
                'total_izin' => $totalIzin,
                'total_mangkir' => $totalMangkir,
                'total_days' => $total_days,
                'total_input' => (int)$r['total_input'],
                'achievement' => $achievement
            ];
        }

        send_json([
            'status' => 'success',
            'total' => $total_rows,
            'page' => $page,
            'page_size' => $page_size,
            'total_pages' => ceil($total_rows / $page_size),
            'start_date' => $start_date,
            'end_date' => $end_date,
            'data' => $finalRows
        ]);
        break;
```
