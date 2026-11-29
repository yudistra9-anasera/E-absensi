import React, { useEffect, useState } from 'react';
import {
  Users,
  CheckCircle2,
  CalendarDays,
  AlertTriangle,
  RefreshCw,
  Building2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { DashboardSummary } from '../api/types';

interface DashboardOverviewProps {
  selectedDate: string;
}

interface AfdelingMetric {
  afdeling_id: string;
  name: string;
  total: number;
  hadir: number;
  achievement: number;
}

interface DailyTrendItem {
  date: string;
  displayDate: string;
  hadir: number;
  mangkir: number;
  persentase: number;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({ selectedDate }) => {
  const {
    user,
    isAdmin,
    selectedAfdeling,
    permittedAfdelings,
    canAccessAfdeling,
  } = useAuth();

  const [loading, setLoading] = useState<boolean>(true);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string>('');
  const [afdelingRankings, setAfdelingRankings] = useState<AfdelingMetric[]>([]);
  const [trendData, setTrendData] = useState<DailyTrendItem[]>([]);
  const [loadingCharts, setLoadingCharts] = useState<boolean>(true);
  const [tableDisplayLimit, setTableDisplayLimit] = useState<'ALL' | '15' | '29'>('ALL');
  const [tablePage, setTablePage] = useState<number>(1);

  // Fetch Dashboard Summary
  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      setError('');

      if (selectedAfdeling && !canAccessAfdeling(selectedAfdeling)) {
        setError('403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.');
        setSummary(null);
        setLoading(false);
        return;
      }

      const res = await apiClient.getDashboard(user, selectedDate, selectedAfdeling);

      if (res.status === 'success' && res.summary) {
        setSummary(res.summary);
      } else {
        setError(res.message || 'Gagal memuat dashboard');
        setSummary(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Kesalahan jaringan API.');
      setSummary(null);
    } finally {
      setLoading(false);
    }
  };

  // Fetch Charts Data (All Permitted Afdelings - up to 29 for ADMIN, authorized for KRANI)
  const fetchChartsData = async () => {
    try {
      setLoadingCharts(true);
      // Display all permitted afdelings without arbitrary 15 limit:
      const targetList = selectedAfdeling
        ? permittedAfdelings.filter((a) => a.id === selectedAfdeling)
        : permittedAfdelings;

      const rankingPromises = targetList.map(async (afd) => {
        try {
          const res = await apiClient.getDashboard(user, selectedDate, afd.id);
          if (res.status === 'success' && res.summary) {
            return {
              afdeling_id: afd.id,
              name: afd.name,
              total: res.summary.total_karyawan,
              hadir: res.summary.hadir_kerja,
              achievement: Number(res.summary.persentase_kehadiran),
            };
          }
        } catch {
          // ignore error per afdeling
        }
        return {
          afdeling_id: afd.id,
          name: afd.name,
          total: 0,
          hadir: 0,
          achievement: 0,
        };
      });

      const rankings = (await Promise.all(rankingPromises)).filter((r) => r.total > 0);
      rankings.sort((a, b) => b.achievement - a.achievement);
      setAfdelingRankings(rankings);

      // Fetch real 7-day trend from live backend
      const trend = await apiClient.getSevenDayTrend(user, selectedDate, selectedAfdeling || undefined);
      setTrendData(trend);
    } catch {
      // ignore
    } finally {
      setLoadingCharts(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [selectedDate, selectedAfdeling]);

  useEffect(() => {
    if (summary) {
      fetchChartsData();
    }
  }, [summary?.total_karyawan, selectedDate, selectedAfdeling]);

  const hadirPct = summary ? Number(summary.persentase_kehadiran).toFixed(1) : '0.0';
  const totalIzinSakitCuti = (summary?.sakit ?? 0) + (summary?.cuti ?? 0) + (summary?.izin ?? 0);
  const mangkirPct = summary && summary.total_karyawan > 0
    ? ((summary.mangkir / summary.total_karyawan) * 100).toFixed(1)
    : '0.0';

  return (
    <div className="space-y-6">
      {/* 1. Simple Page Title Area (NO Banner) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ringkasan kehadiran karyawan · {selectedDate}
            {selectedAfdeling ? ` · Afdeling ${selectedAfdeling}` : ' · Semua Afdeling'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            fetchDashboardData();
            fetchChartsData();
          }}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded text-xs font-medium shadow-2xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Error alert */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded text-red-800 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchDashboardData}
            className="text-xs font-semibold text-red-700 underline cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* 2. KPI ROW (4 Simple White Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Karyawan */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium text-slate-600">Total Karyawan</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
            {loading ? '-' : (summary?.total_karyawan.toLocaleString('id-ID') ?? '0')}
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            Active employees (active = 1)
          </div>
        </div>

        {/* Card 2: Hadir (K) */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium text-slate-600">Hadir Bekerja (K)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
              {loading ? '-' : (summary?.hadir_kerja.toLocaleString('id-ID') ?? '0')}
            </span>
            <span className="text-xs font-semibold text-emerald-600">
              {loading ? '' : `${hadirPct}%`}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            Presensi hadir / kerja aktif
          </div>
        </div>

        {/* Card 3: Sakit, Cuti & Izin */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium text-slate-600">Sakit, Cuti & Izin</span>
            <CalendarDays className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
            {loading ? '-' : totalIzinSakitCuti.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-500 mt-2 flex gap-2">
            <span>S: {summary?.sakit ?? 0}</span>
            <span>·</span>
            <span>C: {summary?.cuti ?? 0}</span>
            <span>·</span>
            <span>I: {summary?.izin ?? 0}</span>
          </div>
        </div>

        {/* Card 4: Mangkir (Alpa) */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium text-slate-600">Mangkir (Alpa / M)</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
              {loading ? '-' : (summary?.mangkir.toLocaleString('id-ID') ?? '0')}
            </span>
            <span className="text-xs font-semibold text-rose-600">
              {loading ? '' : `${mangkirPct}%`}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-2">
            Tanpa keterangan resmi
          </div>
        </div>
      </div>

      {/* 3. CHART & DATA AREA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Achievement Kehadiran + Trend (8 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Simple Achievement Card */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Achievement Kehadiran</h2>
                <p className="text-xs text-slate-500">Tingkat kehadiran terhadap kapasitas tenaga kerja</p>
              </div>
              <span className="text-xs font-medium text-slate-500">Target: 95.0%</span>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-bold text-slate-900 font-mono">
                  {loading ? '-' : `${hadirPct}%`}
                </span>
                <span className="text-xs text-slate-500">
                  {summary ? `${summary.hadir_kerja} / ${summary.total_karyawan} karyawan` : ''}
                </span>
              </div>

              {/* Simple horizontal progress bar */}
              <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#183B2A] h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, Number(hadirPct)))}%` }}
                ></div>
              </div>
            </div>
          </div>

          {/* Simple 7-Day Trend Bar Chart */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Tren Kehadiran (7 Hari Terakhir)</h2>
                <p className="text-xs text-slate-500">Persentase kehadiran harian</p>
              </div>
              <span className="text-xs text-emerald-700 font-medium">Harian</span>
            </div>

            {/* Simple Bar Chart */}
            <div className="h-44 flex items-end justify-between gap-2 pt-6 pb-2 border-b border-slate-100">
              {trendData.map((item, idx) => {
                const heightPercent = Math.max(15, Math.min(100, item.persentase));
                const isSelected = item.date === selectedDate;

                return (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono text-slate-500">
                      {item.persentase}%
                    </span>
                    <div className="w-full max-w-[32px] bg-slate-100 rounded-t h-full flex items-end">
                      <div
                        className={`w-full rounded-t transition-all ${
                          isSelected ? 'bg-[#183B2A]' : 'bg-[#2d664a]'
                        }`}
                        style={{ height: `${heightPercent}%` }}
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-between text-[11px] text-slate-500 pt-2">
              {trendData.map((item, idx) => (
                <span key={idx} className="flex-1 text-center truncate">
                  {item.displayDate}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Status Absensi Breakdown (5 cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs flex flex-col justify-between">
          <div>
            <div className="border-b border-slate-100 pb-3 mb-4">
              <h2 className="text-sm font-semibold text-slate-800">Status Absensi</h2>
              <p className="text-xs text-slate-500">Distribusi presensi tanggal {selectedDate}</p>
            </div>

            <div className="space-y-3">
              {/* Row K */}
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  <span className="text-xs text-slate-700">Hadir / Bekerja (K)</span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {summary?.hadir_kerja ?? 0}
                  </span>
                  <span className="text-[11px] text-slate-400 ml-2">({hadirPct}%)</span>
                </div>
              </div>

              {/* Row Sakit */}
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                  <span className="text-xs text-slate-700">Sakit (S1, S2)</span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {summary?.sakit ?? 0}
                  </span>
                </div>
              </div>

              {/* Row Cuti */}
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                  <span className="text-xs text-slate-700">Cuti (C, CM, CH, CT)</span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {summary?.cuti ?? 0}
                  </span>
                </div>
              </div>

              {/* Row Izin */}
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
                  <span className="text-xs text-slate-700">Izin Resmi (I)</span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {summary?.izin ?? 0}
                  </span>
                </div>
              </div>

              {/* Row Mangkir */}
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                  <span className="text-xs text-slate-700">Mangkir / Alpa (M)</span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {summary?.mangkir ?? 0}
                  </span>
                  <span className="text-[11px] text-slate-400 ml-2">({mangkirPct}%)</span>
                </div>
              </div>

              {/* Row Status Detail Total */}
              <div className="flex items-center justify-between py-2 text-slate-500">
                <span className="text-xs">Total Tenaga Kerja Aktif</span>
                <span className="text-xs font-bold text-slate-700 font-mono">
                  {summary?.total_karyawan ?? 0} orang
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-400">
            Sistem menerapkan default hadir (K) untuk tenaga kerja aktif tanpa log absensi khusus.
          </div>
        </div>
      </div>

      {/* 4. TABLE: CAPAIAN AFDELING (Compact Clean Table - All 29 Afdelings Supported) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Capaian Kehadiran Per Afdeling</h2>
            <p className="text-xs text-slate-500">
              Rekapitulasi seluruh unit perkebunan aktif PT. Etam Bersama Lestari
              {isAdmin ? ' (Mencakup seluruh 29 Afdeling)' : ` (${permittedAfdelings.length} Afdeling Wewenang)`}
            </p>
          </div>
          
          <div className="flex items-center gap-3">
            {/* Display limit selector: ALL / 15 / 29 */}
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <span className="text-[11px] text-slate-500">Tampilkan:</span>
              <select
                value={tableDisplayLimit}
                onChange={(e) => {
                  setTableDisplayLimit(e.target.value as 'ALL' | '15' | '29');
                  setTablePage(1);
                }}
                className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-xs font-medium text-slate-700 focus:outline-hidden cursor-pointer"
              >
                <option value="ALL">Semua ({afdelingRankings.length} Unit)</option>
                <option value="29">29 Unit</option>
                <option value="15">15 Unit</option>
              </select>
            </div>

            <span className="text-xs text-slate-400 font-mono">
              Total: {afdelingRankings.length} Unit
            </span>
          </div>
        </div>

        {/* Scrollable Container so all 29 rows fit cleanly */}
        <div className="overflow-x-auto max-h-[600px] overflow-y-auto border border-slate-100 rounded">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-slate-50/95 backdrop-blur-xs border-b border-slate-200 text-slate-600 font-semibold z-10">
              <tr>
                <th className="py-2.5 px-3">Afdeling</th>
                <th className="py-2.5 px-3">Total Karyawan</th>
                <th className="py-2.5 px-3">Hadir (K)</th>
                <th className="py-2.5 px-3">Persentase</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loadingCharts ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Memuat data seluruh 29 afdeling...
                  </td>
                </tr>
              ) : afdelingRankings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Tidak ada data afdeling
                  </td>
                </tr>
              ) : (
                (tableDisplayLimit === 'ALL'
                  ? afdelingRankings
                  : afdelingRankings.slice(
                      (tablePage - 1) * parseInt(tableDisplayLimit, 10),
                      tablePage * parseInt(tableDisplayLimit, 10)
                    )
                ).map((item) => (
                  <tr key={item.afdeling_id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {item.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {item.total} orang
                    </td>
                    <td className="py-2.5 px-3 font-mono text-emerald-700 font-medium">
                      {item.hadir} orang
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium text-slate-800 w-12">
                          {item.achievement.toFixed(1)}%
                        </span>
                        <div className="w-24 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.achievement >= 95 ? 'bg-emerald-600' : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, item.achievement)}%` }}
                          ></div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {item.achievement >= 95 ? (
                        <span className="text-[11px] text-emerald-700 font-medium">Tercapai</span>
                      ) : (
                        <span className="text-[11px] text-amber-700 font-medium">Di Bawah Target</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination controls if tableDisplayLimit is not ALL */}
        {tableDisplayLimit !== 'ALL' && afdelingRankings.length > parseInt(tableDisplayLimit, 10) && (
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
            <span>
              Halaman {tablePage} dari {Math.ceil(afdelingRankings.length / parseInt(tableDisplayLimit, 10))}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={tablePage === 1}
                onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={tablePage >= Math.ceil(afdelingRankings.length / parseInt(tableDisplayLimit, 10))}
                onClick={() => setTablePage((p) => p + 1)}
                className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded disabled:opacity-40 cursor-pointer"
              >
                Selanjutnya
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
