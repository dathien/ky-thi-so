import type { Student } from '../types/exam';
import { normalizeVietnameseText, stripVietnameseDiacritics } from './vietnamese';

export interface RowValidationIssue {
  rowId: string;
  severity: 'error' | 'warning';
  field: string;
  message: string;
  suggestion: string;
}

export interface ValidationReport {
  validCount: number;
  warningCount: number;
  errorCount: number;
  duplicateCodes: string[];
  duplicateSBDs: string[];
  issuesByRow: Record<string, RowValidationIssue[]>;
  allIssues: RowValidationIssue[];
}

export function validateStudents(students: Student[]): ValidationReport {
  const issuesByRow: Record<string, RowValidationIssue[]> = {};
  const allIssues: RowValidationIssue[] = [];

  const codeMap = new Map<string, Student[]>();
  const sbdMap = new Map<string, Student[]>();
  const nameDobMap = new Map<string, Student[]>();

  const pushIssue = (issue: RowValidationIssue) => {
    allIssues.push(issue);
    if (!issuesByRow[issue.rowId]) issuesByRow[issue.rowId] = [];
    issuesByRow[issue.rowId].push(issue);
  };

  for (const s of students) {
    const name = normalizeVietnameseText(s.fullName);
    if (!name) {
      pushIssue({
        rowId: s.id,
        severity: 'error',
        field: 'fullName',
        message: 'Thiếu họ và tên học sinh',
        suggestion: 'Nhập đầy đủ họ tên hoặc loại bỏ dòng trống.',
      });
    }

    if (!normalizeVietnameseText(s.className)) {
      pushIssue({
        rowId: s.id,
        severity: 'warning',
        field: 'className',
        message: 'Chưa có thông tin lớp',
        suggestion: 'Cập nhật lớp để thuận tiện lọc và trộn lớp khi chia phòng.',
      });
    }

    if (!normalizeVietnameseText(s.dob)) {
      pushIssue({
        rowId: s.id,
        severity: 'warning',
        field: 'dob',
        message: 'Thiếu ngày sinh',
        suggestion: 'Bổ sung ngày sinh (DD/MM/YYYY) để phân biệt học sinh trùng tên.',
      });
    }

    if (s.studentCode) {
      const key = s.studentCode.trim().toLowerCase();
      codeMap.set(key, [...(codeMap.get(key) ?? []), s]);
    }
    if (s.candidateNumber) {
      const key = s.candidateNumber.trim().toLowerCase();
      sbdMap.set(key, [...(sbdMap.get(key) ?? []), s]);
    }
    if (name) {
      const key = `${stripVietnameseDiacritics(name)}|${s.dob.trim()}|${s.className.trim().toLowerCase()}`;
      nameDobMap.set(key, [...(nameDobMap.get(key) ?? []), s]);
    }
  }

  const duplicateCodes: string[] = [];
  for (const [, list] of codeMap) {
    if (list.length > 1) {
      duplicateCodes.push(list[0].studentCode);
      for (const s of list) {
        pushIssue({
          rowId: s.id,
          severity: 'error',
          field: 'studentCode',
          message: `Trùng mã học sinh "${s.studentCode}" (${list.length} dòng)`,
          suggestion: 'Kiểm tra và chỉnh mã học sinh duy nhất cho từng em.',
        });
      }
    }
  }

  const duplicateSBDs: string[] = [];
  for (const [, list] of sbdMap) {
    if (list.length > 1) {
      duplicateSBDs.push(list[0].candidateNumber);
      for (const s of list) {
        pushIssue({
          rowId: s.id,
          severity: 'error',
          field: 'candidateNumber',
          message: `Trùng số báo danh "${s.candidateNumber}" (${list.length} dòng)`,
          suggestion: 'Đánh lại số báo danh hoặc sửa thủ công để đảm bảo duy nhất.',
        });
      }
    }
  }

  // Warn about similar students (same name + dob + class) without auto-deleting!
  for (const [, list] of nameDobMap) {
    if (list.length > 1) {
      for (const s of list) {
        pushIssue({
          rowId: s.id,
          severity: 'warning',
          field: 'fullName',
          message: `Học sinh có thông tin tương đồng (${list.length} dòng trùng họ tên${s.dob ? ', ngày sinh' : ''}${s.className ? ', lớp' : ''})`,
          suggestion: 'Kiểm tra lại xem có nhập trùng file hay hai học sinh trùng tên.',
        });
      }
    }
  }

  let validCount = 0;
  let warningCount = 0;
  let errorCount = 0;

  for (const s of students) {
    const rowIssues = issuesByRow[s.id] ?? [];
    if (rowIssues.some((i) => i.severity === 'error')) {
      errorCount++;
    } else if (rowIssues.some((i) => i.severity === 'warning')) {
      warningCount++;
    } else {
      validCount++;
    }
  }

  return {
    validCount,
    warningCount,
    errorCount,
    duplicateCodes,
    duplicateSBDs,
    issuesByRow,
    allIssues,
  };
}
