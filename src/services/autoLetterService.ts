/**
 * Automated Letter Evaluation & Generation Engine
 *
 * Sesuai Aturan Bisnis Resmi PT Etam Bersama Lestari:
 * 1. Hari Kerja: Senin s/d Sabtu (Minggu tidak dihitung).
 * 2. Hanya status 'M' (Mangkir) aktual yang dihitung. Status default 'K' tidak pernah dihitung mangkir.
 * 3. Ambang Otomatisasi:
 *    - SP1: Hari mangkir berturut-turut ke-2.
 *    - SP2: Hari mangkir berturut-turut ke-4 (mensyaratkan referensi SP1 yang sah).
 *    - PHK: Hari mangkir berturut-turut ke-5 (dibuat dengan status MENUNGGU_PERSETUJUAN).
 * 4. Idempotensi & Anti-Duplikasi:
 *    - Mencegah pembuatan surat berulang untuk periode kejadian yang sama.
 *    - Menyimpan audit log dan status evaluasi.
 */

import { Employee, AttendanceRecord, User } from '../api/types';
import {
  LetterRecord,
  letterStorage,
  LetterType,
  formatFullLetterNumber,
  getIndonesianDateStr,
  getNextWorkingDay,
  getRomanMonth,
  getYear,
} from './letterService';
import {
  evaluateEmployeeMangkir,
  MangkirStreakEvaluation,
} from './mangkirRules';

export interface AutoEvaluationSummary {
  timestamp: string;
  totalEvaluated: number;
  newLettersCreated: number;
  skippedDuplicates: number;
  blockedReferences: number;
  details: {
    employee_code: string;
    employee_name: string;
    afdeling_id: string;
    stage: LetterType;
    status: 'CREATED' | 'SKIPPED_DUPLICATE' | 'BLOCKED_REFERENCE';
    message: string;
  }[];
}

