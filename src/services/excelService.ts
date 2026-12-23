import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import type {
  AttendanceRecord,
  Exam,
  ExamRoom,
  ExamScheduleItem,
  PaperCollectionRecord,
  ProctorAssignment,
  ScoreRecord,
  Student,
  Teacher,
} from '../types/exam';
import {
  compareByVietnameseFirstName,
  compareVietnamese,
  inferGradeFromClassName,
  normalizeDateString,
  normalizeGender,
  normalizeVietnameseText,
  splitVietnameseName,
  stripVietnameseDiacritics,
} from '../core/vietnamese';
import { createId } from '../db/database';

export type StudentFieldKey =
  | 'ignore'
  | 'stt'
  | 'studentCode'
  | 'fullName'
  | 'lastNameMiddle'
  | 'firstName'
  | 'dob'
  | 'gender'
  | 'className'
  | 'grade'
  | 'subjects'
  | 'candidateNumber'
  | 'notes';

export const STUDENT_FIELD_LABELS: Record<StudentFieldKey, string> = {
  ignore: 'Bỏ qua cột',
  stt: 'STT',
  studentCode: 'Mã học sinh',
  fullName: 'Họ và tên',
  lastNameMiddle: 'Họ và tên đệm',
  firstName: 'Tên',
  dob: 'Ngày sinh',
  gender: 'Giới tính',
  className: 'Lớp',
  grade: 'Khối',
  subjects: 'Môn đăng ký',
  candidateNumber: 'Số báo danh',
  notes: 'Ghi chú',
};

export interface ParsedSheetPreview {
  fileName: string;
  sheetName: string;
  rows: string[][];
  detectedHeaderRow: number;
  columnMappings: StudentFieldKey[];
  inferredClassFromName: string;
}

export function suggestFieldForHeader(headerText: string): StudentFieldKey {
  const h = stripVietnameseDiacritics(headerText).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!h) return 'ignore';
  if (/^(stt|so thu tu|tt|no)$/.test(h)) return 'stt';
  if (/(ma hs|ma hoc sinh|ma sv|ma sinh vien|student id|student code|mshs|mssv|id hoc sinh)/.test(h)) return 'studentCode';
  if (/(so bao danh|sbd|candidate)/.test(h)) return 'candidateNumber';
  if (/(ho va ten dem|ho dem|ho lot|ho va ten lot)/.test(h)) return 'lastNameMiddle';
  if (/(ho va ten|ho ten|full name|hovaten)/.test(h)) return 'fullName';
  if (/^(ten|first name|ten goi)$/.test(h)) return 'firstName';
  if (/(ngay sinh|nam sinh|dob|birth|ngaysinh)/.test(h)) return 'dob';
  if (/(gioi tinh|phai|gender|sex)/.test(h)) return 'gender';
  if (/(ten lop|lop hoc|lop|class)/.test(h)) return 'className';
  if (/(khoi|grade)/.test(h)) return 'grade';
  if (/(mon thi|mon dang ky|mon hoc|to hop|subjects)/.test(h)) return 'subjects';
  if (/(ghi chu|note|remark)/.test(h)) return 'notes';
  return 'ignore';
}

