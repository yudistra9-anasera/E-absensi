import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Building2,
  Search,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  UserCheck,
  ShieldAlert,
  Loader2,
  ChevronDown,
  Info,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { Employee, AttendanceRecord, AttendanceStatus } from '../api/types';

interface InputAbsensiHarianViewProps {
  selectedDate: string;
  onChangeDate?: (date: string) => void;
}

// Available attendance status options compliant with Android e-Absensi & backend PHP
const STATUS_OPTIONS: Array<{
  code: AttendanceStatus;
  label: string;
  shortDesc: string;
  group: 'Kerja' | 'Sakit' | 'Cuti' | 'Izin' | 'Mangkir';
  badgeColor: string;
}> = [
  { code: 'K', label: 'K - Kerja / Hadir', shortDesc: 'Hadir Penuh', group: 'Kerja', badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { code: 'S1', label: 'S1 - Sakit dengan Surat Dokter', shortDesc: 'Sakit (Surat Dokter)', group: 'Sakit', badgeColor: 'bg-amber-50 text-amber-700 border-amber-200' },
  { code: 'S2', label: 'S2 - Sakit tanpa Surat Dokter', shortDesc: 'Sakit (Tanpa Surat)', group: 'Sakit', badgeColor: 'bg-amber-50 text-amber-700 border-amber-200' },
  { code: 'C', label: 'C - Cuti Tahunan', shortDesc: 'Cuti Tahunan', group: 'Cuti', badgeColor: 'bg-blue-50 text-blue-700 border-blue-200' },
  { code: 'CM', label: 'CM - Cuti Melahirkan / Menikah', shortDesc: 'Cuti Melahirkan/Menikah', group: 'Cuti', badgeColor: 'bg-blue-50 text-blue-700 border-blue-200' },
  { code: 'P1', label: 'P1 - Izin Resmi Perusahaan', shortDesc: 'Izin Resmi', group: 'Izin', badgeColor: 'bg-purple-50 text-purple-700 border-purple-200' },
  { code: 'P2', label: 'P2 - Permisi Pribadi', shortDesc: 'Permisi Pribadi', group: 'Izin', badgeColor: 'bg-purple-50 text-purple-700 border-purple-200' },
  { code: 'H2', label: 'H2 - Hadir Setengah Hari', shortDesc: 'Hadir 1/2 Hari', group: 'Izin', badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { code: 'M', label: 'M - Mangkir / Tanpa Keterangan', shortDesc: 'Mangkir (Alpha)', group: 'Mangkir', badgeColor: 'bg-rose-50 text-rose-700 border-rose-200' },
];

interface EmployeeRowState {
  employee: Employee;
  savedStatus: AttendanceStatus; // Status currently stored in database, or default 'K' if none
  currentStatus: AttendanceStatus; // Status currently chosen in form
  savedNote: string;
  currentNote: string;
  hasExistingRecord: boolean; // true if already in database table
  existingRecordId?: number;
}

export const InputAbsensiHarianView: React.FC<InputAbsensiHarianViewProps> = ({
  selectedDate: initialSelectedDate,
  onChangeDate,
}) => {
  const { user, isAdmin, permittedAfdelings, selectedAfdeling, setSelectedAfdeling, canAccessAfdeling } =
    useAuth();

  // Internal date & afdeling state for precise input workflow
  const [targetDate, setTargetDate] = useState<string>(initialSelectedDate);
  const [activeAfdeling, setActiveAfdeling] = useState<string>(() => {
    if (selectedAfdeling && selectedAfdeling !== '') return selectedAfdeling;
    return permittedAfdelings.length > 0 ? permittedAfdelings[0].id : 'A';
  });

  // Filter & Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  // Data & loading state
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [successBanner, setSuccessBanner] = useState<string>('');
  const [rows, setRows] = useState<EmployeeRowState[]>([]);

  // Saving state
  const [saving, setSaving] = useState<boolean>(false);
  const [saveProgress, setSaveProgress] = useState<{ completed: number; total: number } | null>(null);

  // Sync when initialSelectedDate changes externally
  useEffect(() => {
    setTargetDate(initialSelectedDate);
  }, [initialSelectedDate]);

  // Sync default afdeling if user has restricted access
  useEffect(() => {
    if (permittedAfdelings.length > 0) {
      if (!activeAfdeling || !canAccessAfdeling(activeAfdeling)) {
        setActiveAfdeling(permittedAfdelings[0].id);
      }
    }
  }, [permittedAfdelings, activeAfdeling, canAccessAfdeling]);

  // Main data loader: fetch active employees & existing attendance
  const loadAttendanceData = async () => {
    if (!activeAfdeling) {
      setError('Silakan pilih Afdeling terlebih dahulu.');
      setRows([]);
      return;
    }

    // Role-aware validation: KRANI can only access their assigned afdelings
    if (!isAdmin && !canAccessAfdeling(activeAfdeling)) {
      setError(`403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ${activeAfdeling}.`);
      setRows([]);
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSuccessBanner('');

      // 1. Fetch active employees in this afdeling from MySQL via backend PHP
      const empRes = await apiClient.getEmployees(activeAfdeling);
      if (empRes.status !== 'success' || !empRes.data) {
        throw new Error(empRes.message || 'Gagal memuat daftar karyawan.');
      }
      const employees = empRes.data.filter((e) => Boolean(e.active));

      // 2. Fetch existing attendance records for targetDate and activeAfdeling
      const attRes = await apiClient.getAttendance(targetDate, activeAfdeling);
      const existingRecords: AttendanceRecord[] =
        attRes.status === 'success' && attRes.data ? attRes.data : [];

      // Map existing records by employee_id for O(1) lookup
      const recordMap = new Map<string, AttendanceRecord>();
      for (const rec of existingRecords) {
        recordMap.set(rec.employee_id, rec);
      }

      // 3. Build row state
      // Android e-Absensi Rule: Employees without an attendance row default to 'K' (Hadir Kerja).
      // Existing records reflect their stored status and note.
      const builtRows: EmployeeRowState[] = employees.map((emp) => {
        const existing = recordMap.get(emp.employee_code);
        if (existing) {
          return {
            employee: emp,
            savedStatus: existing.status,
            currentStatus: existing.status,
            savedNote: existing.note || '',
            currentNote: existing.note || '',
            hasExistingRecord: true,
            existingRecordId: existing.id,
          };
        } else {
          return {
            employee: emp,
            savedStatus: 'K',
            currentStatus: 'K',
            savedNote: '',
            currentNote: '',
            hasExistingRecord: false,
          };
        }
      });

      // Sort alphabetically by employee name
      builtRows.sort((a, b) => a.employee.employee_name.localeCompare(b.employee.employee_name));
      setRows(builtRows);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data.';
      setError(msg);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  // Reload data when activeAfdeling or targetDate changes
  useEffect(() => {
    loadAttendanceData();
  }, [activeAfdeling, targetDate]);

  // Handle individual status change
  const handleStatusChange = (employeeCode: string, newStatus: AttendanceStatus) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.employee.employee_code === employeeCode) {
          return { ...r, currentStatus: newStatus };
        }
        return r;
      })
    );
  };

  // Handle individual note change
  const handleNoteChange = (employeeCode: string, note: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.employee.employee_code === employeeCode) {
          return { ...r, currentNote: note };
        }
        return r;
      })
    );
  };

  // Set all employees to a specific status (e.g., quick 'K' reset)
  const handleSetAllStatus = (targetStatus: AttendanceStatus) => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        currentStatus: targetStatus,
      }))
    );
  };

  // Identify changed rows (delta) that need to be committed to the database
  const dirtyRows = useMemo(() => {
    return rows.filter((r) => {
      // If there's an existing record and status or note changed -> dirty
      if (r.hasExistingRecord) {
        return r.currentStatus !== r.savedStatus || r.currentNote !== r.savedNote;
      }
      // If there's NO existing record in DB:
      // In Android e-Absensi convention, if status is non-K, it definitely must be saved.
      // If status is 'K', user may also save it explicitly when submitting the day's attendance.
      // For precision: we save any record where status is non-K, OR if user modified note, OR if user clicks Save.
      return r.currentStatus !== 'K' || r.currentNote.trim() !== '';
    });
  }, [rows]);

  // Overall attendance statistics for current form state
  const stats = useMemo(() => {
    let k = 0;
    let s = 0;
    let c = 0;
    let p = 0;
    let m = 0;

    for (const r of rows) {
      const st = r.currentStatus;
      if (st === 'K') k++;
      else if (st === 'S1' || st === 'S2') s++;
      else if (st === 'C' || st === 'CM') c++;
      else if (st === 'P1' || st === 'P2' || st === 'H2') p++;
      else if (st === 'M') m++;
    }

    const total = rows.length;
    const presentRate = total > 0 ? ((k / total) * 100).toFixed(1) : '0';

    return { total, k, s, c, p, m, presentRate };
  }, [rows]);

  // Filtered rows based on search and status filter
  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      // Search matching code or name
      if (query) {
        const matchesCode = r.employee.employee_code.toLowerCase().includes(query);
        const matchesName = r.employee.employee_name.toLowerCase().includes(query);
        const matchesJob = (r.employee.job_code || '').toLowerCase().includes(query);
        if (!matchesCode && !matchesName && !matchesJob) return false;
      }

      // Status filter
      if (filterStatus === 'ALL') return true;
      if (filterStatus === 'CHANGED') {
        return r.currentStatus !== r.savedStatus || r.currentNote !== r.savedNote;
      }
      if (filterStatus === 'NON_K') {
        return r.currentStatus !== 'K';
      }
      if (filterStatus === 'SAKIT') {
        return r.currentStatus === 'S1' || r.currentStatus === 'S2';
      }
      if (filterStatus === 'CUTI') {
        return r.currentStatus === 'C' || r.currentStatus === 'CM';
      }
      if (filterStatus === 'IZIN') {
        return r.currentStatus === 'P1' || r.currentStatus === 'P2' || r.currentStatus === 'H2';
      }
      if (filterStatus === 'MANGKIR') {
        return r.currentStatus === 'M';
      }
      return r.currentStatus === filterStatus;
    });
  }, [rows, searchQuery, filterStatus]);

  // Save Attendance to Backend PHP (same endpoint as Android app)
  const handleSaveAttendance = async () => {
    if (!user) {
      setError('Sesi login telah berakhir. Silakan login kembali.');
      return;
    }

    if (!activeAfdeling) {
      setError('Pilih afdeling terlebih dahulu.');
      return;
    }

    if (!isAdmin && !canAccessAfdeling(activeAfdeling)) {
      setError(`403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ${activeAfdeling}.`);
      return;
    }

    // Determine records to commit:
    // 1. All modified records (dirtyRows)
    // 2. Plus, if any record has non-K status that is not yet saved
    // 3. If there are no dirty non-K rows but user explicitly saves, we save any changed status
    const recordsToSave = rows.filter((r) => {
      // Always save rows with non-K status
      if (r.currentStatus !== 'K') return true;
      // If status is K but existing record was non-K -> update it back to K
      if (r.hasExistingRecord && r.savedStatus !== 'K') return true;
      // If note changed
      if (r.currentNote !== r.savedNote) return true;
      return false;
    });

    if (recordsToSave.length === 0) {
      setSuccessBanner(
        'Semua karyawan berstatus K (Hadir Kerja). Sesuai aturan sistem Android & backend e-Absensi, tidak ada perubahan khusus yang perlu disimpan.'
      );
      setTimeout(() => setSuccessBanner(''), 6000);
      return;
    }

    try {
      setSaving(true);
      setError('');
      setSuccessBanner('');
      setSaveProgress({ completed: 0, total: recordsToSave.length });

      const payload = recordsToSave.map((r) => ({
        employee_id: r.employee.employee_code,
        date: targetDate,
        status: r.currentStatus,
        note: r.currentNote,
        input_by: user.id,
      }));

      const res = await apiClient.saveAttendanceBatch(payload, (completed, total) => {
        setSaveProgress({ completed, total });
      });

      if (res.failureCount > 0) {
        setError(
          `Tersimpan ${res.successCount} data, namun terdapat ${res.failureCount} kegagalan: ${res.errors[0]?.message || 'Kesalahan server'}`
        );
      } else {
        setSuccessBanner(
          `Berhasil menyimpan absensi ${res.successCount} karyawan untuk Afdeling ${activeAfdeling} tanggal ${targetDate}. Data tersimpan langsung di database e-Absensi.`
        );
        setTimeout(() => setSuccessBanner(''), 7000);
      }

      // Reload fresh data from database
      await loadAttendanceData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan absensi.';
      setError(msg);
    } finally {
      setSaving(false);
      setSaveProgress(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-800 tracking-tight">
                Input Absensi Harian
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <UserCheck className="w-3 h-3" />
                Terintegrasi Android
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Alternatif resmi aplikasi Android untuk Krani & Admin. Status default karyawan adalah{' '}
              <strong className="text-emerald-700 font-semibold">K (Hadir Kerja)</strong>. Krani cukup mengubah status karyawan yang tidak hadir atau berketerangan khusus.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadAttendanceData}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>

            <button
              type="button"
              onClick={handleSaveAttendance}
              disabled={loading || saving || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Menyimpan ({saveProgress?.completed || 0}/{saveProgress?.total || 0})...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Simpan Absensi
                </>
              )}
            </button>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Tanggal Absensi */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Tanggal Absensi
            </label>
            <div className="relative">
              <input
                type="date"
                value={targetDate}
                onChange={(e) => {
                  setTargetDate(e.target.value);
                  if (onChangeDate) onChangeDate(e.target.value);
                }}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
              />
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          {/* Pemilihan Afdeling */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Afdeling
            </label>
            <div className="relative">
              <select
                value={activeAfdeling}
                onChange={(e) => {
                  const val = e.target.value;
                  setActiveAfdeling(val);
                  setSelectedAfdeling(val);
                }}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
              >
                {permittedAfdelings.map((afd) => (
                  <option key={afd.id} value={afd.id}>
                    {afd.name} ({afd.code})
                  </option>
                ))}
              </select>
              <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          {/* Pencarian Karyawan */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Cari Karyawan
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Nama / Kode Karyawan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          {/* Filter Status Absensi */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Filter Status
            </label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="ALL">Semua Status ({rows.length})</option>
              <option value="NON_K">Bukan K / Berhalangan ({rows.length - stats.k})</option>
              <option value="K">K - Kerja / Hadir ({stats.k})</option>
              <option value="SAKIT">Sakit (S1/S2) ({stats.s})</option>
              <option value="CUTI">Cuti (C/CM) ({stats.c})</option>
              <option value="IZIN">Izin/Permisi (P1/P2/H2) ({stats.p})</option>
              <option value="M">M - Mangkir ({stats.m})</option>
              <option value="CHANGED">Diubah di Form ({dirtyRows.length})</option>
            </select>
          </div>
        </div>
      </div>

      {/* Notifications: Success & Error */}
      {successBanner && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-md text-xs flex items-center gap-2.5 shadow-2xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{successBanner}</span>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-md text-xs flex items-center gap-2.5 shadow-2xs">
          <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Compact Status Metric Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2 text-xs">
        <div className="bg-white border border-slate-200 rounded p-3 shadow-2xs">
          <div className="text-[11px] font-medium text-slate-500">Total Karyawan</div>
          <div className="text-lg font-bold text-slate-800 mt-0.5">{stats.total}</div>
          <div className="text-[10px] text-slate-400">Afdeling {activeAfdeling}</div>
        </div>

        <div className="bg-white border border-emerald-200 rounded p-3 shadow-2xs">
          <div className="text-[11px] font-medium text-emerald-700">Hadir Kerja (K)</div>
          <div className="text-lg font-bold text-emerald-800 mt-0.5">{stats.k}</div>
          <div className="text-[10px] text-emerald-600 font-medium">{stats.presentRate}% Kehadiran</div>
        </div>

        <div className="bg-white border border-amber-200 rounded p-3 shadow-2xs">
          <div className="text-[11px] font-medium text-amber-700">Sakit (S1+S2)</div>
          <div className="text-lg font-bold text-amber-800 mt-0.5">{stats.s}</div>
          <div className="text-[10px] text-slate-400">Surat & Non-surat</div>
        </div>

        <div className="bg-white border border-blue-200 rounded p-3 shadow-2xs">
          <div className="text-[11px] font-medium text-blue-700">Cuti (C+CM)</div>
          <div className="text-lg font-bold text-blue-800 mt-0.5">{stats.c}</div>
          <div className="text-[10px] text-slate-400">Tahunan & Khusus</div>
        </div>

        <div className="bg-white border border-purple-200 rounded p-3 shadow-2xs">
          <div className="text-[11px] font-medium text-purple-700">Izin (P1+P2+H2)</div>
          <div className="text-lg font-bold text-purple-800 mt-0.5">{stats.p}</div>
          <div className="text-[10px] text-slate-400">Resmi & Pribadi</div>
        </div>

        <div className="bg-white border border-rose-200 rounded p-3 shadow-2xs">
          <div className="text-[11px] font-medium text-rose-700">Mangkir (M)</div>
          <div className="text-lg font-bold text-rose-800 mt-0.5">{stats.m}</div>
          <div className="text-[10px] text-rose-600 font-medium">Alpha / Tanpa Ket.</div>
        </div>

        <div className="bg-white border border-slate-200 rounded p-3 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Aksi Cepat</div>
            <div className="text-xs text-slate-600 mt-1">Set Semua:</div>
          </div>
          <div className="flex items-center gap-1 pt-1">
            <button
              type="button"
              onClick={() => handleSetAllStatus('K')}
              className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              Semua K
            </button>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Daftar Karyawan Aktif
            </span>
            <span className="text-xs text-slate-500">
              ({filteredRows.length} dari {rows.length} karyawan)
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            PIC / Penginput:{' '}
            <strong className="text-slate-700 font-medium">
              {user?.full_name} ({user?.role})
            </strong>
          </div>
        </div>

        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            <p className="text-xs font-medium">Memuat daftar karyawan dan status absensi...</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-16 text-center text-slate-500">
            <Info className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700">Tidak ada karyawan yang sesuai filter</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Periksa pencarian atau ubah filter status di bagian atas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/70 text-slate-600 text-[11px] font-semibold border-b border-slate-200">
                  <th className="py-2.5 px-3 w-12 text-center">No</th>
                  <th className="py-2.5 px-3 w-44">Kode Karyawan</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Nama Karyawan</th>
                  <th className="py-2.5 px-3 w-36">Jabatan</th>
                  <th className="py-2.5 px-3 w-52">Status Absensi</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Keterangan</th>
                  <th className="py-2.5 px-3 w-28 text-center">Status DB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row, idx) => {
                  const isModified =
                    row.currentStatus !== row.savedStatus || row.currentNote !== row.savedNote;
                  const currentOpt = STATUS_OPTIONS.find((o) => o.code === row.currentStatus);

                  return (
                    <tr
                      key={row.employee.employee_code}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isModified ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      {/* No */}
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      {/* Kode Karyawan */}
                      <td className="py-2 px-3 font-mono text-slate-700 text-[11px] font-medium">
                        {row.employee.employee_code}
                      </td>

                      {/* Nama Karyawan */}
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-800">
                          {row.employee.employee_name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {row.employee.sex === 'MALE' ? 'L' : 'P'} • Status: {row.employee.status}
                        </div>
                      </td>

                      {/* Jabatan */}
                      <td className="py-2 px-3 text-slate-600 text-[11px]">
                        {row.employee.job_code || '-'}
                      </td>

                      {/* Selector Status Absensi */}
                      <td className="py-2 px-3">
                        <select
                          value={row.currentStatus}
                          onChange={(e) =>
                            handleStatusChange(
                              row.employee.employee_code,
                              e.target.value as AttendanceStatus
                            )
                          }
                          className={`w-full py-1.5 px-2 rounded border text-xs font-semibold focus:outline-hidden cursor-pointer transition-colors ${
                            row.currentStatus === 'K'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : row.currentStatus === 'M'
                              ? 'bg-rose-50 text-rose-800 border-rose-300'
                              : row.currentStatus.startsWith('S')
                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                              : row.currentStatus.startsWith('C')
                              ? 'bg-blue-50 text-blue-800 border-blue-300'
                              : 'bg-purple-50 text-purple-800 border-purple-300'
                          }`}
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Keterangan Input */}
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          placeholder={
                            row.currentStatus === 'K'
                              ? 'Keterangan tambahan (opsional)...'
                              : 'Alasan / no. surat dokter / rincian...'
                          }
                          value={row.currentNote}
                          onChange={(e) =>
                            handleNoteChange(row.employee.employee_code, e.target.value)
                          }
                          className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-xs text-slate-700 placeholder:text-slate-300 focus:outline-hidden focus:border-emerald-500"
                        />
                      </td>

                      {/* Status DB / Tersimpan */}
                      <td className="py-2 px-3 text-center">
                        {isModified ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                            Diubah
                          </span>
                        ) : row.hasExistingRecord ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Tersimpan ({row.savedStatus})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-500">
                            Default (K)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer Bar */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>
              Menampilkan {filteredRows.length} dari {rows.length} karyawan aktif di Afdeling {activeAfdeling}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSaveAttendance}
              disabled={loading || saving || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Simpan Absensi
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
