import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Download,
  AlertCircle,
  CheckCircle2,
  FileCheck,
  ShieldAlert,
  Info,
} from 'lucide-react';

export const DownloadApkView: React.FC = () => {
  const [apkAvailable, setApkAvailable] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(true);
  const [apkFileSize, setApkFileSize] = useState<string>('-');
  const apkFilename = 'e-absensi v1.apk';

  // Check if the APK file is accessible over HTTPS on the hosting / local path
  useEffect(() => {
    const checkApk = async () => {
      try {
        setChecking(true);
        const testUrls = [
          `/${encodeURIComponent(apkFilename)}`,
          `https://dashboard.eabsensiebl.com/${encodeURIComponent(apkFilename)}`,
        ];

        let found = false;
        for (const url of testUrls) {
          try {
            const res = await fetch(url, { method: 'HEAD' });
            if (res.ok) {
              const ct = res.headers.get('content-type') || '';
              const cl = res.headers.get('content-length');
              // Ensure it's not a SPA index.html fallback
              if (!ct.includes('text/html')) {
                found = true;
                if (cl) {
                  const bytes = parseInt(cl, 10);
                  setApkFileSize(`${(bytes / (1024 * 1024)).toFixed(2)} MB`);
                }
                break;
              }
            }
          } catch {
            // Next
          }
        }
        setApkAvailable(found);
      } catch {
        setApkAvailable(false);
      } finally {
        setChecking(false);
      }
    };

    checkApk();
  }, [apkFilename]);

  const handleDownload = () => {
    if (!apkAvailable) return;
    const link = document.createElement('a');
    link.href = `/${encodeURIComponent(apkFilename)}`;
    link.download = apkFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-800 tracking-tight">
                Download Aplikasi Android
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <Smartphone className="w-3 h-3" />
                e-Absensi Mobile
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Aplikasi absensi tenaga kerja resmi PT Etam Bersama Lestari untuk Krani dan Administrator di lapangan.
            </p>
          </div>
        </div>
      </div>

      {/* Main Download Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 shadow-xs space-y-6">
        <div className="flex flex-col md:flex-row items-center gap-6 pb-6 border-b border-slate-100">
          <div className="w-24 h-24 rounded-2xl bg-[#183B2A] flex items-center justify-center p-3 flex-shrink-0 shadow-md">
            <img
              src="/samples/e-absensi.app.icon.png"
              alt="e-Absensi App Icon"
              className="w-full h-full object-contain"
            />
          </div>

          <div className="space-y-1.5 text-center md:text-left flex-1">
            <h2 className="text-base font-bold text-slate-900">
              e-Absensi Mobile (Android)
            </h2>
            <p className="text-xs text-slate-500">
              Aplikasi absensi karyawan untuk Krani dan Admin · Terkoneksi ke backend live Rumahweb
            </p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2 text-[11px] text-slate-600">
              <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                Target File: <code className="font-mono">{apkFilename}</code>
              </span>
              <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                Versi: <strong>v1.0 (Build 1)</strong>
              </span>
              <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">
                Ukuran File: <strong>{apkFileSize}</strong>
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!apkAvailable}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-md font-semibold text-xs shadow-sm transition-all cursor-pointer ${
                apkAvailable
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Download className="w-4 h-4" />
              <span>{apkAvailable ? 'Unduh Aplikasi Android' : 'File APK belum tersedia'}</span>
            </button>
            <span className="text-[10px] text-slate-400">
              {apkAvailable ? 'Format: Android APK Package (.apk)' : 'Menunggu unggahan file ke server'}
            </span>
          </div>
        </div>

        {/* Status Notification if APK is not in workspace */}
        {!apkAvailable && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-amber-800">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-600" />
              <span>Instruksi Penempatan File APK di Hosting Rumahweb</span>
            </div>
            <p className="text-[11px] text-amber-800">
              File <code className="font-mono font-bold">e-absensi v1.apk</code> belum terdeteksi di root direktori hosting <code className="font-mono">dashboard.eabsensiebl.com</code>. Sesuai instruksi keamanan, tombol unduh dinonaktifkan sementara dan tidak menghasilkan file palsu.
            </p>
            <div className="bg-white/80 p-3 rounded border border-amber-300/60 font-mono text-[11px] text-slate-700 space-y-1">
              <div>1. Buka <strong>cPanel File Manager</strong> di Rumahweb.</div>
              <div>2. Masuk ke folder: <code>/home/eabp2915/public_html/dashboard.eabsensiebl.com</code></div>
              <div>3. Unggah file <code>e-absensi v1.apk</code> langsung ke folder tersebut.</div>
              <div>4. Tombol unduh di atas akan otomatis aktif dan mengunduh berkas APK asli.</div>
            </div>
          </div>
        )}

        {/* Security Audit & Information Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2">
          {/* Card: Petunjuk Instalasi */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <FileCheck className="w-4 h-4 text-emerald-700" />
              <span>Petunjuk Instalasi di HP Android</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-600">
              <li>Unduh berkas <code className="font-mono text-slate-700">e-absensi v1.apk</code> ke HP Android Anda.</li>
              <li>Buka file dari notifikasi atau folder <strong>Download</strong>.</li>
              <li>Jika muncul peringatan keamanan, izinkan <em>"Install unknown apps / Sumber tidak dikenal"</em> untuk peramban Anda.</li>
              <li>Pilih <strong>Install</strong> dan tunggu hingga selesai.</li>
              <li>Buka aplikasi e-Absensi dan login menggunakan kredensial resmi Krani/Admin.</li>
            </ol>
          </div>

          {/* Card: Hasil Audit Keamanan APK */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>Laporan Audit Keamanan & Privasi APK</span>
            </div>
            <div className="text-[11px] text-slate-600 space-y-1.5">
              <p>
                <strong>Catatan Arsitektur Android:</strong> Aplikasi APK Android menggunakan database backend live yang sama: <code className="font-mono text-emerald-800">https://eabsensiebl.com/api/api.php</code>.
              </p>
              <div className="p-2.5 bg-white border border-slate-200 rounded space-y-1 text-[10px] text-slate-500">
                <div>• Master data karyawan dan pic_afdeling diambil secara dinamis via API backend setelah otentikasi.</div>
                <div>• Tidak ada kredensial database MySQL atau private key tertanam di dalam APK client.</div>
                <div>• Sesi login diverifikasi secara server-side melalui hashing password di server Rumahweb.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