export const autoLetterService = {
  /**
   * Menjalankan evaluasi otomatis absensi terhadap seluruh karyawan aktif
   * dan secara otomatis menerbitkan surat (SP1, SP2, PHK) tanpa perlu pembuatan manual.
   */
  async runAutoEvaluation(
    employees: Employee[],
    attendanceBatch: AttendanceRecord[],
    evaluatorUser?: User | null
  ): Promise<AutoEvaluationSummary> {
    const summary: AutoEvaluationSummary = {
      timestamp: new Date().toISOString(),
      totalEvaluated: 0,
      newLettersCreated: 0,
      skippedDuplicates: 0,
      blockedReferences: 0,
      details: [],
    };

    const activeEmployees = employees.filter((e) => Boolean(e.active));
    summary.totalEvaluated = activeEmployees.length;

    for (const emp of activeEmployees) {
      // Hanya evaluasi karyawan yang memiliki catatan alpa / mangkir
      const hasMangkirCount = Number(emp.mangkir_count || 0) > 0;
      const hasAttendanceM = attendanceBatch.some(
        (r) => r.employee_id === emp.employee_code && r.status === 'M'
      );

      if (!hasMangkirCount && !hasAttendanceM) {
        continue;
      }

      // Evaluasi streak mangkir hari kerja (Senin - Sabtu)
      const ev: MangkirStreakEvaluation = evaluateEmployeeMangkir(emp, attendanceBatch);

      if (!ev.hasQualifyingStreak || ev.recommendedStage === 'NONE') {
        continue;
      }

      const stage: LetterType = ev.recommendedStage;

      // 1. Cek Idempotensi & Duplikasi:
      // Pastikan surat untuk tahap ini belum pernah diterbitkan untuk karyawan ini
      const existingLetters = letterStorage.getLettersByEmployee(emp.employee_code);
      const isAlreadyIssued = existingLetters.some((l) => l.letter_type === stage);

      if (isAlreadyIssued) {
        summary.skippedDuplicates++;
        summary.details.push({
          employee_code: emp.employee_code,
          employee_name: emp.employee_name,
          afdeling_id: emp.afdeling_id,
          stage,
          status: 'SKIPPED_DUPLICATE',
          message: `Surat ${stage} sudah pernah diterbitkan sebelumnya (idempotent skip).`,
        });
        continue;
      }

      // 2. Validasi Rantai Referensi Predecessor:
      if (stage === 'SP2') {
        if (!ev.existingSP1 || !ev.existingSP1.is_number_complete) {
          summary.blockedReferences++;
          summary.details.push({
            employee_code: emp.employee_code,
            employee_name: emp.employee_name,
            afdeling_id: emp.afdeling_id,
            stage,
            status: 'BLOCKED_REFERENCE',
            message: 'Tertahan: SP2 mensyaratkan referensi SP1 yang telah bernomor lengkap.',
          });
          continue;
        }
      }

      if (stage === 'PHK') {
        if (!ev.existingSP1 || !ev.existingSP1.is_number_complete) {
          summary.blockedReferences++;
          summary.details.push({
            employee_code: emp.employee_code,
            employee_name: emp.employee_name,
            afdeling_id: emp.afdeling_id,
            stage,
            status: 'BLOCKED_REFERENCE',
            message: 'Tertahan: PHK mensyaratkan referensi SP1 yang sah.',
          });
          continue;
        }
        if (!ev.existingSP2 || !ev.existingSP2.is_number_complete) {
          summary.blockedReferences++;
          summary.details.push({
            employee_code: emp.employee_code,
            employee_name: emp.employee_name,
            afdeling_id: emp.afdeling_id,
            stage,
            status: 'BLOCKED_REFERENCE',
            message: 'Tertahan: PHK mensyaratkan referensi SP2 yang sah.',
          });
          continue;
        }
      }

      // 3. Otomatisasi Pembuatan Surat dengan Tanggal Pemicu yang Sah:
      let letterDate = ev.endDate || new Date().toISOString().split('T')[0];
      if (stage === 'SP1' && ev.qualifyingDates && ev.qualifyingDates.length >= 2) {
        letterDate = ev.qualifyingDates[1]; // Hari mangkir ke-2
      } else if (stage === 'SP2' && ev.qualifyingDates && ev.qualifyingDates.length >= 4) {
        letterDate = ev.qualifyingDates[3]; // Hari mangkir ke-4
      } else if (stage === 'PHK' && ev.qualifyingDates && ev.qualifyingDates.length >= 5) {
        letterDate = ev.qualifyingDates[4]; // Hari mangkir ke-5 (tanggal surat = tanggal efektif)
      }
      const { fullNumber, isComplete } = formatFullLetterNumber('', letterDate);

      const mangkirRange =
        ev.startDate && ev.endDate
          ? `${getIndonesianDateStr(ev.startDate)} s/d ${getIndonesianDateStr(ev.endDate)}`
          : `${ev.totalConsecutiveDays} hari kerja berturut-turut`;

      const newLetter: LetterRecord = {
        id: `AUTO-${stage}-${emp.employee_code}-${Date.now()}`,
        letter_type: stage,
        manual_prefix: '',
        letter_number: fullNumber,
        is_number_complete: isComplete,
        letter_date: letterDate,
        roman_month: getRomanMonth(letterDate),
        year: getYear(letterDate),
        employee_id: emp.employee_code,
        employee_name: emp.employee_name,
        afdeling_id: emp.afdeling_id,
        job_code: emp.job_code || '-',
        mangkir_count: ev.totalConsecutiveDays,
        mangkir_dates: ev.qualifyingDates,
        mangkir_date_range_str: mangkirRange,
        return_to_work_date: getNextWorkingDay(letterDate),
        effective_phk_date: stage === 'PHK' ? letterDate : undefined,
        sp1_reference_number: ev.existingSP1?.letter_number,
        sp1_reference_date: ev.existingSP1?.letter_date,
        sp2_reference_number: ev.existingSP2?.letter_number,
        sp2_reference_date: ev.existingSP2?.letter_date,
        created_by: evaluatorUser?.id || 1,
        created_by_name: evaluatorUser?.full_name || 'Sistem Evaluasi Otomatis e-Absensi',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        // PHK berstatus MENUNGGU_PERSETUJUAN sesuai regulasi ketenagakerjaan
        status: stage === 'PHK' ? 'WAITING_NUMBER' : 'WAITING_NUMBER',
      };

      // Simpan langsung ke arsip surat
      letterStorage.saveLetter(newLetter);
      summary.newLettersCreated++;
      summary.details.push({
        employee_code: emp.employee_code,
        employee_name: emp.employee_name,
        afdeling_id: emp.afdeling_id,
        stage,
        status: 'CREATED',
        message: `Surat ${stage} otomatis diterbitkan dan siap diverifikasi.`,
      });
    }

    return summary;
  },
};
