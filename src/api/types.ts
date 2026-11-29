/**
 * e-Absensi Data Types & Interfaces
 * Exact match with Database Schema `eabp2915_absensi` and backend `api.php`
 */

export type UserRole =
  | 'ADMIN'
  | 'KRANI'
  | 'MANDOR'
  | 'ASISTEN'
  | 'KRANI_PGA'
  | 'PAYROLL'
  | 'KTU';

export type AttendanceStatus =
  | 'K'   // Kerja / Hadir
  | 'S1'  // Sakit 1
  | 'S2'  // Sakit 2
  | 'C'   // Cuti
  | 'M'   // Mangkir
  | 'P1'  // Permisi / Izin 1
  | 'P2'  // Permisi / Izin 2
  | 'H2'  // Hadir Setengah Hari
  | 'CM'; // Cuti Melahirkan / Menikah

export interface AssignedAfdeling {
  afdeling_id: string;
  name: string;
}

export interface User {
  id: number;
  username: string;
  full_name: string;
  email?: string | null;
  role: UserRole;
  is_active: number | boolean;
  assigned_afdelings?: AssignedAfdeling[];
  token?: string;
}

export interface Afdeling {
  id: string;
  code: string;
  name: string;
  description?: string | null;
}

export interface Employee {
  employee_code: string;
  employee_name: string;
  job_code: string | null;
  job_type: string | null;
  sex: 'MALE' | 'FEMALE' | string;
  status: 'KT' | 'KK' | 'KP' | string;
  afdeling_id: string;
  entry_date: string | null;
  resign_date: string | null;
  gang_code: string | null;
  time_group_id: string | null;
  mangkir_count: number;
  active: number | boolean;
}

export interface AttendanceRecord {
  id: number;
  employee_id: string;
  employee_name?: string;
  job_code?: string;
  afdeling_id?: string;
  date: string;
  status: AttendanceStatus;
  note?: string | null;
  input_by?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface DashboardSummary {
  total_karyawan: number;
  hadir_kerja: number;
  sakit: number;
  cuti: number;
  izin: number;
  mangkir: number;
  persentase_kehadiran: number;
  detail_status: Record<AttendanceStatus, number>;
}

export interface Letter {
  id: number;
  letter_number: string;
  letter_date: string;
  letter_type: 'SP1' | 'SP2' | 'SP3';
  employee_id: string;
  employee_name?: string;
  afdeling_id: string;
  mangkir_count: number;
  content: string;
  pdf_path?: string | null;
  created_by?: number | null;
  created_at?: string;
}

export interface RekapEmployeeRow {
  employee_code: string;
  employee_name: string;
  job_code: string;
  job_type?: string;
  afdeling_id: string;
  gang_code?: string;
  mandor_code?: string;
  company_code?: string;
  status: string;
  daily_statuses?: Record<string, string>; // e.g. {"2026-10-01": "K", ...} or {"01": "K", ...}
  K: number;
  S1: number;
  S2: number;
  C: number;
  M: number;
  P1: number;
  P2: number;
  H2: number;
  CM: number;
  total_sakit: number;
  total_cuti: number;
  total_izin: number;
  total_mangkir: number;
  total_days: number;
  total_input: number;
  achievement: number;
}

export interface RekapSummaryStats {
  totalEmployees: number;
  totalK: number;
  totalSakit: number;
  totalCuti: number;
  totalIzin: number;
  totalMangkir: number;
  achievementPercentage: number;
}

export interface ApiResponse<T = unknown> {
  status: 'success' | 'error';
  message?: string;
  data?: T;
  total?: number;
  summary?: DashboardSummary;
  date?: string;
  afdeling_id?: string;
  database?: string;
  timestamp?: string;
}