export function detectHeaderRow(rows: string[][]): number {
  let bestRow = 0;
  let bestScore = -1;
  const maxScan = Math.min(20, rows.length);
  for (let r = 0; r < maxScan; r++) {
    const cells = rows[r] ?? [];
    let score = 0;
    const seen = new Set<StudentFieldKey>();
    for (const c of cells) {
      const f = suggestFieldForHeader(c);
      if (f !== 'ignore' && !seen.has(f)) {
        seen.add(f);
        score += f === 'fullName' || f === 'studentCode' || f === 'className' ? 3 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRow = r;
    }
  }
  return bestScore > 0 ? bestRow : 0;
}

export function inferClassLabelFromFilename(fileName: string, sheetName: string): string {
  const candidates = [sheetName, fileName.replace(/\.(xlsx|xls|csv)$/i, '')];
  for (const raw of candidates) {
    const m = raw.match(/\b(1[0-2]|[1-9])\s*[A-Za-z]{1,2}\s*\d{1,2}\b/);
    if (m) return m[0].replace(/\s+/g, '').toUpperCase();
  }
  return '';
}

export async function parseExcelFiles(files: File[]): Promise<ParsedSheetPreview[]> {
  const results: ParsedSheetPreview[] = [];
  for (const file of files) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    for (const sheetName of workbook.SheetNames) {
      const ws = workbook.Sheets[sheetName];
      if (!ws) continue;
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: '',
        raw: false,
      });
      const rows = rawRows
        .map((r) => (Array.isArray(r) ? r.map((c) => normalizeVietnameseText(c)) : []))
        .filter((r) => r.some((cell) => cell !== ''));
      if (rows.length === 0) continue;

      const headerRowIdx = detectHeaderRow(rows);
      const headerCells = rows[headerRowIdx] ?? [];
      const maxCols = Math.max(headerCells.length, ...rows.slice(headerRowIdx, headerRowIdx + 20).map((r) => r.length));
      const mappings: StudentFieldKey[] = Array.from({ length: maxCols }, (_, ci) =>
        suggestFieldForHeader(headerCells[ci] ?? '')
      );
      // Avoid duplicate fullName mapping
      const used = new Set<StudentFieldKey>();
      const dedupedMappings = mappings.map((m) => {
        if (m === 'ignore') return m;
        if (used.has(m)) return 'ignore';
        used.add(m);
        return m;
      });

      results.push({
        fileName: file.name,
        sheetName,
        rows,
        detectedHeaderRow: headerRowIdx,
        columnMappings: dedupedMappings,
        inferredClassFromName: inferClassLabelFromFilename(file.name, sheetName),
      });
    }
  }
  return results;
}

export function parsePastedText(text: string): ParsedSheetPreview | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((c) => normalizeVietnameseText(c)))
    .filter((cells) => cells.some((c) => c !== ''));
  if (lines.length === 0) return null;
  const headerRowIdx = detectHeaderRow(lines);
  const headerCells = lines[headerRowIdx] ?? [];
  const maxCols = Math.max(...lines.map((r) => r.length));
  const used = new Set<StudentFieldKey>();
  const mappings: StudentFieldKey[] = Array.from({ length: maxCols }, (_, ci) => {
    const f = suggestFieldForHeader(headerCells[ci] ?? '');
    if (f !== 'ignore' && used.has(f)) return 'ignore';
    used.add(f);
    return f;
  });
  return {
    fileName: 'Dán trực tiếp',
    sheetName: 'Bảng dán',
    rows: lines,
    detectedHeaderRow: headerRowIdx,
    columnMappings: mappings,
    inferredClassFromName: '',
  };
}

export function convertPreviewToStudents(
  preview: ParsedSheetPreview,
  examId: string,
  overrideClassName: string,
  overrideSourceGroup: string
): Student[] {
  const now = new Date().toISOString();
  const dataRows = preview.rows.slice(preview.detectedHeaderRow + 1);
  const students: Student[] = [];
  const map = preview.columnMappings;

  for (const row of dataRows) {
    if (!row || row.every((c) => !normalizeVietnameseText(c))) continue;

    let studentCode = '';
    let fullName = '';
    let lastNameMiddle = '';
    let firstName = '';
    let dob = '';
    let gender = '';
    let className = '';
    let grade = '';
    let subjectsRaw = '';
    let candidateNumber = '';
    let notes = '';

    for (let ci = 0; ci < map.length; ci++) {
      const val = normalizeVietnameseText(row[ci] ?? '');
      switch (map[ci]) {
        case 'studentCode':
          studentCode = val;
          break;
        case 'fullName':
          fullName = val;
          break;
        case 'lastNameMiddle':
          lastNameMiddle = val;
          break;
        case 'firstName':
          firstName = val;
          break;
        case 'dob':
          dob = val;
          break;
        case 'gender':
          gender = val;
          break;
        case 'className':
          className = val;
          break;
        case 'grade':
          grade = val;
          break;
        case 'subjects':
          subjectsRaw = val;
          break;
        case 'candidateNumber':
          candidateNumber = val;
          break;
        case 'notes':
          notes = val;
          break;
        default:
          break;
      }
    }

    if (!fullName && (lastNameMiddle || firstName)) {
      fullName = normalizeVietnameseText(`${lastNameMiddle} ${firstName}`);
    }
    if (!fullName && !studentCode) continue;

    const split = splitVietnameseName(fullName);
    const resolvedClass = className || overrideClassName;
    const resolvedGrade = grade || inferGradeFromClassName(resolvedClass);

    students.push({
      id: createId('stu'),
      examId,
      studentCode,
      fullName: split.fullName,
      lastNameMiddle: lastNameMiddle || split.lastNameMiddle,
      firstName: firstName || split.firstName,
      dob: normalizeDateString(dob),
      gender: normalizeGender(gender),
      className: resolvedClass,
      grade: resolvedGrade,
      subjects: subjectsRaw
        ? subjectsRaw
            .split(/[,;/]+/)
            .map((x) => normalizeVietnameseText(x))
            .filter(Boolean)
        : [],
      candidateNumber,
      roomId: '',
      seatNumber: null,
      examCode: '',
      notes,
      sourceGroup: overrideSourceGroup || preview.sheetName || preview.fileName,
      eligible: true,
      specialSupport: false,
      keepRoom: false,
      createdAt: now,
      updatedAt: now,
    });
  }
  return students;
}

