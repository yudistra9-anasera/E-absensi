/**
 * Official PDF Letter Generator for PT ETAM BERSAMA LESTARI
 * 
 * 100% Identik dan Presisi Sesuai Template Asli:
 * 1. Form surat panggikan pertama.pdf
 * 2. Form surat panggikan kedua.pdf
 * 3. Surat Diskualifikasi.pdf
 * 
 * Tidak mengubah satu kata pun dari redaksi statis, kop surat, garis pemisah,
 * posisi alamat Samarinda & The East Jakarta, penandatangan Bpk. Hasanuddin (KTU),
 * maupun dasar hukum UU No. 06 tahun 2023 & PP No. 35 tahun 2021.
 */

import { jsPDF } from 'jspdf';
import { LetterRecord, getIndonesianDateStr, getDayNameIndonesian } from './letterService';
import { EBL_OFFICIAL_LOGO_BASE64 } from './eblOfficialLogoBase64';

// Format date into Indonesian e.g. "05 September 2026"
export function formatIndoDate(dateStr: string): string {
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const day = parts[2].padStart(2, '0');
  const monthIdx = parseInt(parts[1], 10) - 1;
  const year = parts[0];
  return `${day} ${months[monthIdx] || ''} ${year}`;
}

// Format range date e.g. "04-05 September 2026" or "04 September 2026 s/d 05 September 2026"
export function formatMangkirRange(dates: string[]): string {
  if (!dates || dates.length === 0) return '';
  if (dates.length === 1) return formatIndoDate(dates[0]);

  const first = dates[0];
  const last = dates[dates.length - 1];

  const p1 = first.split('-');
  const p2 = last.split('-');

  // Same month and year: "04-05 September 2026"
  if (p1[0] === p2[0] && p1[1] === p2[1]) {
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const mName = months[parseInt(p1[1], 10) - 1] || '';
    return `${p1[2].padStart(2, '0')}-${p2[2].padStart(2, '0')} ${mName} ${p1[0]}`;
  }

  return `${formatIndoDate(first)} s/d ${formatIndoDate(last)}`;
}

