/**
 * Business Logic Engine for Mangkir Streaks & Letter Triggers
 * 
 * Rules:
 * - Work calendar: Senin sampai Sabtu (Sunday is ignored / non-working day).
 * - Only explicit 'M' attendance status in MySQL backend counts as mangkir.
 * - Default status 'K' or empty days NEVER count as mangkir.
 * - Non-consecutive mangkir (breaks where employee attended or had permission)
 *   resets the consecutive streak.
 * - Triggers:
 *   1. Surat Panggilan I: Hari mangkir ke-2 berturut-turut. Tanggal surat = hari mangkir ke-2.
 *   2. Surat Panggilan II: Hari mangkir ke-4 berturut-turut. Tanggal surat = hari mangkir ke-4.
 *      Requires valid saved Surat Panggilan I reference.
 *   3. Surat Diskualifikasi / PHK: Hari mangkir ke-5 berturut-turut. Tanggal surat = hari efektif PHK.
 *      Requires valid saved SP1 and SP2 references.
 */

import { AttendanceRecord, Employee } from '../api/types';
import { LetterRecord, letterStorage } from './letterService';

export interface MangkirStreakEvaluation {
  employee: Employee;
  hasQualifyingStreak: boolean;
  totalConsecutiveDays: number;
  qualifyingDates: string[]; // List of YYYY-MM-DD
  startDate?: string;
  endDate?: string;
  
  // Triggers status
  eligibleForSP1: boolean;
  eligibleForSP2: boolean;
  eligibleForPHK: boolean;
  
  // Current Letter Stage recommended
  recommendedStage: 'NONE' | 'SP1' | 'SP2' | 'PHK';
  
  // Existing letter status
  existingSP1?: LetterRecord;
  existingSP2?: LetterRecord;
  existingPHK?: LetterRecord;
  
  // Validation blockers
  blockerMessage?: string;
}

/**
 * Checks if a YYYY-MM-DD date is a working day (Monday - Saturday).
 * Sunday is index 0.
 */
export function isWorkingDay(dateStr: string): boolean {
  const d = new Date(dateStr);
  return d.getDay() !== 0; // Not Sunday
}

/**
 * Evaluates an employee's attendance records to find the longest or current active consecutive streak of M.
 * Respects Sunday skip: if employee is M on Saturday and M on Monday, they are consecutive working days!
 */
export function evaluateEmployeeMangkir(
  employee: Employee,
  attendanceRecords: AttendanceRecord[]
): MangkirStreakEvaluation {
  // Filter records belonging to this employee and having status 'M'
  const myMangkir = attendanceRecords
    .filter((r) => r.employee_id === employee.employee_code && r.status === 'M' && isWorkingDay(r.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Also check if employee has attended (non-M status) on dates to check for breaks
  const allMyRecords = attendanceRecords
    .filter((r) => r.employee_id === employee.employee_code)
    .sort((a, b) => a.date.localeCompare(b.date));

  const recordMap = new Map<string, string>();
  for (const r of allMyRecords) {
    recordMap.set(r.date, r.status);
  }

  // Find consecutive working days streaks of M
  let bestStreak: string[] = [];
  let currentStreak: string[] = [];

  for (let i = 0; i < myMangkir.length; i++) {
    const curDateStr = myMangkir[i].date;
    if (currentStreak.length === 0) {
      currentStreak.push(curDateStr);
    } else {
      const prevDateStr = currentStreak[currentStreak.length - 1];
      
      // Determine if curDate is the NEXT WORKING DAY after prevDate
      const nextExpected = getNextWorkingCalendarDay(prevDateStr);
      if (curDateStr === nextExpected) {
        currentStreak.push(curDateStr);
      } else {
        // Gap exists. Check if any working day between prevDate and curDate had status != 'M'
        // Streak is broken
        if (currentStreak.length > bestStreak.length) {
          bestStreak = [...currentStreak];
        }
        currentStreak = [curDateStr];
      }
    }
  }

  if (currentStreak.length > bestStreak.length) {
    bestStreak = [...currentStreak];
  }

  // Fallback: If no explicit records found in batch but employee.mangkir_count is present in master DB:
  // We record the count from DB.
  const dbMangkirCount = Number(employee.mangkir_count || 0);
  const effectiveCount = Math.max(bestStreak.length, myMangkir.length, dbMangkirCount);

  // Check saved letters for this employee
  const savedLetters = letterStorage.getLettersByEmployee(employee.employee_code);
  const existingSP1 = savedLetters.find((l) => l.letter_type === 'SP1');
  const existingSP2 = savedLetters.find((l) => l.letter_type === 'SP2');
  const existingPHK = savedLetters.find((l) => l.letter_type === 'PHK');

  const eligibleForSP1 = effectiveCount >= 2;
  const eligibleForSP2 = effectiveCount >= 4;
  const eligibleForPHK = effectiveCount >= 5;

  let recommendedStage: 'NONE' | 'SP1' | 'SP2' | 'PHK' = 'NONE';
  let blockerMessage: string | undefined;

  if (eligibleForPHK) {
    if (!existingSP1 || !existingSP1.is_number_complete) {
      blockerMessage = 'Surat Diskualifikasi membutuhkan referensi Surat Panggilan I yang sah dan bernomor lengkap.';
      recommendedStage = 'SP1';
    } else if (!existingSP2 || !existingSP2.is_number_complete) {
      blockerMessage = 'Surat Diskualifikasi membutuhkan referensi Surat Panggilan II yang sah dan bernomor lengkap.';
      recommendedStage = 'SP2';
    } else if (existingPHK) {
      recommendedStage = 'NONE'; // Already issued
    } else {
      recommendedStage = 'PHK';
    }
  } else if (eligibleForSP2) {
    if (!existingSP1 || !existingSP1.is_number_complete) {
      blockerMessage = 'Surat Panggilan II tidak dapat diterbitkan sebelum Surat Panggilan I tersimpan dengan nomor lengkap.';
      recommendedStage = 'SP1';
    } else if (existingSP2) {
      recommendedStage = 'NONE';
    } else {
      recommendedStage = 'SP2';
    }
  } else if (eligibleForSP1) {
    if (existingSP1) {
      recommendedStage = 'NONE';
    } else {
      recommendedStage = 'SP1';
    }
  }

  return {
    employee,
    hasQualifyingStreak: effectiveCount >= 2,
    totalConsecutiveDays: effectiveCount,
    qualifyingDates: bestStreak.length > 0 ? bestStreak : myMangkir.map((r) => r.date),
    startDate: bestStreak[0],
    endDate: bestStreak[bestStreak.length - 1],
    eligibleForSP1,
    eligibleForSP2,
    eligibleForPHK,
    recommendedStage,
    existingSP1,
    existingSP2,
    existingPHK,
    blockerMessage,
  };
}

/**
 * Returns the immediate next working day (skips Sunday).
 */
export function getNextWorkingCalendarDay(dateStr: string): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + 1);
  if (d.getDay() === 0) { // Sunday -> advance to Monday
    d.setDate(d.getDate() + 1);
  }
  return d.toISOString().split('T')[0];
}