/** Ensures strings with leading zeros (e.g. "0001") are strictly stored as Excel string cells */
function makeTextSheet(headers: string[], rows: (string | number | null | undefined)[][]): XLSX.WorkSheet {
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let R = 1; R <= range.e.r; R++) {
    for (let C = 0; C <= range.e.c; C++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      const cell = ws[addr];
      if (!cell) continue;
      const rawVal = rows[R - 1]?.[C];
      if (typeof rawVal === 'string' && (/^0\d+$/.test(rawVal) || rawVal.startsWith('0'))) {
        cell.t = 's';
        cell.v = rawVal;
        cell.z = '@';
      }
    }
  }
  // Auto column width heuristic
  ws['!cols'] = headers.map((h, ci) => {
    const maxLen = Math.max(
      h.length,
      ...rows.slice(0, 200).map((r) => String(r[ci] ?? '').length)
    );
    return { wch: Math.min(36, Math.max(10, maxLen + 3)) };
  });
  return ws;
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet';
}

export function downloadStudentSampleExcel(): void {
  const headers = ['STT', 'Mã HS', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Lớp', 'Khối', 'Môn đăng ký', 'Ghi chú'];
  const rows = [
    [1, 'HS10001', 'Nguyễn Minh An', '12/03/2011', 'Nam', '10A1', '10', 'Toán, Ngữ văn, Tiếng Anh', ''],
    [2, 'HS10002', 'Trần Thị Bảo Châu', '05/07/2011', 'Nữ', '10A1', '10', 'Toán, Ngữ văn, Tiếng Anh', ''],
    [3, 'HS10003', 'Lê Quốc Dũng', '21/11/2011', 'Nam', '10A2', '10', 'Toán, Ngữ văn, Tiếng Anh', ''],
    [4, 'HS11001', 'Phạm Ngọc Hân', '09/01/2010', 'Nữ', '11A1', '11', 'Toán, Ngữ văn, Tiếng Anh', ''],
    [5, 'HS12001', 'Võ Hoàng Khang', '18/08/2009', 'Nam', '12A1', '12', 'Toán, Ngữ văn, Tiếng Anh', ''],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'DanhSachMau');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/octet-stream' }), 'Mau_Danh_Sach_Hoc_Sinh.xlsx');
}

export function buildStudentsExcelBlob(
  exam: Exam,
  students: Student[],
  rooms: ExamRoom[],
  mode: 'single' | 'byRoom' | 'byClass' | 'byGrade' = 'single'
): Blob {
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const headers = [
    'STT',
    'Số báo danh',
    'Mã học sinh',
    'Họ và tên',
    'Ngày sinh',
    'Giới tính',
    'Lớp',
    'Khối',
    'Phòng thi',
    'Vị trí',
    'Mã đề',
    'Ghi chú',
  ];

  const toRows = (list: Student[]) =>
    list.map((s, i) => [
      i + 1,
      s.candidateNumber,
      s.studentCode,
      s.fullName,
      s.dob,
      s.gender,
      s.className,
      s.grade,
      roomMap.get(s.roomId)?.code ?? '',
      s.seatNumber ?? '',
      s.examCode,
      s.notes,
    ]);

  const wb = XLSX.utils.book_new();

  if (mode === 'single') {
    const sorted = [...students].sort(
      (a, b) =>
        compareVietnamese(a.candidateNumber, b.candidateNumber) ||
        compareByVietnameseFirstName(a, b)
    );
    XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, toRows(sorted)), 'DanhSach');
  } else {
    const groups = new Map<string, Student[]>();
    for (const s of students) {
      const key =
        mode === 'byRoom'
          ? roomMap.get(s.roomId)?.code || 'ChuaXepPhong'
          : mode === 'byClass'
          ? s.className || 'KhongRoLop'
          : `Khoi_${s.grade || 'Khac'}`;
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    const keys = Array.from(groups.keys()).sort((a, b) => compareVietnamese(a, b));
    for (const key of keys) {
      const list = (groups.get(key) ?? []).sort((a, b) =>
        compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName)
      );
      XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, toRows(list)), sanitizeSheetName(key));
    }
  }

  wb.Props = { Title: exam.name, Author: exam.schoolName };
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function exportRoomsListExcel(rooms: ExamRoom[], fileName = 'Danh_Sach_Phong_Thi.xlsx'): void {
  const headers = ['STT', 'Mã phòng', 'Tên phòng', 'Mã phòng vật lý', 'Tòa nhà', 'Tầng', 'Sức chứa', 'Dự phòng', 'Ghi chú'];
  const rows = rooms.map((r, i) => [
    i + 1,
    r.code,
    r.name,
    r.physicalCode,
    r.building,
    r.floor,
    r.capacity,
    r.isReserve ? 'Có' : 'Không',
    r.notes,
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'PhongThi');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}

export async function parseRoomsFromExcel(file: File, examId: string): Promise<ExamRoom[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  return rows
    .map((r, idx): ExamRoom | null => {
      const code = normalizeVietnameseText(r['Mã phòng'] ?? r['Ma phong'] ?? r['code'] ?? r['Phòng'] ?? '');
      if (!code) return null;
      const cap = Number(r['Sức chứa'] ?? r['Suc chua'] ?? r['capacity'] ?? 24);
      return {
        id: createId('room'),
        examId,
        code,
        physicalCode: normalizeVietnameseText(r['Mã phòng vật lý'] ?? code),
        name: normalizeVietnameseText(r['Tên phòng'] ?? r['Ten phong'] ?? `Phòng ${code}`),
        building: normalizeVietnameseText(r['Tòa nhà'] ?? r['Toa nha'] ?? r['building'] ?? 'Dãy A'),
        floor: normalizeVietnameseText(r['Tầng'] ?? r['Tang'] ?? r['floor'] ?? 'Tầng 1'),
        capacity: Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : 24,
        gradeGroup: '',
        subjectGroup: '',
        isReserve: stripVietnameseDiacritics(String(r['Dự phòng'] ?? '')).includes('co'),
        disabled: false,
        locked: false,
        dedicatedGroup: normalizeVietnameseText(r['Nhóm riêng'] ?? ''),
        priorityForSupport: false,
        notes: normalizeVietnameseText(r['Ghi chú'] ?? r['notes'] ?? ''),
        orderIndex: idx,
      };
    })
    .filter((x): x is ExamRoom => x !== null);
}

export async function parseTeachersFromExcel(file: File, examId: string): Promise<Teacher[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  return rows
    .map((r, idx): Teacher | null => {
      const fullName = normalizeVietnameseText(r['Họ và tên'] ?? r['Ho ten'] ?? r['Họ tên'] ?? r['fullName'] ?? '');
      if (!fullName) return null;
      const code = normalizeVietnameseText(r['Mã GV'] ?? r['Mã giáo viên'] ?? r['teacherCode'] ?? `GV${String(idx + 1).padStart(3, '0')}`);
      const subjects = String(r['Môn giảng dạy'] ?? r['Môn'] ?? r['subjects'] ?? '')
        .split(/[,;/]+/)
        .map((s) => normalizeVietnameseText(s))
        .filter(Boolean);
      const teachingClasses = String(r['Lớp giảng dạy'] ?? r['Lớp đang dạy'] ?? r['teachingClasses'] ?? '')
        .split(/[,;/]+/)
        .map((s) => normalizeVietnameseText(s))
        .filter(Boolean);
      const maxSessions = Number(r['Số buổi tối đa'] ?? r['maxSessions'] ?? 6);
      return {
        id: createId('gv'),
        examId,
        teacherCode: code,
        fullName,
        department: normalizeVietnameseText(r['Tổ chuyên môn'] ?? r['Tổ'] ?? r['department'] ?? ''),
        subjects,
        teachingClasses,
        unavailableSessions: [],
        maxSessions: Number.isFinite(maxSessions) && maxSessions > 0 ? Math.floor(maxSessions) : 6,
        role: 'Giám thị',
        notes: normalizeVietnameseText(r['Ghi chú'] ?? ''),
      };
    })
    .filter((x): x is Teacher => x !== null);
}

export function exportScheduleExcel(
  schedules: ExamScheduleItem[],
  rooms: ExamRoom[],
  fileName = 'Lich_Thi.xlsx'
): void {
  const roomMap = new Map(rooms.map((r) => [r.id, r.code]));
  const headers = ['STT', 'Ngày thi', 'Buổi', 'Ca thi', 'Mã môn', 'Tên môn', 'Giờ tập trung', 'Phát đề', 'Bắt đầu', 'Thời gian (phút)', 'Kết thúc', 'Hình thức', 'Khối', 'Phòng thi'];
  const rows = schedules.map((s, i) => [
    i + 1,
    s.date,
    s.period,
    s.sessionCode,
    s.subjectCode,
    s.subjectName,
    s.gatherTime,
    s.distributeTime,
    s.startTime,
    s.durationMinutes,
    s.endTime,
    s.format,
    s.grades.join(', '),
    s.roomIds.length ? s.roomIds.map((id) => roomMap.get(id) ?? id).join(', ') : 'Tất cả phòng',
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'LichThi');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}

export function exportProctorExcel(
  assignments: ProctorAssignment[],
  schedules: ExamScheduleItem[],
  rooms: ExamRoom[],
  teachers: Teacher[],
  fileName = 'Phan_Cong_Giam_Thi.xlsx'
): void {
  const sMap = new Map(schedules.map((s) => [s.id, s]));
  const rMap = new Map(rooms.map((r) => [r.id, r]));
  const tMap = new Map(teachers.map((t) => [t.id, t]));
  const headers = ['STT', 'Ngày thi', 'Buổi', 'Môn thi', 'Phòng thi', 'Vai trò', 'Mã GV', 'Họ tên giám thị', 'Tổ chuyên môn'];
  const rows = assignments.map((a, i) => {
    const s = sMap.get(a.scheduleId);
    const r = rMap.get(a.roomId);
    const t = tMap.get(a.teacherId);
    return [
      i + 1,
      s?.date ?? '',
      s?.period ?? '',
      s?.subjectName ?? '',
      r?.code || 'Chung / Hành lang',
      a.role,
      t?.teacherCode ?? '',
      t?.fullName ?? '',
      t?.department ?? '',
    ];
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'PhanCongGiamThi');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}

export function exportAttendancePapersExcel(
  students: Student[],
  attendance: AttendanceRecord[],
  papers: PaperCollectionRecord[],
  rooms: ExamRoom[],
  fileName = 'Diem_Danh_Thu_Bai.xlsx'
): void {
  const rMap = new Map(rooms.map((r) => [r.id, r.code]));
  const aMap = new Map(attendance.map((a) => [a.studentId, a]));
  const pMap = new Map(papers.map((p) => [p.studentId, p]));
  const headers = ['STT', 'SBD', 'Họ và tên', 'Lớp', 'Phòng thi', 'Điểm danh', 'Mã đề', 'Số tờ', 'Đã nộp bài', 'Ghi chú'];
  const rows = students.map((st, i) => {
    const a = aMap.get(st.id);
    const p = pMap.get(st.id);
    return [
      i + 1,
      st.candidateNumber,
      st.fullName,
      st.className,
      rMap.get(st.roomId) ?? '',
      a?.status ?? 'Chưa điểm danh',
      p?.examCode || st.examCode,
      p?.sheetCount ?? 0,
      p?.submitted ? 'Đã nộp' : 'Chưa nộp',
      [a?.note, p?.note].filter(Boolean).join('; '),
    ];
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'DiemDanhThuBai');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}

export function exportScoresExcel(
  students: Student[],
  scores: ScoreRecord[],
  subjectCode: string,
  fileName = 'Ket_Qua_Thi.xlsx'
): void {
  const scoreMap = new Map(scores.filter((sc) => sc.subjectCode === subjectCode).map((sc) => [sc.studentId, sc]));
  const headers = ['STT', 'Số báo danh', 'Mã HS', 'Họ và tên', 'Lớp', 'Khối', 'Mã môn', 'Mã đề', 'Điểm', 'Trạng thái'];
  const rows = students.map((s, i) => {
    const sc = scoreMap.get(s.id);
    return [
      i + 1,
      s.candidateNumber,
      s.studentCode,
      s.fullName,
      s.className,
      s.grade,
      subjectCode,
      sc?.examCode || s.examCode,
      sc?.isAbsent ? 'VẮNG' : sc?.score ?? '',
      sc?.isAbsent ? 'Vắng thi' : sc?.score !== null && sc?.score !== undefined ? 'Đã chấm' : 'Chưa có điểm',
    ];
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'KetQuaThi');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
}

export function exportChamThiProExcel(
  exam: Exam,
  students: Student[],
  rooms: ExamRoom[],
  subjectCode: string,
  sessionId: string
): void {
  const rMap = new Map(rooms.map((r) => [r.id, r]));
  const headers = [
    'examId',
    'studentId',
    'candidateNumber',
    'fullName',
    'className',
    'grade',
    'roomId',
    'roomCode',
    'subjectId',
    'sessionId',
    'seatNumber',
    'examCode',
  ];
  const rows = students.map((s) => [
    exam.id,
    s.id,
    s.candidateNumber,
    s.fullName,
    s.className,
    s.grade,
    s.roomId,
    rMap.get(s.roomId)?.code ?? '',
    subjectCode,
    sessionId,
    s.seatNumber ?? '',
    s.examCode,
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, makeTextSheet(headers, rows), 'CHAM_THI_PRO_V1');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveAs(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `ChamThiPro_${subjectCode}.xlsx`);
}

export async function parseScoreImportFile(file: File): Promise<{
  examId?: string;
  studentId?: string;
  candidateNumber?: string;
  studentCode?: string;
  subjectId?: string;
  examCode?: string;
  correctAnswers?: number | null;
  score: number | null;
  isAbsent?: boolean;
}[]> {
  if (file.name.toLowerCase().endsWith('.json')) {
    const text = await file.text();
    const json = JSON.parse(text);
    const list = Array.isArray(json.results) ? json.results : Array.isArray(json) ? json : [];
    return list.map((r: Record<string, unknown>) => ({
      examId: r.examId ? String(r.examId) : undefined,
      studentId: r.studentId ? String(r.studentId) : undefined,
      candidateNumber: r.candidateNumber ? String(r.candidateNumber) : undefined,
      studentCode: r.studentCode ? String(r.studentCode) : undefined,
      subjectId: r.subjectId ? String(r.subjectId) : undefined,
      examCode: r.examCode ? String(r.examCode) : undefined,
      correctAnswers: r.correctAnswers !== undefined ? Number(r.correctAnswers) : null,
      score:
        r.score === null || r.score === undefined || r.score === ''
          ? null
          : Number(String(r.score).replace(',', '.')),
      isAbsent: String(r.gradingStatus ?? '').toLowerCase() === 'absent',
    }));
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });
  return rows.map((r) => {
    const rawScore = String(r['Điểm'] ?? r['Diem'] ?? r['score'] ?? '').trim();
    const isAbsent = ['v', 'vang', 'vắng', 'absent', 'vắng thi'].includes(rawScore.toLowerCase());
    const parsedScore = isAbsent || rawScore === '' ? null : Number(rawScore.replace(',', '.'));
    return {
      examId: r['examId'] ? String(r['examId']).trim() : undefined,
      studentId: r['studentId'] ? String(r['studentId']).trim() : undefined,
      candidateNumber: String(r['Số báo danh'] ?? r['SBD'] ?? r['candidateNumber'] ?? '').trim() || undefined,
      studentCode: String(r['Mã HS'] ?? r['Mã học sinh'] ?? r['studentCode'] ?? '').trim() || undefined,
      subjectId: String(r['Mã môn'] ?? r['subjectId'] ?? '').trim() || undefined,
      examCode: String(r['Mã đề'] ?? r['examCode'] ?? '').trim() || undefined,
      correctAnswers: r['correctAnswers'] !== undefined && r['correctAnswers'] !== '' ? Number(r['correctAnswers']) : null,
      score: Number.isFinite(parsedScore) ? parsedScore : null,
      isAbsent,
    };
  });
}