// Draw the exact official Header (Kop Surat) and Footers using official template assets
function drawOfficialKopAndFooter(doc: jsPDF) {
  // --- HEADER ---
  // Official Kop Logo image directly from public/EBL.png (contains exact green palm emblem and ETAM BERSAMA LESTARI text)
  try {
    // Width 60mm, Height 21.5mm maintains exact natural aspect ratio (352:126 = 2.793)
    doc.addImage(EBL_OFFICIAL_LOGO_BASE64, 'PNG', 20, 13, 60, 21.5);
  } catch (err) {
    console.warn('Error loading official EBL logo image:', err);
  }

  // Dashed separator line exactly like the template:
  // ---------------------------------------------------------------------------------------------------------
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([1.5, 1.2], 0);
  doc.line(20, 38, 190, 38);
  doc.setLineDashPattern([], 0); // reset to solid

  // --- FOOTER (2 Kolom Alamat & Kontak Persis Sesuai Template) ---
  // Adjusted to Y=262mm so it is prominently visible on all standard PDF viewers and printers
  const footerY = 262;
  
  // Left Column: PT. Etam Bersama Lestari
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(76, 175, 80); // Green branding
  doc.text('PT. Etam Bersama Lestari', 20, footerY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('Jalan Belatuk No.06 RT.32,', 20, footerY + 4);
  doc.text('Kel. Temindung Permai, Kec. Sungai Pinang Samarinda', 20, footerY + 7.5);
  doc.text('Kalimantan Timur 75117, Indonesia', 20, footerY + 11);

  // Center/Right Column: Kantor Perwakilan (The East Jakarta)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(76, 175, 80);
  doc.text('Kantor Perwakilan', 100, footerY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('Gedung The East Lantai 23', 100, footerY + 4);
  doc.text('Jl.DR. Ide Anak Agung Gde Agung Kav. E.32 No.1', 100, footerY + 7.5);
  doc.text('Jakarta 12950, Indonesia', 100, footerY + 11);

  // Phone numbers
  doc.text('P (62) (21) 5794 4737', 170, footerY + 4);
  doc.text('P (62) (21) 5794 4745', 170, footerY + 7.5);
}

export function generateLetterPdf(letter: LetterRecord): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  drawOfficialKopAndFooter(doc);

  const leftMargin = 20;
  const contentWidth = 170;
  const formattedDate = formatIndoDate(letter.letter_date);
  const returnDayName = getDayNameIndonesian(letter.return_to_work_date);
  const returnDateFormatted = formatIndoDate(letter.return_to_work_date);
  const mangkirPeriod = formatMangkirRange(letter.mangkir_dates);

  doc.setTextColor(20, 20, 20);

  // =========================================================================
  // 1. SURAT PANGGILAN I (PERTAMA)
  // =========================================================================
  if (letter.letter_type === 'SP1') {
    let curY = 48;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);

    // Metadata block
    doc.text('Kepada', leftMargin, curY);
    doc.text(`: ${letter.employee_name}`, leftMargin + 38, curY);
    curY += 5;

    doc.text('CC', leftMargin, curY);
    doc.text(': HC Directorate', leftMargin + 38, curY);
    curY += 7;

    doc.text('Dari', leftMargin, curY);
    doc.text(': PT. Etam Bersama Lestari', leftMargin + 38, curY);
    curY += 5;

    doc.text('Tanggal', leftMargin, curY);
    doc.text(`: ${formattedDate}`, leftMargin + 38, curY);
    curY += 5;

    doc.text('Nomor', leftMargin, curY);
    doc.text(`: ${letter.letter_number}`, leftMargin + 38, curY);
    curY += 5;

    doc.text('H  a  l', leftMargin, curY);
    doc.text(': Surat Panggilan I (Pertama)', leftMargin + 38, curY);
    curY += 12;

    // Salutation
    doc.text('Dengan hormat,', leftMargin, curY);
    curY += 7;

    // Paragraph 1
    const p1 = `Bersama ini kami sampaikan bahwa sehubungan pada tanggal ${mangkirPeriod}, Saudara tidak masuk kerja tanpa ijin ataupun pemberitahuan kepada atasan maka kami memanggil Saudara untuk bekerja kembali pada :`;
    const splitP1 = doc.splitTextToSize(p1, contentWidth);
    doc.text(splitP1, leftMargin, curY);
    curY += splitP1.length * 5 + 4;

    // Schedule Table
    doc.text('Hari', leftMargin + 15, curY);
    doc.text(`: ${returnDayName}`, leftMargin + 45, curY);
    curY += 5;

    doc.text('Tanggal', leftMargin + 15, curY);
    doc.text(`: ${returnDateFormatted}`, leftMargin + 45, curY);
    curY += 5;

    doc.text('Tempat', leftMargin + 15, curY);
    doc.text(': Kantor Besar PT.Etam Bersama Lestari', leftMargin + 45, curY);
    curY += 5;

    doc.text('Jam', leftMargin + 15, curY);
    doc.text(': 08.00 WITA', leftMargin + 45, curY);
    curY += 8;

    // Contact paragraph
    const p2 = 'Atau mengkonfirmasi kehadiran Saudara dengan menghubungi KTU Bpk. Hasanuddin di No.HP 085252880770.';
    const splitP2 = doc.splitTextToSize(p2, contentWidth);
    doc.text(splitP2, leftMargin, curY);
    curY += splitP2.length * 5 + 4;

    // Closing paragraph
    const p3 = 'Demikian surat panggilan ini disampaikan untuk diketahui dan menjadi perhatian.';
    doc.text(p3, leftMargin, curY);
    curY += 16;

    // Signature
    doc.text('Hormat kami,', leftMargin, curY);
    curY += 22;

    doc.setFont('helvetica', 'bold');
    doc.text('Hasanuddin', leftMargin, curY);
    // underline Hasanuddin
    const textWidth = doc.getTextWidth('Hasanuddin');
    doc.setLineWidth(0.3);
    doc.line(leftMargin, curY + 0.8, leftMargin + textWidth, curY + 0.8);

    doc.setFont('helvetica', 'bold');
    doc.text('KTU', leftMargin + 4, curY + 5);
  }

  // =========================================================================
  // 2. SURAT PANGGILAN II (KEDUA)
  // =========================================================================
  else if (letter.letter_type === 'SP2') {
    let curY = 48;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);

    // Metadata block
    doc.text('Kepada', leftMargin, curY);
    doc.text(`: ${letter.employee_name}`, leftMargin + 38, curY);
    curY += 5;

    doc.text('CC', leftMargin, curY);
    doc.text(': HC Directorate', leftMargin + 38, curY);
    curY += 7;

    doc.text('Dari', leftMargin, curY);
    doc.text(': PT. Etam Bersama Lestari', leftMargin + 38, curY);
    curY += 5;

    doc.text('Tanggal', leftMargin, curY);
    doc.text(`: ${formattedDate}`, leftMargin + 38, curY);
    curY += 5;

    doc.text('Nomor', leftMargin, curY);
    doc.text(`: ${letter.letter_number}`, leftMargin + 38, curY);
    curY += 5;

    doc.text('H  a  l', leftMargin, curY);
    doc.text(': Surat Panggilan II (Kedua)', leftMargin + 38, curY);
    curY += 12;

    // Salutation
    doc.text('Dengan hormat,', leftMargin, curY);
    curY += 7;

    // Paragraph 1 referencing SP1
    const sp1Num = letter.sp1_reference_number || '00910/EBL-EST/INT/IX/2026';
    const sp1DateFormatted = letter.sp1_reference_date ? formatIndoDate(letter.sp1_reference_date) : formattedDate;
    const p1 = `Menindaklanjuti Surat Panggilan I (Pertama) No. ${sp1Num} tanggal ${sp1DateFormatted} dan Saudara tidak memenuhi panggilan tersebut, maka bersama ini kami sampaikan Surat Panggilan II (Kedua). Saudara diharapkan bekerja kembali pada :`;
    const splitP1 = doc.splitTextToSize(p1, contentWidth);
    doc.text(splitP1, leftMargin, curY);
    curY += splitP1.length * 5 + 4;

    // Schedule Table
    doc.text('Hari', leftMargin + 15, curY);
    doc.text(`: ${returnDayName}`, leftMargin + 45, curY);
    curY += 5;

    doc.text('Tanggal', leftMargin + 15, curY);
    doc.text(`: ${returnDateFormatted}`, leftMargin + 45, curY);
    curY += 5;

    doc.text('Tempat', leftMargin + 15, curY);
    doc.text(': Kantor Besar PT.Etam Bersama Lestari', leftMargin + 45, curY);
    curY += 5;

    doc.text('Jam', leftMargin + 15, curY);
    doc.text(': 08.00 WITA', leftMargin + 45, curY);
    curY += 8;

    // Contact paragraph
    const p2 = 'Atau mengkonfirmasi kehadiran Saudara dengan menghubungi KTU Bpk. Hasanuddin di No.HP 085252880770.';
    const splitP2 = doc.splitTextToSize(p2, contentWidth);
    doc.text(splitP2, leftMargin, curY);
    curY += splitP2.length * 5 + 4;

    // Closing paragraph
    const p3 = 'Demikian surat panggilan ini disampaikan untuk diketahui dan menjadi perhatian.';
    doc.text(p3, leftMargin, curY);
    curY += 16;

    // Signature
    doc.text('Hormat kami,', leftMargin, curY);
    curY += 22;

    doc.setFont('helvetica', 'bold');
    doc.text('Hasanuddin', leftMargin, curY);
    const textWidth = doc.getTextWidth('Hasanuddin');
    doc.setLineWidth(0.3);
    doc.line(leftMargin, curY + 0.8, leftMargin + textWidth, curY + 0.8);

    doc.setFont('helvetica', 'bold');
    doc.text('KTU', leftMargin + 4, curY + 5);
  }

  // =========================================================================
  // 3. SURAT DISKUALIFIKASI / PHK
  // =========================================================================
  else if (letter.letter_type === 'PHK') {
    let curY = 48;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);

    // City and Date right aligned
    doc.text(`Pelawan, ${formattedDate}`, 190, curY, { align: 'right' });
    curY += 6;

    // Header metadata
    doc.text('Nomor', leftMargin, curY);
    doc.text(`: ${letter.letter_number}`, leftMargin + 25, curY);
    curY += 5;

    doc.text('Lampiran', leftMargin, curY);
    doc.text(': 1 Berkas', leftMargin + 25, curY);
    curY += 5;

    doc.text('Perihal', leftMargin, curY);
    doc.setFont('helvetica', 'bold');
    doc.text(': Pemberitahuan Pemutusan Hubungan Kerja Karena Mangkir', leftMargin + 25, curY);
    doc.setFont('helvetica', 'normal');
    curY += 9;

    // Kepada Yth
    doc.text('Kepada Yth,', leftMargin, curY);
    curY += 4.5;
    doc.text(`Sdr/Sdri. ${letter.employee_name}`, leftMargin, curY);
    curY += 4.5;
    doc.text('Di -', leftMargin, curY);
    curY += 4.5;
    doc.text('Tempat.', leftMargin + 8, curY);
    curY += 8;

    // Penandatangan intro
    doc.text('Yang bertanda tangan dibawah ini :', leftMargin, curY);
    curY += 5;
    doc.text('Nama', leftMargin + 10, curY);
    doc.text(': Hasanuddin', leftMargin + 45, curY);
    curY += 4.5;
    doc.text('Jabatan', leftMargin + 10, curY);
    doc.text(': Ka. Tata Usaha', leftMargin + 45, curY);
    curY += 7;

    // Karyawan intro
    doc.text('Dengan ini memberitahukan kepada Saudara/Saudari :', leftMargin, curY);
    curY += 5;
    doc.text('Nama', leftMargin + 10, curY);
    doc.text(`: ${letter.employee_name}`, leftMargin + 45, curY);
    curY += 4.5;
    doc.text('NIK', leftMargin + 10, curY);
    doc.text(`: ${letter.employee_id}`, leftMargin + 45, curY);
    curY += 4.5;
    doc.text('Jabatan', leftMargin + 10, curY);
    doc.text(`: ${letter.job_code || 'Pemanen'}`, leftMargin + 45, curY);
    curY += 4.5;
    doc.text('Unit Kerja/Divisi/Afd', leftMargin + 10, curY);
    doc.text(`: Agronomi/Afdeling ${letter.afdeling_id}`, leftMargin + 45, curY);
    curY += 8;

    // Paragraph 1: Legal reasons & predecessor letters
    const sp1Num = letter.sp1_reference_number || '00910/EBL-EST/INT/IX/2026';
    const sp1DateFormatted = letter.sp1_reference_date ? formatIndoDate(letter.sp1_reference_date) : formattedDate;
    const sp2Num = letter.sp2_reference_number || '00911/EBL-EST/INT/IX/2026';
    const sp2DateFormatted = letter.sp2_reference_date ? formatIndoDate(letter.sp2_reference_date) : formattedDate;
    const effectivePhk = letter.effective_phk_date ? formatIndoDate(letter.effective_phk_date) : formattedDate;

    const p1 = `Bahwa Menindaklanjuti Surat Panggilan I (Pertama) ${sp1Num} tanggal ${sp1DateFormatted}, dan Surat Panggilan II (Kedua) ${sp2Num} tanggal ${sp2DateFormatted} Sdr/Sdri. ${letter.employee_name} tidak memenuhi panggilan tersebut. Untuk itu, effektif per tanggal ${effectivePhk} hubungan kerja Sdr/Sdri. ${letter.employee_name} dinyatakan berakhir berdasarkan Pasal 154A ayat 1 huruf j Undang - Undang Nomor 06 tahun 2023, Pasal 36 huruf j Peraturan Pemerintah Nomor 35 tahun 2021, serta Peraturan Perusahaan PT. Etam Bersama Lestari.`;
    const splitP1 = doc.splitTextToSize(p1, contentWidth);
    doc.text(splitP1, leftMargin, curY);
    curY += splitP1.length * 4.6 + 3.5;

    // Paragraph 2: Hak Karyawan sesuai PP 35/2021
    const p2 = `Adapun mengenai hak Sdr/Sdri. ${letter.employee_name} atas Pemutusan Hubungan Kerja tersebut, berdasarkan Pasal 51 Peraturan Pemerintah Nomor 35 tahun 2021 adalah : (a) uang penggantian hak sesuai ketentuan Pasal 40 ayat 4 dan (b) uang pisah yang besarannya diatur dalam Perjanjian Kerja, Peraturan Perusahaan, atau Perjanjian Kerja Bersama.`;
    const splitP2 = doc.splitTextToSize(p2, contentWidth);
    doc.text(splitP2, leftMargin, curY);
    curY += splitP2.length * 4.6 + 3.5;

    // Paragraph 3: Closing
    const p3 = 'Demikianlah pemberitahuan ini dibuat dengan sebenar - benarnya, kami ucapkan terima kasih.';
    const splitP3 = doc.splitTextToSize(p3, contentWidth);
    doc.text(splitP3, leftMargin, curY);
    curY += splitP3.length * 4.6 + 6;

    // Location & Date
    doc.text(`Pelawan, ${formattedDate}`, leftMargin, curY);
    curY += 18;

    // Signature
    doc.setFont('helvetica', 'bold');
    doc.text('Hasanuddin', leftMargin, curY);
    const textWidth = doc.getTextWidth('Hasanuddin');
    doc.setLineWidth(0.3);
    doc.line(leftMargin, curY + 0.8, leftMargin + textWidth, curY + 0.8);

    doc.text('KTU', leftMargin, curY + 4.5);
  }

  return doc;
}
