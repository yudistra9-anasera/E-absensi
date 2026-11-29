import React, { useState, useEffect, useMemo } from 'react';
import {
  UserX,
  Search,
  RotateCcw,
  Calendar,
  Building2,
  AlertTriangle,
  FileText,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Loader2,
  Info,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { Employee, AttendanceRecord } from '../api/types';

interface MangkirDetailItem {
  employee: Employee;
  mangkirCount: number;
  dates: string[]; // List of specific dates with status 'M'
  records: AttendanceRecord[];
  spRecommendation: 'SP1' | 'SP2' | 'PHK/SP3' | 'NORMAL';
  spExplanation: string;
}

export const MonitoringMangkirView: React.FC = () => {
  const { user, isAdmin, permittedAfdelings, selectedAfdeling, setSelectedAfdeling, canAccessAfdeling } =
    useAuth();

  const [activeAfdeling, setActiveAfdeling] = useState<string>(() => {
    if (selectedAfdeling && selectedAfdeling !== '') return selectedAfdeling;
    return isAdmin ? '' : permittedAfdelings.length > 0 ? permittedAfdelings[0].id : '';
  });

  // Date range filter
  const today = new Date().toISOString().split('T')[0];
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(today);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'SP1' | 'SP2' | 'SP3' | 'WATCH'>('ALL');

  // Data state
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [mangkirList, setMangkirList] = useState<MangkirDetailItem[]>([]);

  // Selected employee detail drawer/modal
  const [selectedItem, setSelectedItem] = useState<MangkirDetailItem | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;

  // Sync permitted afdelings for KRANI
  useEffect(() => {
    if (!isAdmin && permittedAfdelings.length > 0) {
      if (!activeAfdeling || !canAccessAfdeling(activeAfdeling)) {
        setActiveAfdeling(permittedAfdelings[0].id);
      }
    }
  }, [isAdmin, permittedAfdelings, activeAfdeling, canAccessAfdeling]);

  // Load real data from live backend API
  const loadMangkirData = async () => {
    try {
      setLoading(true);
      setError('');

      if (!isAdmin && activeAfdeling && !canAccessAfdeling(activeAfdeling)) {
        setError(`403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ${activeAfdeling}.`);
        setMangkirList([]);
        setLoading(false);
        return;
      }

      // 1. Fetch employees based on Afdeling filter
      const empRes = await apiClient.getEmployees(activeAfdeling || undefined);
      if (empRes.status !== 'success' || !empRes.data) {
        throw new Error(empRes.message || 'Gagal memuat data master karyawan.');
      }

      const activeEmployees = empRes.data.filter((e) => Boolean(e.active));

      // Filter for employees with cumulative mangkir_count > 0 in database
      const candidates = activeEmployees.filter((e) => Number(e.mangkir_count || 0) > 0);

      // 2. Fetch attendance records in target range to detect verified dates
      // Sample recent dates (up to 7 days or date boundaries)
      const dateList: string[] = [];
      const curr = new Date(startDate);
      const end = new Date(endDate);
      let dayStep = 0;
      while (curr <= end && dayStep < 31) {
        dateList.push(curr.toISOString().split('T')[0]);
        curr.setDate(curr.getDate() + 1);
        dayStep++;
      }

      // Query attendance for specific dates where records are stored
      const attendanceByEmployee = new Map<string, AttendanceRecord[]>();

      // Fetch attendance in batches
      const fetchDates = dateList.slice(-10); // fetch last 10 days for performance
      await Promise.all(
        fetchDates.map(async (d) => {
          try {
            const attRes = await apiClient.getAttendance(d, activeAfdeling || undefined);
            if (attRes.status === 'success' && attRes.data) {
              for (const rec of attRes.data) {
                if (rec.status === 'M') {
                  const list = attendanceByEmployee.get(rec.employee_id) || [];
                  list.push(rec);
                  attendanceByEmployee.set(rec.employee_id, list);
                }
              }
            }
          } catch {
            // ignore network jitter
          }
        })
      );

      // 3. Map candidates with SP recommendations
      // Cumulative SP rules:
      // 2 Mangkir = SP1
      // 4 Mangkir = SP2
      // 6 Mangkir = PHK / SP3
      const mapped: MangkirDetailItem[] = candidates.map((emp) => {
        const count = Number(emp.mangkir_count || 0);
        const specificRecords = attendanceByEmployee.get(emp.employee_code) || [];
        const specificDates = specificRecords.map((r) => r.date);

        let spRecommendation: 'SP1' | 'SP2' | 'PHK/SP3' | 'NORMAL' = 'NORMAL';
        let spExplanation = '1 Hari Alpa (Peringatan Lisan Mandor)';

        if (count >= 5) {
          spRecommendation = 'PHK/SP3';
          spExplanation = 'Akumulasi ≥ 5 Hari Alpa — Rekomendasi Surat Diskualifikasi / PHK (Tanggal surat & efektif = hari ke-5).';
        } else if (count >= 4) {
          spRecommendation = 'SP2';
          spExplanation = 'Akumulasi ≥ 4 Hari Alpa — Rekomendasi Surat Peringatan II.';
        } else if (count >= 2) {
          spRecommendation = 'SP1';
          spExplanation = 'Akumulasi ≥ 2 Hari Alpa — Rekomendasi Surat Peringatan I.';
        }

        return {
          employee: emp,
          mangkirCount: count,
          dates: specificDates,
          records: specificRecords,
          spRecommendation,
          spExplanation,
        };
      });

      // Sort by mangkirCount descending, then employee name
      mapped.sort((a, b) => b.mangkirCount - a.mangkirCount || a.employee.employee_name.localeCompare(b.employee.employee_name));
      setMangkirList(mapped);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data.';
      setError(msg);
      setMangkirList([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMangkirData();
  }, [activeAfdeling, startDate, endDate]);

  // Filtered rows
  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mangkirList.filter((item) => {
      if (q) {
        const matchCode = item.employee.employee_code.toLowerCase().includes(q);
        const matchName = item.employee.employee_name.toLowerCase().includes(q);
        const matchAfd = (item.employee.afdeling_id || '').toLowerCase().includes(q);
        if (!matchCode && !matchName && !matchAfd) return false;
      }

      if (severityFilter === 'ALL') return true;
      if (severityFilter === 'SP1') return item.spRecommendation === 'SP1';
      if (severityFilter === 'SP2') return item.spRecommendation === 'SP2';
      if (severityFilter === 'SP3') return item.spRecommendation === 'PHK/SP3';
      if (severityFilter === 'WATCH') return item.spRecommendation === 'NORMAL';
      return true;
    });
  }, [mangkirList, searchQuery, severityFilter]);

  // Metrics
  const metrics = useMemo(() => {
    let sp1 = 0;
    let sp2 = 0;
    let sp3 = 0;
    let watch = 0;

    for (const item of mangkirList) {
      if (item.spRecommendation === 'SP1') sp1++;
      else if (item.spRecommendation === 'SP2') sp2++;
      else if (item.spRecommendation === 'PHK/SP3') sp3++;
      else watch++;
    }

    return { total: mangkirList.length, sp1, sp2, sp3, watch };
  }, [mangkirList]);

  // Paginated rows
  const totalPages = Math.ceil(filteredList.length / pageSize) || 1;
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, currentPage, pageSize]);

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-800 tracking-tight">
                Monitoring Mangkir (Alpa)
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                <ShieldAlert className="w-3 h-3" />
                Live Data API
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Pemantauan akumulasi alpa karyawan aktual dari database absensi. Ambang Panggilan: 2 M = SP1, 4 M = SP2, 5 M = PHK.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadMangkirData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Afdeling Scope */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Afdeling
            </label>
            <div className="relative">
              <select
                value={activeAfdeling}
                onChange={(e) => {
                  setActiveAfdeling(e.target.value);
                  setSelectedAfdeling(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
              >
                {isAdmin && <option value="">Semua Afdeling (29 AFD)</option>}
                {permittedAfdelings.map((afd) => (
                  <option key={afd.id} value={afd.id}>
                    {afd.name} ({afd.code})
                  </option>
                ))}
              </select>
              <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>

          {/* Filter Status Rekomendasi */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Tingkat Sanksi
            </label>
            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="ALL">Semua Sanksi ({mangkirList.length})</option>
              <option value="SP3">Diskualifikasi / PHK (≥6 Alpa) ({metrics.sp3})</option>
              <option value="SP2">Rekomendasi SP2 (≥4 Alpa) ({metrics.sp2})</option>
              <option value="SP1">Rekomendasi SP1 (≥2 Alpa) ({metrics.sp1})</option>
              <option value="WATCH">Peringatan Lisan (1 Alpa) ({metrics.watch})</option>
            </select>
          </div>

          {/* Pencarian NIK / Nama */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Cari Karyawan
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Cari NIK, Nama Karyawan, atau Afdeling..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-slate-500">Total Terdata Mangkir</div>
          <div className="text-xl font-bold text-slate-800 mt-1">{metrics.total}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Karyawan aktif dengan mangkir &gt; 0</div>
        </div>

        <div className="bg-white border border-amber-200 rounded p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-amber-700">Rekomendasi SP1</div>
          <div className="text-xl font-bold text-amber-800 mt-1">{metrics.sp1}</div>
          <div className="text-[10px] text-amber-600 mt-0.5">Akumulasi 2-3 hari alpa</div>
        </div>

        <div className="bg-white border border-orange-200 rounded p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-orange-700">Rekomendasi SP2</div>
          <div className="text-xl font-bold text-orange-800 mt-1">{metrics.sp2}</div>
          <div className="text-[10px] text-orange-600 mt-0.5">Akumulasi 4-5 hari alpa</div>
        </div>

        <div className="bg-white border border-rose-200 rounded p-3.5 shadow-2xs">
          <div className="text-[11px] font-medium text-rose-700">Diskualifikasi / PHK</div>
          <div className="text-xl font-bold text-rose-800 mt-1">{metrics.sp3}</div>
          <div className="text-[10px] text-rose-600 mt-0.5">Akumulasi ≥ 6 hari alpa</div>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-md text-xs flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Daftar Karyawan Mangkir
            </span>
            <span className="text-xs text-slate-500">
              ({filteredList.length} karyawan)
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Sumber data: Backend API eabsensiebl.com
          </span>
        </div>

        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            <p className="text-xs font-medium">Memuat data mangkir karyawan dari backend...</p>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-16 text-center text-slate-500">
            <Info className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700">Tidak ada data mangkir yang ditemukan</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Semua tenaga kerja pada filter ini memiliki kehadiran tertib tanpa catatan alpa.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/70 text-slate-600 text-[11px] font-semibold border-b border-slate-200">
                  <th className="py-2.5 px-3 w-12 text-center">No</th>
                  <th className="py-2.5 px-3 w-44">NIK / Kode Karyawan</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Nama Karyawan</th>
                  <th className="py-2.5 px-3 w-28">Afdeling</th>
                  <th className="py-2.5 px-3 w-36">Jabatan</th>
                  <th className="py-2.5 px-3 w-28 text-center">Total Alpa (M)</th>
                  <th className="py-2.5 px-3 w-40 text-center">Status Sanksi</th>
                  <th className="py-2.5 px-3 w-28 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedList.map((item, idx) => {
                  const globalIdx = (currentPage - 1) * pageSize + idx + 1;
                  return (
                    <tr
                      key={item.employee.employee_code}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {globalIdx}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 text-[11px] font-medium">
                        {item.employee.employee_code}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-800">
                          {item.employee.employee_name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {item.employee.sex === 'MALE' ? 'L' : 'P'} • Status: {item.employee.status}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono font-medium text-slate-700">
                        Afd {item.employee.afdeling_id}
                      </td>
                      <td className="py-2 px-3 text-slate-600 text-[11px]">
                        {item.employee.job_code || '-'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          {item.mangkirCount} Hari
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center">
                        {item.spRecommendation === 'PHK/SP3' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                            PHK / SP3
                          </span>
                        )}
                        {item.spRecommendation === 'SP2' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-300">
                            Surat Peringatan 2
                          </span>
                        )}
                        {item.spRecommendation === 'SP1' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            Surat Peringatan 1
                          </span>
                        )}
                        {item.spRecommendation === 'NORMAL' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                            Peringatan Lisan
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors cursor-pointer"
                        >
                          Rincian
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Menampilkan {(currentPage - 1) * pageSize + 1} s/d{' '}
            {Math.min(currentPage * pageSize, filteredList.length)} dari {filteredList.length} karyawan
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-medium text-slate-700">
              Halaman {currentPage} dari {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal Detail Karyawan */}
      {selectedItem && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Rincian Riwayat Mangkir
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedItem.employee.employee_name} ({selectedItem.employee.employee_code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded border border-slate-200">
                <div>
                  <span className="text-slate-400 block text-[10px]">Afdeling</span>
                  <span className="font-semibold text-slate-700">Afdeling {selectedItem.employee.afdeling_id}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Jabatan</span>
                  <span className="font-semibold text-slate-700">{selectedItem.employee.job_code || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Total Alpa Kumulatif</span>
                  <span className="font-bold text-rose-700">{selectedItem.mangkirCount} Hari</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Rekomendasi Sanksi</span>
                  <span className="font-bold text-amber-700">{selectedItem.spRecommendation}</span>
                </div>
              </div>

              <div className="p-3 bg-amber-50/60 border border-amber-200 rounded text-amber-900">
                <span className="font-semibold block mb-0.5">Aturan Sanksi:</span>
                <span>{selectedItem.spExplanation}</span>
              </div>

              {selectedItem.records.length > 0 ? (
                <div className="space-y-2">
                  <span className="font-semibold text-slate-700 block text-[11px]">
                    Catatan Tanggal Mangkir Terverifikasi:
                  </span>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {selectedItem.records.map((r, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-2 bg-slate-50 rounded border border-slate-100 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-700 font-medium">{r.date}</span>
                          <span className="text-[10px] text-slate-500 font-mono">(Hari Mangkir #{i + 1})</span>
                        </div>
                        <span className="text-rose-700 font-semibold">Status M (Mangkir)</span>
                        <span className="text-slate-400 text-[10px]">
                          {r.note || 'Tanpa keterangan'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Ringkasan Pemicu Tanggal Surat Resmi */}
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1 text-[11px]">
                    <span className="font-bold text-slate-700 block">Jadwal Tanggal Pemicu Surat Resmi:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10px]">
                      <div className="bg-white p-1.5 rounded border border-slate-200">
                        <span className="text-slate-400 block">SP1 (Hari ke-2):</span>
                        <span className="font-mono font-semibold text-amber-800">
                          {selectedItem.records[1]?.date || (selectedItem.mangkirCount >= 2 ? 'Tercapai (≥ 2 hr)' : 'Belum tercapai')}
                        </span>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-slate-200">
                        <span className="text-slate-400 block">SP2 (Hari ke-4):</span>
                        <span className="font-mono font-semibold text-orange-800">
                          {selectedItem.records[3]?.date || (selectedItem.mangkirCount >= 4 ? 'Tercapai (≥ 4 hr)' : 'Belum tercapai')}
                        </span>
                      </div>
                      <div className="bg-white p-1.5 rounded border border-slate-200">
                        <span className="text-slate-400 block">PHK (Hari ke-5):</span>
                        <span className="font-mono font-semibold text-rose-800">
                          {selectedItem.records[4]?.date || (selectedItem.mangkirCount >= 5 ? 'Tercapai (≥ 5 hr)' : 'Belum tercapai')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-slate-500 text-[11px]">
                  Catatan akumulasi tersimpan di database MySQL karyawan ({selectedItem.mangkirCount} hari). Tidak ada catatan surat peringatan yang diterbitkan otomatis tanpa persetujuan HRGA/Admin.
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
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
