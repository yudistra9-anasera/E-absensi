import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Search,
  RotateCcw,
  Plus,
  Download,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Building2,
  ShieldAlert,
  Edit3,
  Calendar,
  X,
  User,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { Employee, AttendanceRecord } from '../api/types';
import {
  LetterRecord,
  letterStorage,
  LetterType,
  formatFullLetterNumber,
  getIndonesianDateStr,
  getNextWorkingDay,
  getRomanMonth,
  getYear,
} from '../services/letterService';
import {
  evaluateEmployeeMangkir,
  MangkirStreakEvaluation,
} from '../services/mangkirRules';
import { autoLetterService } from '../services/autoLetterService';
import { generateLetterPdf } from '../services/letterPdfGenerator';

export const SuratView: React.FC = () => {
  const { user, isAdmin, permittedAfdelings, selectedAfdeling, setSelectedAfdeling, canAccessAfdeling } =
    useAuth();

  const [activeAfdeling, setActiveAfdeling] = useState<string>(() => {
    if (selectedAfdeling && selectedAfdeling !== '') return selectedAfdeling;
    return isAdmin ? '' : permittedAfdelings.length > 0 ? permittedAfdelings[0].id : '';
  });

  const [letters, setLetters] = useState<LetterRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [isAutoEvaluating, setIsAutoEvaluating] = useState<boolean>(false);
  const [autoSummaryMessage, setAutoSummaryMessage] = useState<string>('');

  // Candidate generation modal state
  const [showGenerateModal, setShowGenerateModal] = useState<boolean>(false);
  const [evaluations, setEvaluations] = useState<MangkirStreakEvaluation[]>([]);
  const [loadingEvaluations, setLoadingEvaluations] = useState<boolean>(false);
  const [selectedEvaluation, setSelectedEvaluation] = useState<MangkirStreakEvaluation | null>(null);

  // Form input state for generating new letter
  const [targetLetterType, setTargetLetterType] = useState<LetterType>('SP1');
  const [manualPrefixInput, setManualPrefixInput] = useState<string>('');
  const [letterDateInput, setLetterDateInput] = useState<string>(new Date().toISOString().split('T')[0]);
  const [returnDateInput, setReturnDateInput] = useState<string>('');
  const [validationError, setValidationError] = useState<string>('');
  const [successNotification, setSuccessNotification] = useState<string>('');

  // Number editing modal
  const [editingLetter, setEditingLetter] = useState<LetterRecord | null>(null);
  const [editPrefixValue, setEditPrefixValue] = useState<string>('');

  // Load saved letters from server backend
  const loadSavedLetters = async () => {
    setLoading(true);
    try {
      const all = await letterStorage.fetchServerLetters(activeAfdeling || undefined);
      // Filter by authorized afdelings if KRANI
      if (!isAdmin) {
        const allowed = new Set(permittedAfdelings.map((a) => a.id));
        setLetters(all.filter((l) => allowed.has(l.afdeling_id)));
      } else {
        setLetters(all);
      }
    } finally {
      setLoading(false);
    }
  };

  // Run automated evaluation and letter creation based on attendance records
  const runAutoEvaluationWorkflow = async () => {
    setIsAutoEvaluating(true);
    try {
      const empRes = await apiClient.getEmployees(activeAfdeling || undefined);
      if (empRes.status !== 'success' || !empRes.data) {
        return;
      }

      const activeEmployees = empRes.data.filter((e) => Boolean(e.active));

      const datesToFetch: string[] = [];
      const now = new Date();
      for (let i = 0; i < 14; i++) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        if (d.getDay() !== 0) {
          datesToFetch.push(d.toISOString().split('T')[0]);
        }
      }

      const attendanceBatch: AttendanceRecord[] = [];
      await Promise.all(
        datesToFetch.slice(0, 7).map(async (d) => {
          try {
            const attRes = await apiClient.getAttendance(d, activeAfdeling || undefined);
            if (attRes.status === 'success' && attRes.data) {
              attendanceBatch.push(...attRes.data);
            }
          } catch {
            // ignore
          }
        })
      );

      const summary = await autoLetterService.runAutoEvaluation(activeEmployees, attendanceBatch, user);
      if (summary.newLettersCreated > 0) {
        setAutoSummaryMessage(`Evaluasi otomatis selesai: ${summary.newLettersCreated} surat baru berhasil dibuat.`);
        setTimeout(() => setAutoSummaryMessage(''), 8000);
      }
      loadSavedLetters();
    } catch {
      // ignore
    } finally {
      setIsAutoEvaluating(false);
    }
  };

  useEffect(() => {
    loadSavedLetters();
    runAutoEvaluationWorkflow();
  }, [isAdmin, permittedAfdelings, activeAfdeling]);

  // Load employee evaluations from backend for candidate generation
  const loadCandidates = async () => {
    setLoadingEvaluations(true);
    setValidationError('');
    try {
      const empRes = await apiClient.getEmployees(activeAfdeling || undefined);
      if (empRes.status !== 'success' || !empRes.data) {
        throw new Error(empRes.message || 'Gagal memuat master data karyawan.');
      }

      const activeEmployees = empRes.data.filter((e) => Boolean(e.active));

      // Fetch sample attendance records to evaluate streaks
      const datesToFetch: string[] = [];
      const now = new Date();
      for (let i = 0; i < 14; i++) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        if (d.getDay() !== 0) { // working day only
          datesToFetch.push(d.toISOString().split('T')[0]);
        }
      }

      const attendanceBatch: AttendanceRecord[] = [];
      await Promise.all(
        datesToFetch.slice(0, 7).map(async (d) => {
          try {
            const attRes = await apiClient.getAttendance(d, activeAfdeling || undefined);
            if (attRes.status === 'success' && attRes.data) {
              attendanceBatch.push(...attRes.data);
            }
          } catch {
            // ignore
          }
        })
      );

      // Evaluate each employee
      const evals: MangkirStreakEvaluation[] = [];
      for (const emp of activeEmployees) {
        // Only evaluate employees with mangkir recorded or streak
        if (Number(emp.mangkir_count || 0) > 0 || attendanceBatch.some((r) => r.employee_id === emp.employee_code && r.status === 'M')) {
          const res = evaluateEmployeeMangkir(emp, attendanceBatch);
          if (res.hasQualifyingStreak) {
            evals.push(res);
          }
        }
      }

      setEvaluations(evals);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Gagal memuat data evaluasi');
    } finally {
      setLoadingEvaluations(false);
    }
  };

  // Helper to determine exact qualifying date based on target letter type
  const getTriggerDateForStage = (ev: MangkirStreakEvaluation, stage: LetterType): string => {
    if (stage === 'SP1' && ev.qualifyingDates && ev.qualifyingDates.length >= 2) {
      return ev.qualifyingDates[1]; // Hari mangkir ke-2
    }
    if (stage === 'SP2' && ev.qualifyingDates && ev.qualifyingDates.length >= 4) {
      return ev.qualifyingDates[3]; // Hari mangkir ke-4
    }
    if (stage === 'PHK' && ev.qualifyingDates && ev.qualifyingDates.length >= 5) {
      return ev.qualifyingDates[4]; // Hari mangkir ke-5 (tanggal surat = tanggal efektif)
    }
    return ev.endDate || new Date().toISOString().split('T')[0];
  };

  // When candidate is selected in modal
  const handleSelectCandidate = (ev: MangkirStreakEvaluation) => {
    setSelectedEvaluation(ev);
    const targetType: LetterType = ev.recommendedStage === 'PHK' ? 'PHK' : ev.recommendedStage === 'SP2' ? 'SP2' : 'SP1';
    setTargetLetterType(targetType);

    const defaultDate = getTriggerDateForStage(ev, targetType);
    setLetterDateInput(defaultDate);
    setReturnDateInput(getNextWorkingDay(defaultDate));
    setManualPrefixInput('');
  };

  const handleStageChange = (newStage: LetterType) => {
    setTargetLetterType(newStage);
    if (selectedEvaluation) {
      const newTriggerDate = getTriggerDateForStage(selectedEvaluation, newStage);
      setLetterDateInput(newTriggerDate);
      setReturnDateInput(getNextWorkingDay(newTriggerDate));
    }
  };

  // Submit and create new Letter
  const handleCreateLetter = () => {
    if (!selectedEvaluation) {
      setValidationError('Pilih karyawan yang memenuhi kriteria terlebih dahulu.');
      return;
    }
    if (!user) {
      setValidationError('Sesi login berakhir.');
      return;
    }

    const ev = selectedEvaluation;
    const emp = ev.employee;

    // Strict validation of previous references
    if (targetLetterType === 'SP2') {
      if (!ev.existingSP1 || !ev.existingSP1.is_number_complete) {
        setValidationError('Surat Panggilan II tidak dapat diterbitkan sebelum Surat Panggilan I memiliki nomor manual yang lengkap dan sah.');
        return;
      }
    }

    if (targetLetterType === 'PHK') {
      if (!ev.existingSP1 || !ev.existingSP1.is_number_complete) {
        setValidationError('Surat Diskualifikasi membutuhkan referensi Surat Panggilan I yang sah.');
        return;
      }
      if (!ev.existingSP2 || !ev.existingSP2.is_number_complete) {
        setValidationError('Surat Diskualifikasi membutuhkan referensi Surat Panggilan II yang sah.');
        return;
      }
    }

    // Check duplicate in same stage
    const existing = letterStorage.getLettersByEmployee(emp.employee_code);
    if (existing.some((l) => l.letter_type === targetLetterType)) {
      setValidationError(`Surat ${targetLetterType} untuk karyawan ini sudah pernah diterbitkan.`);
      return;
    }

    const { fullNumber, isComplete } = formatFullLetterNumber(manualPrefixInput, letterDateInput);

    const mangkirRange = ev.startDate && ev.endDate
      ? `${getIndonesianDateStr(ev.startDate)} s/d ${getIndonesianDateStr(ev.endDate)}`
      : `${ev.totalConsecutiveDays} hari kerja berturut-turut`;

    const newLetter: LetterRecord = {
      id: `LTR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      letter_type: targetLetterType,
      manual_prefix: manualPrefixInput.trim(),
      letter_number: fullNumber,
      is_number_complete: isComplete,
      letter_date: letterDateInput,
      roman_month: getRomanMonth(letterDateInput),
      year: getYear(letterDateInput),
      employee_id: emp.employee_code,
      employee_name: emp.employee_name,
      afdeling_id: emp.afdeling_id,
      job_code: emp.job_code || '-',
      mangkir_count: ev.totalConsecutiveDays,
      mangkir_dates: ev.qualifyingDates,
      mangkir_date_range_str: mangkirRange,
      return_to_work_date: returnDateInput || getNextWorkingDay(letterDateInput),
      effective_phk_date: targetLetterType === 'PHK' ? letterDateInput : undefined,
      sp1_reference_number: ev.existingSP1?.letter_number,
      sp1_reference_date: ev.existingSP1?.letter_date,
      sp2_reference_number: ev.existingSP2?.letter_number,
      sp2_reference_date: ev.existingSP2?.letter_date,
      created_by: user.id,
      created_by_name: user.full_name,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      status: isComplete ? 'FINAL' : 'WAITING_NUMBER',
    };

    letterStorage.saveLetter(newLetter);
    setSuccessNotification(`Berhasil menerbitkan arsip ${targetLetterType} untuk ${emp.employee_name}.`);
    setTimeout(() => setSuccessNotification(''), 6000);

    // Reset modal
    setShowGenerateModal(false);
    setSelectedEvaluation(null);
    setManualPrefixInput('');
    loadSavedLetters();
  };

  // Update manual prefix
  const handleSaveManualPrefix = async () => {
    if (!editingLetter || !user) return;
    const updated = await letterStorage.updateManualPrefix(editingLetter.id, editPrefixValue, user.full_name);
    if (updated) {
      setSuccessNotification(`Nomor surat berhasil diperbarui: ${updated.letter_number}`);
      setTimeout(() => setSuccessNotification(''), 5000);
      setEditingLetter(null);
      loadSavedLetters();
    }
  };

  // Download PDF
  const handleDownloadPdf = (letter: LetterRecord) => {
    const doc = generateLetterPdf(letter);
    const filename = `${letter.letter_type}_${letter.employee_name.replace(/\s+/g, '_')}_${letter.letter_date}.pdf`;
    doc.save(filename);
  };

  // Filtered letters list
  const filteredLetters = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return letters.filter((l) => {
      if (activeAfdeling && l.afdeling_id !== activeAfdeling) return false;
      if (filterType !== 'ALL' && l.letter_type !== filterType) return false;
      if (q) {
        const matchName = l.employee_name.toLowerCase().includes(q);
        const matchCode = l.employee_id.toLowerCase().includes(q);
        const matchNum = l.letter_number.toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchNum) return false;
      }
      return true;
    });
  }, [letters, activeAfdeling, filterType, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-800 tracking-tight">
                Surat Peringatan & Diskualifikasi Mangkir
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <FileText className="w-3 h-3" />
                Template Resmi PT EBL
              </span>
              {isAutoEvaluating && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 animate-pulse">
                  <Clock className="w-3 h-3" />
                  Mengevaluasi Otomatis...
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Evaluasi otomatis & penerbitan resmi Surat Panggilan I (2 Alpa), Surat Panggilan II (4 Alpa), dan Surat Diskualifikasi/PHK (5 Alpa). Format nomor: <code className="font-mono text-slate-700">...../EBL-EST/INT/[ROMAWI]/[TAHUN]</code>.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                loadSavedLetters();
                runAutoEvaluationWorkflow();
              }}
              disabled={isAutoEvaluating}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors cursor-pointer shadow-2xs"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loading || isAutoEvaluating ? 'animate-spin' : ''}`} />
              {isAutoEvaluating ? 'Mengevaluasi...' : 'Evaluasi & Muat Ulang'}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowGenerateModal(true);
                loadCandidates();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Terbitkan Surat Baru
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {/* Afdeling */}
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

          {/* Filter Jenis Surat */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Jenis Surat
            </label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="ALL">Semua Jenis Surat</option>
              <option value="SP1">Surat Panggilan Pertama (SP1)</option>
              <option value="SP2">Surat Panggilan Kedua (SP2)</option>
              <option value="PHK">Surat Diskualifikasi / PHK</option>
            </select>
          </div>

          {/* Pencarian */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Cari Karyawan / No. Surat
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Nama, NIK, atau nomor surat..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {autoSummaryMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-md text-xs flex items-center gap-2.5 shadow-2xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{autoSummaryMessage}</span>
        </div>
      )}

      {successNotification && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-md text-xs flex items-center gap-2.5 shadow-2xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{successNotification}</span>
        </div>
      )}

      {/* Main Table: Arsip Surat */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Arsip Dokumen Surat Terbit
            </span>
            <span className="text-xs text-slate-500">
              ({filteredLetters.length} dokumen)
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Penyimpanan terverifikasi · Siap unduh PDF resmi
          </span>
        </div>

        {filteredLetters.length === 0 ? (
          <div className="py-16 text-center text-slate-500 space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">Belum Ada Surat yang Diterbitkan</p>
            <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
              Surat panggilan atau diskualifikasi diterbitkan melalui tombol <strong>Terbitkan Surat Baru</strong> setelah karyawan memenuhi batas minimal hari mangkir Senin–Sabtu.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/70 text-slate-600 text-[11px] font-semibold border-b border-slate-200">
                  <th className="py-2.5 px-3 w-12 text-center">No</th>
                  <th className="py-2.5 px-3 w-28 text-center">Jenis</th>
                  <th className="py-2.5 px-3 min-w-[220px]">Nomor Surat Resmi</th>
                  <th className="py-2.5 px-3 min-w-[180px]">Nama Karyawan</th>
                  <th className="py-2.5 px-3 w-24">Afdeling</th>
                  <th className="py-2.5 px-3 w-28">Tanggal Surat</th>
                  <th className="py-2.5 px-3 w-32 text-center">Status Nomor</th>
                  <th className="py-2.5 px-3 w-36 text-center">Aksi Dokumen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLetters.map((l, idx) => (
                  <tr key={l.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          l.letter_type === 'PHK'
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : l.letter_type === 'SP2'
                            ? 'bg-orange-100 text-orange-800 border border-orange-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {l.letter_type === 'PHK' ? 'DISKUALIFIKASI' : l.letter_type}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono font-medium text-slate-800 text-[11px]">
                      {l.letter_number}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-800">{l.employee_name}</div>
                      <div className="text-[10px] text-slate-400">NIK: {l.employee_id} • {l.job_code}</div>
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-700">
                      Afd {l.afdeling_id}
                    </td>
                    <td className="py-2 px-3 text-slate-600 text-[11px]">
                      {getIndonesianDateStr(l.letter_date)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {l.is_number_complete ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Lengkap ({l.manual_prefix})
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLetter(l);
                            setEditPrefixValue(l.manual_prefix || '');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-300 hover:bg-amber-100 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Isi Nomor Manual
                        </button>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(l)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors cursor-pointer"
                          title="Unduh PDF Resmi"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingLetter(l);
                            setEditPrefixValue(l.manual_prefix || '');
                          }}
                          className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                          title="Ubah Nomor Depan"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Terbitkan Surat Baru */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Penerbitan Surat Peringatan & Diskualifikasi
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Evaluasi riwayat hari mangkir kerja (Senin–Sabtu).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowGenerateModal(false);
                  setSelectedEvaluation(null);
                }}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {validationError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Step 1: Select Qualifying Employee */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 block">
                1. Pilih Karyawan yang Memenuhi Syarat Mangkir:
              </span>

              {loadingEvaluations ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Memeriksa rangkaian absensi karyawan di database...
                </div>
              ) : evaluations.length === 0 ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded text-center text-xs text-slate-500">
                  Tidak ditemukan karyawan dengan akumulasi alpa ≥ 2 hari kerja pada unit ini.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded p-1">
                  {evaluations.map((ev) => {
                    const isSelected = selectedEvaluation?.employee.employee_code === ev.employee.employee_code;
                    return (
                      <div
                        key={ev.employee.employee_code}
                        onClick={() => handleSelectCandidate(ev)}
                        className={`p-2.5 rounded border text-xs cursor-pointer transition-all flex items-center justify-between ${
                          isSelected
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                            : 'bg-white border-slate-150 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div>
                          <div className="font-semibold">{ev.employee.employee_name}</div>
                          <div className="text-[10px] text-slate-500">
                            NIK: {ev.employee.employee_code} • Afd {ev.employee.afdeling_id} • {ev.employee.job_code}
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            {ev.totalConsecutiveDays} Hari Alpa
                          </span>
                          <div className="text-[10px] text-emerald-700 font-medium mt-0.5">
                            Tahap: {ev.recommendedStage === 'NONE' ? 'Selesai' : ev.recommendedStage}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 2: Form Details if employee chosen */}
            {selectedEvaluation && (
              <div className="space-y-3 pt-3 border-t border-slate-100 text-xs">
                <span className="text-xs font-semibold text-slate-700 block">
                  2. Konfigurasi Dokumen Surat Resmi:
                </span>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Jenis Surat
                    </label>
                    <select
                      value={targetLetterType}
                      onChange={(e) => handleStageChange(e.target.value as LetterType)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium"
                    >
                      <option value="SP1">Surat Panggilan I (Ambang 2 Hari Mangkir)</option>
                      <option value="SP2">Surat Panggilan II (Ambang 4 Hari Mangkir)</option>
                      <option value="PHK">Surat Diskualifikasi / PHK (Ambang 5 Hari Mangkir)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Tanggal Surat
                    </label>
                    <input
                      type="date"
                      value={letterDateInput}
                      onChange={(e) => {
                        setLetterDateInput(e.target.value);
                        setReturnDateInput(getNextWorkingDay(e.target.value));
                      }}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium"
                    />
                  </div>
                </div>

                {/* Manual Prefix Input */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Awalan Nomor Surat Manual (Disediakan untuk pengisian manual petugas)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Contoh: 042 (Kosongkan bila nomor agenda belum terbit)"
                      value={manualPrefixInput}
                      onChange={(e) => setManualPrefixInput(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded text-xs"
                    />
                    <span className="font-mono text-slate-500 text-xs bg-slate-100 px-2 py-1.5 rounded border border-slate-200">
                      /EBL-EST/INT/{getRomanMonth(letterDateInput)}/{getYear(letterDateInput)}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    * Format resmi perusahaan: <code>...../EBL-EST/INT/[ROMAWI]/[TAHUN]</code>. Jika belum diisi, nomor berstatus "Menunggu Nomor Manual".
                  </p>
                </div>

                {/* Return to work date for SP1 & SP2 */}
                {targetLetterType !== 'PHK' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Jadwal Masuk Kembali Bekerja (Hari Kerja Berikutnya)
                    </label>
                    <input
                      type="date"
                      value={returnDateInput}
                      onChange={(e) => setReturnDateInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium"
                    />
                  </div>
                )}

                {/* Predecessor Info */}
                {targetLetterType === 'SP2' && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900">
                    <strong>Referensi SP1:</strong> No.{' '}
                    <code>{selectedEvaluation.existingSP1?.letter_number || '(Belum tersedia)'}</code>{' '}
                    tertanggal{' '}
                    {selectedEvaluation.existingSP1
                      ? getIndonesianDateStr(selectedEvaluation.existingSP1.letter_date)
                      : '-'}
                  </div>
                )}

                {targetLetterType === 'PHK' && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 space-y-1">
                    <div>
                      <strong>Referensi SP1:</strong> No.{' '}
                      <code>{selectedEvaluation.existingSP1?.letter_number || '(Belum tersedia)'}</code>
                    </div>
                    <div>
                      <strong>Referensi SP2:</strong> No.{' '}
                      <code>{selectedEvaluation.existingSP2?.letter_number || '(Belum tersedia)'}</code>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowGenerateModal(false);
                  setSelectedEvaluation(null);
                }}
                className="px-4 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={handleCreateLetter}
                disabled={!selectedEvaluation}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded cursor-pointer shadow-xs"
              >
                Terbitkan & Simpan Dokumen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Manual Prefix */}
      {editingLetter && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-800">
                Lengkapi Nomor Manual Surat
              </h3>
              <button
                type="button"
                onClick={() => setEditingLetter(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-600 text-xs">
                Masukkan nomor urut agenda resmi untuk surat{' '}
                <strong>{editingLetter.letter_type}</strong> karyawan{' '}
                <strong>{editingLetter.employee_name}</strong>.
              </p>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Nomor Urut Depan
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Contoh: 042"
                    value={editPrefixValue}
                    onChange={(e) => setEditPrefixValue(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded text-xs font-bold"
                  />
                  <span className="font-mono text-slate-500 text-xs bg-slate-100 px-2 py-1.5 rounded border border-slate-200">
                    /EBL-EST/INT/{editingLetter.roman_month}/{editingLetter.year}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLetter(null)}
                className="px-3.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveManualPrefix}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer"
              >
                Simpan Nomor Final
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
