import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  RefreshCw,
  RotateCcw,
  Download,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  X,
  Building2,
  Calendar,
  Briefcase,
  Info,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import {
  RekapEmployeeRow,
  RekapSummaryStats,
  AttendanceRecord,
  Employee,
} from '../api/types';

interface RekapAbsensiViewProps {
  selectedDate: string;
}

export const RekapAbsensiView: React.FC<RekapAbsensiViewProps> = ({ selectedDate }) => {
  const { user, isAdmin, permittedAfdelings, selectedAfdeling, setSelectedAfdeling, canAccessAfdeling } =
    useAuth();

  const [activeSubTab, setActiveSubTab] = useState<'bulanan' | 'per_karyawan' | 'harian'>('bulanan');
  const [startDate, setStartDate] = useState<string>(selectedDate);
  const [endDate, setEndDate] = useState<string>(selectedDate);
  const [selectedMonth, setSelectedMonth] = useState<string>(selectedDate.slice(0, 7));
  const [selectedJob, setSelectedJob] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [rekapRows, setRekapRows] = useState<RekapEmployeeRow[]>([]);
  const [summaryStats, setSummaryStats] = useState<RekapSummaryStats | null>(null);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(0);

  // Daily records data (for 'harian' sub-tab)
  const [dailyRecords, setDailyRecords] = useState<AttendanceRecord[]>([]);
  const [loadingDaily, setLoadingDaily] = useState<boolean>(false);

  // Selected Employee Modal Detail
  const [selectedEmployeeCode, setSelectedEmployeeCode] = useState<string | null>(null);
  const [employeeDetail, setEmployeeDetail] = useState<{
    employee?: Employee;
    attendanceHistory?: AttendanceRecord[];
    stats?: { K: number; sakit: number; cuti: number; izin: number; mangkir: number };
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);

  // Calculate days in selected month for Excel matrix
  const { yearStr, monthStr, daysInMonthList } = useMemo(() => {
    const [y, m] = selectedMonth.split('-');
    const year = parseInt(y, 10);
    const month = parseInt(m, 10);
    const count = new Date(year, month, 0).getDate();
    const indonesianDayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const list: { dayNum: string; fullDate: string; dayName: string; isSunday: boolean }[] = [];
    for (let d = 1; d <= count; d++) {
      const dayNum = String(d).padStart(2, '0');
      const fullDate = `${y}-${m}-${dayNum}`;
      const dt = new Date(year, month - 1, d);
      const dayIdx = dt.getDay();
      list.push({
        dayNum,
        fullDate,
        dayName: indonesianDayNames[dayIdx],
        isSunday: dayIdx === 0,
      });
    }
    return { yearStr: y, monthStr: m, daysInMonthList: list };
  }, [selectedMonth]);

  useEffect(() => {
    setStartDate(selectedDate);
    setEndDate(selectedDate);
    setSelectedMonth(selectedDate.slice(0, 7));
  }, [selectedDate]);

  useEffect(() => {
    setPage(1);
  }, [startDate, endDate, selectedAfdeling, selectedJob, searchQuery, selectedMonth, activeSubTab]);

  // Fetch Rekap Data
  const fetchRekapData = async () => {
    try {
      setLoading(true);
      setError('');

      if (selectedAfdeling && !canAccessAfdeling(selectedAfdeling)) {
        setError('403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.');
        setRekapRows([]);
        setSummaryStats(null);
        setTotalCount(0);
        setLoading(false);
        return;
      }

      let effectiveStart = startDate;
      let effectiveEnd = endDate;
      if (activeSubTab === 'bulanan') {
        const [year, month] = selectedMonth.split('-');
        effectiveStart = `${year}-${month}-01`;
        const lastDay = new Date(Number(year), Number(month), 0).getDate();
        effectiveEnd = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
      }

      const res = await apiClient.getRekapPerKaryawan({
        startDate: effectiveStart,
        endDate: effectiveEnd,
        afdelingId: selectedAfdeling || undefined,
        jobCode: selectedJob || undefined,
        search: searchQuery,
        page,
        pageSize,
        user,
      });

      if (res.status === 'success') {
        setRekapRows(res.data);
        setTotalCount(res.total);
        setTotalPages(res.totalPages);
        setSummaryStats(res.summary);
      } else {
        setError(res.message || 'Gagal memuat rekap absensi');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Kesalahan jaringan');
    } finally {
      setLoading(false);
    }
  };

  // Fetch Daily Log
  const fetchDailyLog = async () => {
    try {
      setLoadingDaily(true);
      const res = await apiClient.getRekapHarian(selectedDate, selectedAfdeling || undefined, user);
      if (res.status === 'success' && res.data) {
        setDailyRecords(res.data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingDaily(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'harian') {
      fetchDailyLog();
    } else {
      fetchRekapData();
    }
  }, [
    activeSubTab,
    startDate,
    endDate,
    selectedMonth,
    selectedAfdeling,
    selectedJob,
    searchQuery,
    page,
    user?.id,
  ]);

  // Open Employee Detail
  const handleOpenDetail = async (code: string) => {
    setSelectedEmployeeCode(code);
    setLoadingDetail(true);
    try {
      const res = await apiClient.getEmployeeDetail(code);
      if (res.status === 'success') {
        setEmployeeDetail(res);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleResetFilters = () => {
    setStartDate(selectedDate);
    setEndDate(selectedDate);
    setSelectedMonth(selectedDate.slice(0, 7));
    setSearchQuery('');
    setSelectedJob('');
    if (isAdmin) setSelectedAfdeling('');
  };

  // Export to Native Excel (.xlsx) exactly matching user's template
  const handleExportXLSX = () => {
    if (rekapRows.length === 0) return;

    if (activeSubTab === 'bulanan') {
      const dayCols = daysInMonthList.map((d) => d.dayNum);

      // Exact columns matching user screenshot:
      // Company Name | Company Code | Mandor Code | Employee Code | Employee Name | Month | Job Code | Job Code | Job Type | Est | AFD | 01..31 | K | M | C | S1 | P1 | S2 | P2 | H2
      const headerRow1 = [
        'Company Name',
        'Company Code',
        'Mandor Code',
        'Employee Code',
        'Employee Name',
        'Month',
        'Job Code',
        'Job Code',
        'Job Type',
        'Est',
        'AFD',
        ...dayCols,
        'K',
        'M',
        'C',
        'S1',
        'P1',
        'S2',
        'P2',
        'H2',
      ];

      const dataRows = rekapRows.map((r) => {
        const dailyVals = daysInMonthList.map((day) => {
          if (day.isSunday) {
            return 'KT'; // Sesuai format Excel EBL: Hari Minggu kalender diberi status 'KT'
          }
          return r.daily_statuses?.[day.fullDate] || 'K';
        });

        return [
          'PT ETAM BERSAMA LESTARI',
          '51',
          r.mandor_code || r.gang_code || '',
          r.employee_code,
          r.employee_name,
          `${monthStr}.${yearStr}`, // Format MM.YYYY persis seperti 10.2026 di screenshot
          r.job_type || r.job_code || 'PEKERJA',
          r.job_code || 'OT',
          r.status || 'KT',
          '21', // Est code persis seperti di screenshot
          r.afdeling_id,
          ...dailyVals,
          r.K,
          r.M,
          r.C,
          r.S1,
          r.P1,
          r.S2,
          r.P2,
          r.H2,
        ];
      });

      const ws = XLSX.utils.aoa_to_sheet([
        headerRow1,
        ...dataRows,
      ]);

      // Set clean column widths matching user Excel layout
      ws['!cols'] = [
        { wch: 18 }, // Company Name
        { wch: 14 }, // Company Code (51)
        { wch: 12 }, // Mandor Code
        { wch: 22 }, // Employee Code
        { wch: 24 }, // Employee Name
        { wch: 10 }, // Month (10.2026)
        { wch: 22 }, // Job Code (Desc)
        { wch: 10 }, // Job Code (Code)
        { wch: 10 }, // Job Type
        { wch: 6 },  // Est (21)
        { wch: 6 },  // AFD
        ...dayCols.map(() => ({ wch: 4.5 })), // 01 .. 31
        { wch: 6 }, // K
        { wch: 6 }, // M
        { wch: 6 }, // C
        { wch: 6 }, // S1
        { wch: 6 }, // P1
        { wch: 6 }, // S2
        { wch: 6 }, // P2
        { wch: 6 }, // H2
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `Rekap_${selectedMonth}`);
      XLSX.writeFile(wb, `rekap_absensi_bulanan_${selectedMonth}_${selectedAfdeling || 'ALL'}.xlsx`);
    } else {
      const header = [
        'No',
        'Company Code',
        'Mandor Code',
        'NIK',
        'Nama Karyawan',
        'Jabatan',
        'Afdeling',
        'Hadir (K)',
        'Sakit (S1+S2)',
        'Cuti (C+CM)',
        'Izin (P1+P2+H2)',
        'Mangkir (M)',
        'Total Hari',
        'Kehadiran (%)',
      ];

      const dataRows = rekapRows.map((r, idx) => [
        idx + 1,
        '51',
        r.mandor_code || r.gang_code || '-',
        r.employee_code,
        r.employee_name,
        r.job_type || r.job_code || '-',
        r.afdeling_id,
        r.K,
        r.total_sakit,
        r.total_cuti,
        r.total_izin,
        r.total_mangkir,
        r.total_days,
        `${r.achievement}%`,
      ]);

      const ws = XLSX.utils.aoa_to_sheet([
        [`REKAPITULASI ABSENSI PERIODE PT ETAM BERSAMA LESTARI`],
        [`Periode: ${startDate} s/d ${endDate} | Afdeling: ${selectedAfdeling || 'Semua (29 AFD)'}`],
        [],
        header,
        ...dataRows,
      ]);

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Karyawan');
      XLSX.writeFile(wb, `rekap_absensi_${startDate}_sd_${endDate}.xlsx`);
    }
  };

  // Export to CSV matching exact template columns
  const handleExportCSV = () => {
    if (rekapRows.length === 0) return;

    if (activeSubTab === 'bulanan') {
      const dayCols = daysInMonthList.map((d) => d.dayNum);
      const headers = [
        'Company Name',
        'Company Code',
        'Mandor Code',
        'Employee Code',
        'Employee Name',
        'Month',
        'Job Code',
        'Job Code',
        'Job Type',
        'Est',
        'AFD',
        ...dayCols,
        'K',
        'M',
        'C',
        'S1',
        'P1',
        'S2',
        'P2',
        'H2',
      ];

      const rows = rekapRows.map((r) => {
        const dailyVals = daysInMonthList.map((day) => {
          if (day.isSunday) {
            return '"KT"';
          }
          return `"${r.daily_statuses?.[day.fullDate] || 'K'}"`;
        });
        return [
          '"PT ETAM BERSAMA LESTARI"',
          '"51"',
          `"${r.mandor_code || r.gang_code || ''}"`,
          `"${r.employee_code}"`,
          `"${r.employee_name.replace(/"/g, '""')}"`,
          `"${monthStr}.${yearStr}"`,
          `"${r.job_type || r.job_code || ''}"`,
          `"${r.job_code || ''}"`,
          `"${r.status || 'KT'}"`,
          '"21"',
          `"${r.afdeling_id}"`,
          ...dailyVals,
          r.K,
          r.M,
          r.C,
          r.S1,
          r.P1,
          r.S2,
          r.P2,
          r.H2,
        ];
      });

      const csvContent =
        'data:text/csv;charset=utf-8,\uFEFF' +
        [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `rekap_absensi_bulanan_${selectedMonth}_${selectedAfdeling || 'ALL'}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const headers = [
        'No',
        'Company Code',
        'Mandor Code',
        'NIK',
        'Nama Karyawan',
        'Jabatan',
        'Afdeling',
        'Hadir (K)',
        'Sakit',
        'Cuti',
        'Izin',
        'Mangkir',
        'Total Hari',
        'Achievement (%)',
      ];

      const rows = rekapRows.map((r, idx) => [
        idx + 1,
        '"51"',
        `"${r.mandor_code || r.gang_code || '-'}"`,
        `"${r.employee_code}"`,
        `"${r.employee_name.replace(/"/g, '""')}"`,
        `"${r.job_type || r.job_code || ''}"`,
        `"${r.afdeling_id}"`,
        r.K,
        r.total_sakit,
        r.total_cuti,
        r.total_izin,
        r.total_mangkir,
        r.total_days,
        r.achievement,
      ]);

      const csvContent =
        'data:text/csv;charset=utf-8,\uFEFF' +
        [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `rekap_absensi_${startDate}_sd_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Header Page */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Rekap Absensi Bulanan</h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
              <FileSpreadsheet className="w-3 h-3" />
              Format Excel
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Laporan kehadiran berorientasi tanggal (01 s/d akhir bulan) & matriks rekapitulasi karyawan
          </p>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex items-center gap-1 bg-slate-200/60 p-0.5 rounded text-xs">
          <button
            type="button"
            onClick={() => setActiveSubTab('bulanan')}
            className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
              activeSubTab === 'bulanan'
                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Bulanan (Matriks)
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('per_karyawan')}
            className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
              activeSubTab === 'per_karyawan'
                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rekap Periode
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('harian')}
            className={`px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
              activeSubTab === 'harian'
                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Log Input Android
          </button>
        </div>
      </div>

      {/* Error notification */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded text-red-800 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchRekapData}
            className="text-xs font-semibold text-red-700 underline cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* 2. Compact Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          {activeSubTab === 'bulanan' ? (
            <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded border border-slate-200">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-600 font-medium">Bulan & Tahun:</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="border border-slate-200 rounded px-2 py-0.5 bg-white text-slate-800 text-xs font-semibold focus:outline-hidden"
              />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">Tgl Awal:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs focus:outline-hidden"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-medium">Tgl Akhir:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs focus:outline-hidden"
                />
              </div>
            </>
          )}

          {/* Afdeling */}
          <div className="flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Afdeling:</span>
            <select
              value={selectedAfdeling}
              onChange={(e) => setSelectedAfdeling(e.target.value)}
              className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs focus:outline-hidden"
            >
              {isAdmin && <option value="">Semua (29 AFD)</option>}
              {permittedAfdelings.map((afd) => (
                <option key={afd.id} value={afd.id}>
                  {afd.name} ({afd.code})
                </option>
              ))}
            </select>
          </div>

          {/* Jabatan */}
          <div className="flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Jabatan:</span>
            <select
              value={selectedJob}
              onChange={(e) => setSelectedJob(e.target.value)}
              className="border border-slate-200 rounded px-2 py-1 bg-white text-slate-800 text-xs focus:outline-hidden"
            >
              <option value="">Semua Jabatan</option>
              <option value="PANEN">PANEN</option>
              <option value="RAWAT">RAWAT</option>
              <option value="MANDOR">MANDOR</option>
              <option value="PEMANEN">PEMANEN</option>
              <option value="KERANI">KERANI</option>
              <option value="SUPIR">SUPIR</option>
              <option value="SATPAM">SATPAM</option>
            </select>
          </div>

          {/* Search box */}
          <div className="relative min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari NIK / Nama..."
              className="w-full border border-slate-200 rounded pl-7 pr-2 py-1 bg-white text-slate-800 text-xs focus:outline-hidden"
            />
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleResetFilters}
            className="p-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded transition-colors cursor-pointer"
            title="Reset Filter"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fetchRekapData}
            disabled={loading}
            className="p-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded transition-colors cursor-pointer"
            title="Segarkan Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          
          {/* Export Excel XLSX */}
          <button
            type="button"
            onClick={handleExportXLSX}
            disabled={loading || rekapRows.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100 rounded font-medium transition-colors cursor-pointer text-xs shadow-2xs disabled:opacity-50"
            title="Unduh berkas Excel .xlsx resmi"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>

          {/* Export CSV */}
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={loading || rekapRows.length === 0}
            className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded font-medium transition-colors cursor-pointer text-xs disabled:opacity-50"
            title="Unduh berkas CSV"
          >
            <Download className="w-3 h-3 text-slate-500" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      {summaryStats && activeSubTab !== 'harian' && (
        <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-2xs flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-6">
            <div>
              <span className="text-slate-400 block text-[10px]">Total Karyawan</span>
              <span className="font-bold text-slate-900 font-mono text-sm">{summaryStats.totalEmployees}</span>
            </div>
            <div className="h-6 w-px bg-slate-200"></div>
            <div>
              <span className="text-slate-400 block text-[10px]">Hadir (K)</span>
              <span className="font-bold text-emerald-700 font-mono text-sm">{summaryStats.totalK}</span>
            </div>
            <div className="h-6 w-px bg-slate-200"></div>
            <div>
              <span className="text-slate-400 block text-[10px]">Sakit</span>
              <span className="font-bold text-slate-800 font-mono text-sm">{summaryStats.totalSakit}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">Cuti</span>
              <span className="font-bold text-slate-800 font-mono text-sm">{summaryStats.totalCuti}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">Izin</span>
              <span className="font-bold text-slate-800 font-mono text-sm">{summaryStats.totalIzin}</span>
            </div>
            <div className="h-6 w-px bg-slate-200"></div>
            <div>
              <span className="text-slate-400 block text-[10px]">Mangkir (M)</span>
              <span className="font-bold text-rose-700 font-mono text-sm">{summaryStats.totalMangkir}</span>
            </div>
          </div>

          <div className="text-right">
            <span className="text-slate-400 block text-[10px]">Rata-rata Kehadiran</span>
            <span className="font-bold text-slate-900 font-mono text-sm">{summaryStats.achievementPercentage}%</span>
          </div>
        </div>
      )}

      {/* 3. Main Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        {activeSubTab === 'bulanan' ? (
          /* =========================================================================
             SUB-TAB BULANAN: FORMAT EXCEL SPREADSHEET MATRIX (01 s/d Akhir Bulan)
             ========================================================================= */
          <div>
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between text-[11px] text-slate-600 gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-800">Format Rekap Bulanan (Matriks Excel):</span>
                <span>
                  Periode <strong>{selectedMonth}</strong> ({daysInMonthList.length} Hari Kalender) · Afdeling: {selectedAfdeling || 'Semua (29 AFD)'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 font-medium text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  K: Hadir
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-rose-800 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                  M: Mangkir
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  S1/S2: Sakit
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-sky-800 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">
                  C/CM: Cuti
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-indigo-800 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                  P1/P2/H2: Izin
                </span>
                <span className="inline-flex items-center gap-1 text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                  L: Libur (Minggu)
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200 sticky top-0 z-20">
                  <tr>
                    <th className="py-2 px-2 text-center border-r border-slate-200 w-10">No</th>
                    <th className="py-2 px-2 border-r border-slate-200 whitespace-nowrap">Company</th>
                    <th className="py-2 px-2 border-r border-slate-200 whitespace-nowrap">Mandor</th>
                    <th className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap sticky left-0 bg-slate-100 z-30">NIK</th>
                    <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap sticky left-24 bg-slate-100 z-30 min-w-[150px]">Nama Karyawan</th>
                    <th className="py-2 px-2 border-r border-slate-200 whitespace-nowrap text-center">Bulan</th>
                    <th className="py-2 px-2 border-r border-slate-200 whitespace-nowrap">Job</th>
                    <th className="py-2 px-2 border-r border-slate-200 whitespace-nowrap">Jabatan</th>
                    <th className="py-2 px-2 border-r border-slate-200 text-center">AFD</th>

                    {/* Matrix columns 01 .. lastDay */}
                    {daysInMonthList.map((day) => (
                      <th
                        key={day.dayNum}
                        className={`py-1 px-1 text-center border-r border-slate-200 min-w-[28px] max-w-[32px] ${
                          day.isSunday ? 'bg-amber-100/60 text-amber-900 font-bold' : ''
                        }`}
                      >
                        <div className="font-mono text-[11px] leading-tight">{day.dayNum}</div>
                        <div className="text-[9px] font-normal text-slate-400 leading-tight">{day.dayName}</div>
                      </th>
                    ))}

                    {/* Status count summary columns on right */}
                    <th className="py-2 px-2 text-center border-r border-slate-200 bg-emerald-50 text-emerald-800 font-bold min-w-[30px]" title="Kerja / Hadir">K</th>
                    <th className="py-2 px-2 text-center border-r border-slate-200 bg-rose-50 text-rose-800 font-bold min-w-[30px]" title="Mangkir / Alpa">M</th>
                    <th className="py-2 px-2 text-center border-r border-slate-200 bg-sky-50 text-sky-800 font-bold min-w-[30px]" title="Cuti Tahunan">C</th>
                    <th className="py-2 px-1 text-center border-r border-slate-200 bg-amber-50 text-amber-800 text-[11px]" title="Sakit Surat Dokter">S1</th>
                    <th className="py-2 px-1 text-center border-r border-slate-200 bg-amber-50 text-amber-800 text-[11px]" title="Sakit Rawat Inap">S2</th>
                    <th className="py-2 px-1 text-center border-r border-slate-200 bg-indigo-50 text-indigo-800 text-[11px]" title="Izin Pribadi">P1</th>
                    <th className="py-2 px-1 text-center border-r border-slate-200 bg-indigo-50 text-indigo-800 text-[11px]" title="Izin Dinas">P2</th>
                    <th className="py-2 px-1 text-center border-r border-slate-200 bg-orange-50 text-orange-800 text-[11px]" title="Setengah Hari">H2</th>
                    <th className="py-2 px-1 text-center border-r border-slate-200 bg-sky-50 text-sky-800 text-[11px]" title="Cuti Melahirkan / Menikah">CM</th>
                    <th className="py-2 px-2 text-center border-r border-slate-200 font-bold text-slate-900 min-w-[44px]">Total</th>
                    <th className="py-2 px-2 text-center font-bold text-slate-900 min-w-[48px]">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={10 + daysInMonthList.length + 11} className="py-12 text-center text-slate-400">
                        Memuat data rekap matriks bulanan...
                      </td>
                    </tr>
                  ) : rekapRows.length === 0 ? (
                    <tr>
                      <td colSpan={10 + daysInMonthList.length + 11} className="py-8 text-center text-slate-400">
                        Tidak ada data ditemukan sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    rekapRows.map((row, index) => {
                      const rowNumber = (page - 1) * pageSize + index + 1;
                      return (
                        <tr key={row.employee_code} className="hover:bg-slate-50 transition-colors">
                          <td className="py-1.5 px-2 text-center text-slate-400 font-mono text-[11px] border-r border-slate-100">{rowNumber}</td>
                          <td className="py-1.5 px-2 font-mono text-[11px] font-semibold text-slate-700 border-r border-slate-100 whitespace-nowrap">{row.company_code || 'EBL'}</td>
                          <td className="py-1.5 px-2 font-mono text-[11px] text-slate-600 border-r border-slate-100 whitespace-nowrap">{row.mandor_code || row.gang_code || '-'}</td>
                          <td className="py-1.5 px-2.5 font-mono font-medium text-slate-900 border-r border-slate-100 sticky left-0 bg-white z-10 whitespace-nowrap">{row.employee_code}</td>
                          <td className="py-1.5 px-3 font-medium text-slate-900 border-r border-slate-100 sticky left-24 bg-white z-10 whitespace-nowrap">{row.employee_name}</td>
                          <td className="py-1.5 px-2 font-mono text-[11px] text-slate-500 border-r border-slate-100 text-center whitespace-nowrap">{monthStr}-{yearStr}</td>
                          <td className="py-1.5 px-2 font-mono text-[11px] text-slate-600 border-r border-slate-100 whitespace-nowrap">{row.job_code || '-'}</td>
                          <td className="py-1.5 px-2 text-slate-600 border-r border-slate-100 whitespace-nowrap">{row.job_type || row.job_code || '-'}</td>
                          <td className="py-1.5 px-2 font-mono text-center text-slate-800 font-semibold border-r border-slate-100">{row.afdeling_id}</td>

                          {/* Day status cells */}
                          {daysInMonthList.map((day) => {
                            const status = row.daily_statuses?.[day.fullDate] || (day.isSunday ? 'L' : 'K');
                            return (
                              <td
                                key={day.dayNum}
                                className={`py-1 px-1 text-center font-mono text-[11px] border-r border-slate-100 ${
                                  day.isSunday ? 'bg-amber-50/40 text-slate-400' : ''
                                }`}
                              >
                                {status === 'K' ? (
                                  <span className="text-emerald-700 font-semibold">K</span>
                                ) : status === 'M' ? (
                                  <span className="inline-block px-1 rounded bg-rose-100 text-rose-700 font-bold">M</span>
                                ) : status === 'L' ? (
                                  <span className="text-slate-300 font-normal">L</span>
                                ) : status.startsWith('S') ? (
                                  <span className="inline-block px-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[10px]">{status}</span>
                                ) : status === 'C' || status === 'CM' ? (
                                  <span className="inline-block px-0.5 rounded bg-sky-100 text-sky-800 font-semibold text-[10px]">{status}</span>
                                ) : (
                                  <span className="inline-block px-0.5 rounded bg-indigo-100 text-indigo-800 font-semibold text-[10px]">{status}</span>
                                )}
                              </td>
                            );
                          })}

                          {/* Right totals */}
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-emerald-700 bg-emerald-50/30 border-r border-slate-100">{row.K}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-rose-700 bg-rose-50/30 border-r border-slate-100">{row.M}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-sky-700 bg-sky-50/30 border-r border-slate-100">{row.C}</td>
                          <td className="py-1.5 px-1 text-center font-mono text-slate-600 border-r border-slate-100">{row.S1}</td>
                          <td className="py-1.5 px-1 text-center font-mono text-slate-600 border-r border-slate-100">{row.S2}</td>
                          <td className="py-1.5 px-1 text-center font-mono text-slate-600 border-r border-slate-100">{row.P1}</td>
                          <td className="py-1.5 px-1 text-center font-mono text-slate-600 border-r border-slate-100">{row.P2}</td>
                          <td className="py-1.5 px-1 text-center font-mono text-slate-600 border-r border-slate-100">{row.H2}</td>
                          <td className="py-1.5 px-1 text-center font-mono text-slate-600 border-r border-slate-100">{row.CM}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-900 border-r border-slate-100">{row.K}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-semibold text-slate-800">{row.achievement}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  Kolom <strong>Company Code</strong> menggunakan konstanta perusahaan <code>EBL</code>. Kolom <strong>Mandor Code</strong> dipetakan dari kolom basis data <code>gang_code</code>. Hari Minggu (<code>L</code>) merupakan hari libur kalender mingguan.
                </span>
              </div>
              <span className="font-mono text-[10px]">Total Terfilter: {totalCount} Karyawan</span>
            </div>
          </div>
        ) : activeSubTab === 'harian' ? (
          /* =========================================================================
             SUB-TAB HARIAN: ANDROID ATTENDANCE LOG
             ========================================================================= */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Tanggal</th>
                  <th className="py-2.5 px-3">NIK</th>
                  <th className="py-2.5 px-3">Nama Karyawan</th>
                  <th className="py-2.5 px-3">Jabatan</th>
                  <th className="py-2.5 px-3">Afdeling</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loadingDaily ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Memuat log absensi android...
                    </td>
                  </tr>
                ) : dailyRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Tidak ada catatan input absensi khusus pada tanggal {selectedDate}. Karyawan aktif berstatus default Hadir (K).
                    </td>
                  </tr>
                ) : (
                  dailyRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 font-mono">{rec.date}</td>
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-900">{rec.employee_id}</td>
                      <td className="py-2.5 px-3 font-medium">{rec.employee_name || '-'}</td>
                      <td className="py-2.5 px-3">{rec.job_code || '-'}</td>
                      <td className="py-2.5 px-3 font-mono">{rec.afdeling_id}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-bold ${
                            rec.status === 'K'
                              ? 'text-emerald-700 bg-emerald-50'
                              : rec.status === 'M'
                              ? 'text-rose-700 bg-rose-50'
                              : rec.status.startsWith('S')
                              ? 'text-amber-700 bg-amber-50'
                              : 'text-blue-700 bg-blue-50'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{rec.note || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* =========================================================================
             SUB-TAB PER KARYAWAN: REKAP AGREGAT PERIODE
             ========================================================================= */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3 w-12 text-center">No</th>
                  <th className="py-2.5 px-3">NIK</th>
                  <th className="py-2.5 px-3">Nama Karyawan</th>
                  <th className="py-2.5 px-3">Jabatan</th>
                  <th className="py-2.5 px-3">Afdeling</th>
                  <th className="py-2.5 px-3 text-center">Hadir (K)</th>
                  <th className="py-2.5 px-3 text-center">Sakit</th>
                  <th className="py-2.5 px-3 text-center">Cuti</th>
                  <th className="py-2.5 px-3 text-center">Izin</th>
                  <th className="py-2.5 px-3 text-center">Mangkir</th>
                  <th className="py-2.5 px-3 text-center">Kehadiran</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-400">
                      Memuat data rekap absensi...
                    </td>
                  </tr>
                ) : rekapRows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-400">
                      Tidak ada data ditemukan sesuai filter.
                    </td>
                  </tr>
                ) : (
                  rekapRows.map((row, index) => {
                    const rowNumber = (page - 1) * pageSize + index + 1;
                    return (
                      <tr key={row.employee_code} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 text-center text-slate-400 font-mono">{rowNumber}</td>
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-900">{row.employee_code}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{row.employee_name}</td>
                        <td className="py-2.5 px-3 text-slate-600">{row.job_type || row.job_code || '-'}</td>
                        <td className="py-2.5 px-3 font-mono">{row.afdeling_id}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-medium text-emerald-700">{row.K}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-700">{row.total_sakit}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-700">{row.total_cuti}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-700">{row.total_izin}</td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {row.total_mangkir > 0 ? (
                            <span className="font-bold text-rose-600">{row.total_mangkir}</span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`font-mono font-semibold ${
                              row.achievement >= 95 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {row.achievement}%
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(row.employee_code)}
                            className="text-xs text-[#183B2A] hover:underline font-medium cursor-pointer"
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {activeSubTab !== 'harian' && totalPages > 1 && (
          <div className="p-3 border-t border-slate-200 bg-white flex items-center justify-between text-xs text-slate-500">
            <div>
              Menampilkan {((page - 1) * pageSize) + 1} - {Math.min(page * pageSize, totalCount)} dari {totalCount} karyawan
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="p-1 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="p-1 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. Employee Detail Drawer / Modal */}
      {selectedEmployeeCode && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full shadow-lg border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Detail Rekap Karyawan</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedEmployeeCode} · {employeeDetail?.employee?.employee_name || 'Memuat...'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedEmployeeCode(null);
                  setEmployeeDetail(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 space-y-4 overflow-y-auto text-xs">
              {loadingDetail ? (
                <div className="py-10 text-center text-slate-400">Memuat profil dan histori absensi...</div>
              ) : (
                <>
                  {/* Meta Profile Grid */}
                  <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Nama Lengkap</span>
                      <span className="font-semibold text-slate-900">{employeeDetail?.employee?.employee_name}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">NIK</span>
                      <span className="font-mono text-slate-900">{employeeDetail?.employee?.employee_code}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Afdeling</span>
                      <span className="font-mono text-slate-900">{employeeDetail?.employee?.afdeling_id}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Jabatan</span>
                      <span className="text-slate-900">{employeeDetail?.employee?.job_code || '-'}</span>
                    </div>
                  </div>

                  {/* Attendance Stats Strip */}
                  <div className="border border-slate-200 rounded p-3 flex justify-between text-center">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Hadir (K)</span>
                      <span className="font-bold text-emerald-700 font-mono text-sm">
                        {employeeDetail?.stats?.K ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Sakit</span>
                      <span className="font-bold text-slate-800 font-mono text-sm">
                        {employeeDetail?.stats?.sakit ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Cuti</span>
                      <span className="font-bold text-slate-800 font-mono text-sm">
                        {employeeDetail?.stats?.cuti ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Izin</span>
                      <span className="font-bold text-slate-800 font-mono text-sm">
                        {employeeDetail?.stats?.izin ?? 0}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Mangkir (M)</span>
                      <span className="font-bold text-rose-700 font-mono text-sm">
                        {employeeDetail?.stats?.mangkir ?? 0}
                      </span>
                    </div>
                  </div>

                  {/* History Table */}
                  <div>
                    <h4 className="font-semibold text-slate-800 mb-2">Riwayat Log Input Android</h4>
                    <div className="border border-slate-200 rounded overflow-hidden">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                            <th className="py-2 px-2.5">Tanggal</th>
                            <th className="py-2 px-2.5">Status</th>
                            <th className="py-2 px-2.5">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                          {employeeDetail?.attendanceHistory && employeeDetail.attendanceHistory.length > 0 ? (
                            employeeDetail.attendanceHistory.map((item) => (
                              <tr key={item.id}>
                                <td className="py-2 px-2.5 font-mono">{item.date}</td>
                                <td className="py-2 px-2.5 font-bold">{item.status}</td>
                                <td className="py-2 px-2.5 text-slate-500">{item.note || '-'}</td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={3} className="py-4 text-center text-slate-400">
                                Tidak ada log absensi khusus. Hari kerja tercatat hadir (K).
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setSelectedEmployeeCode(null);
                  setEmployeeDetail(null);
                }}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100 font-medium text-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
