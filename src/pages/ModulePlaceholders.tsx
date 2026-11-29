import React, { useEffect, useState } from 'react';
import {
  FileText,
  Search,
  AlertTriangle,
  Settings as SettingsIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { Employee } from '../api/types';

export const SuratView: React.FC = () => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Surat Peringatan & Sanksi</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Arsip penomoran surat panggilan SP1, SP2, dan Diskualifikasi (PHK/SP3)
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono">Tabel: letters</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2 shadow-2xs">
        <FileText className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-800">
          Belum Ada Surat Terbit di Database
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Tabel <code className="font-mono text-slate-700 font-medium">letters</code> pada database live saat ini masih kosong (0 record). Surat yang diterbitkan otomatis akan terarsip dengan format nomor resmi:
        </p>
        <div className="inline-block px-3 py-1 bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 rounded">
          ...../EBL-EST/INT/[ROMAWI]/[TAHUN]
        </div>
      </div>
    </div>
  );
};

export const DataKaryawanView: React.FC = () => {
  const { selectedAfdeling } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');

  useEffect(() => {
    const fetchEmps = async () => {
      setLoading(true);
      try {
        const res = await apiClient.getEmployees(selectedAfdeling || undefined);
        if (res.status === 'success' && res.data) {
          setEmployees(res.data);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    fetchEmps();
  }, [selectedAfdeling]);

  const filtered = employees.filter((e) => {
    const q = search.toLowerCase();
    return (
      (e.employee_name && e.employee_name.toLowerCase().includes(q)) ||
      (e.employee_code && e.employee_code.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Master Data Karyawan</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar tenaga kerja aktif (active = 1) · Baseline 1.739 Karyawan
          </p>
        </div>

        <div className="relative min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIK atau Nama..."
            className="w-full border border-slate-200 rounded pl-7 pr-3 py-1 bg-white text-slate-800 text-xs focus:outline-hidden"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="p-3 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Menampilkan {filtered.length} dari {employees.length} tenaga kerja</span>
          <span>Afdeling: {selectedAfdeling ? selectedAfdeling : 'Semua (29 AFD)'}</span>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold z-10">
              <tr>
                <th className="py-2.5 px-3 w-12 text-center">No</th>
                <th className="py-2.5 px-3">NIK</th>
                <th className="py-2.5 px-3">Nama Karyawan</th>
                <th className="py-2.5 px-3">Afdeling</th>
                <th className="py-2.5 px-3">Jabatan</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Memuat data karyawan...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Tidak ada data karyawan ditemukan.
                  </td>
                </tr>
              ) : (
                filtered.map((emp, idx) => (
                  <tr key={emp.employee_code} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2 px-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono font-medium text-slate-900">{emp.employee_code}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{emp.employee_name}</td>
                    <td className="py-2 px-3 font-mono">{emp.afdeling_id}</td>
                    <td className="py-2 px-3 text-slate-600">{emp.job_code || '-'}</td>
                    <td className="py-2 px-3">
                      <span className="text-[11px] text-emerald-700 font-medium">Aktif</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const MonitoringMangkirView: React.FC = () => {
  return (
    <div className="space-y-4">
      <div className="pb-2 border-b border-slate-200">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Monitoring Mangkir</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Modul deteksi dini akumulasi alpa karyawan (Terkunci untuk Phase D)
        </p>
      </div>
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2 shadow-2xs">
        <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-800">Modul Monitoring Mangkir (Phase D)</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Fitur ini dijadwalkan pada roadmap implementasi berikutnya. Seluruh logika data mangkir saat ini sudah terintegrasi pada Dashboard dan Rekap Absensi.
        </p>
      </div>
    </div>
  );
};

export const LaporanView: React.FC = () => {
  return (
    <div className="space-y-4">
      <div className="pb-2 border-b border-slate-200">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Pengaturan Sistem</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Konfigurasi parameter operasional e-Absensi
        </p>
      </div>
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2 shadow-2xs">
        <SettingsIcon className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-800">Pengaturan Administrator</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Pengaturan konfigurasi koneksi dan parameter global sistem e-Absensi.
        </p>
      </div>
    </div>
  );
};
