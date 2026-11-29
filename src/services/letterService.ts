/**
 * Letter (Surat Mangkir) Domain Models & Storage Service
 * Compliant with:
 * 1. Form surat panggilan pertama.pdf
 * 2. Form surat panggilan kedua.pdf
 * 3. Surat Diskualifikasi.pdf
 */

import { Employee, AttendanceRecord } from '../api/types';

export type LetterType = 'SP1' | 'SP2' | 'PHK';

export interface LetterRecord {
  id: string; // generated unique id
  letter_type: LetterType;
  manual_prefix: string; // e.g. "042" (user must fill, cannot be auto-guessed)
  letter_number: string; // final full number e.g. "042/EBL-EST/INT/X/2026" or "...../EBL-EST/INT/X/2026"
  is_number_complete: boolean; // true only when manual_prefix is filled
  letter_date: string; // YYYY-MM-DD (e.g. date of 2nd mangkir, 4th mangkir, or 5th mangkir)
  roman_month: string; // Roman numeral of letter_date month (I - XII)
  year: number; // Year of letter_date
  
  employee_id: string; // employee_code
  employee_name: string;
  afdeling_id: string;
  job_code: string;
  
  // Specific mangkir audit details
  mangkir_count: number;
  mangkir_dates: string[]; // Consecutive working days (Senin - Sabtu, excluding Sunday)
  mangkir_date_range_str: string; // e.g. "08 Oktober 2026 s/d 09 Oktober 2026"
  
  // Action details
  return_to_work_date: string; // e.g. next working day
  effective_phk_date?: string; // For Surat Diskualifikasi
  
  // Predecessor reference chain
  sp1_reference_number?: string;
  sp1_reference_date?: string;
  sp2_reference_number?: string;
  sp2_reference_date?: string;
  
  created_by: number;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  status: 'DRAFT' | 'WAITING_NUMBER' | 'FINAL';
}

const LETTERS_STORAGE_KEY = 'eabsensi_letters_store';

export const ROMAN_MONTHS: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
  11: 'XI',
  12: 'XII',
};

export function getRomanMonth(dateStr: string): string {
  const parts = dateStr.split('-');
  const month = parseInt(parts[1], 10);
  return ROMAN_MONTHS[month] || 'I';
}

export function getYear(dateStr: string): number {
  const parts = dateStr.split('-');
  return parseInt(parts[0], 10);
}

export function formatFullLetterNumber(manualPrefix: string | undefined, dateStr: string): { fullNumber: string; isComplete: boolean } {
  const cleanPrefix = (manualPrefix || '').trim();
  const roman = getRomanMonth(dateStr);
  const year = getYear(dateStr);
  const isComplete = cleanPrefix.length > 0;
  const prefixDisplay = isComplete ? cleanPrefix : '.....';
  return {
    fullNumber: `${prefixDisplay}/EBL-EST/INT/${roman}/${year}`,
    isComplete,
  };
}

export function getIndonesianDateStr(dateStr: string): string {
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const day = parseInt(parts[2], 10);
  const monthIdx = parseInt(parts[1], 10) - 1;
  const year = parts[0];
  return `${day} ${months[monthIdx] || ''} ${year}`;
}

export function getDayNameIndonesian(dateStr: string): string {
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const d = new Date(dateStr);
  return days[d.getDay()] || '';
}

/**
 * Calculate next working day (Senin s/d Sabtu).
 * If date falls on Saturday, next working day is Monday (+2 days, skips Sunday).
 */
export function getNextWorkingDay(dateStr: string): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + 1);
  if (d.getDay() === 0) { // Sunday -> skip to Monday
    d.setDate(d.getDate() + 1);
  }
  return d.toISOString().split('T')[0];
}

/**
 * Storage API for Letters (Server-first with local persistence backup)
 */
export const letterStorage = {
  getLetters(): LetterRecord[] {
    try {
      const data = localStorage.getItem(LETTERS_STORAGE_KEY);
      if (data) {
        return JSON.parse(data);
      }
    } catch {
      // ignore
    }
    return [];
  },

  async fetchServerLetters(afdelingId?: string): Promise<LetterRecord[]> {
    try {
      const res = await (await import('../api/client')).apiClient.getLetters(afdelingId);
      if (res.status === 'success' && Array.isArray(res.data) && res.data.length > 0) {
        // Merge with local records
        const local = this.getLetters();
        const mergedMap = new Map<string, LetterRecord>();
        for (const l of local) mergedMap.set(l.id, l);
        for (const s of res.data) mergedMap.set(s.id, s);
        const mergedList = Array.from(mergedMap.values());
        localStorage.setItem(LETTERS_STORAGE_KEY, JSON.stringify(mergedList));
        return mergedList;
      }
    } catch {
      // fallback to persistent local store
    }
    return this.getLetters();
  },

  getLettersByEmployee(employeeId: string): LetterRecord[] {
    return this.getLetters().filter((l) => l.employee_id === employeeId);
  },

  getLetterById(id: string): LetterRecord | undefined {
    return this.getLetters().find((l) => l.id === id);
  },

  async saveLetter(letter: LetterRecord): Promise<void> {
    const list = this.getLetters();
    const existingIdx = list.findIndex((l) => l.id === letter.id);
    if (existingIdx >= 0) {
      list[existingIdx] = letter;
    } else {
      list.unshift(letter);
    }
    localStorage.setItem(LETTERS_STORAGE_KEY, JSON.stringify(list));

    // Also persist to server backend asynchronously
    try {
      const { apiClient } = await import('../api/client');
      await apiClient.saveLetter(letter);
    } catch {
      // Network tolerance
    }
  },

  async updateManualPrefix(id: string, manualPrefix: string, updatedBy: string): Promise<LetterRecord | null> {
    const list = this.getLetters();
    const item = list.find((l) => l.id === id);
    if (!item) return null;

    const { fullNumber, isComplete } = formatFullLetterNumber(manualPrefix, item.letter_date);
    item.manual_prefix = manualPrefix.trim();
    item.letter_number = fullNumber;
    item.is_number_complete = isComplete;
    item.status = isComplete ? 'FINAL' : 'WAITING_NUMBER';
    item.updated_at = new Date().toISOString();

    localStorage.setItem(LETTERS_STORAGE_KEY, JSON.stringify(list));

    try {
      const { apiClient } = await import('../api/client');
      await apiClient.saveLetter(item);
    } catch {
      // Network tolerance
    }

    return item;
  },

  deleteLetter(id: string): void {
    const list = this.getLetters().filter((l) => l.id !== id);
    localStorage.setItem(LETTERS_STORAGE_KEY, JSON.stringify(list));
  },
};
