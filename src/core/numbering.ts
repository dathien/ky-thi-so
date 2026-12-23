import type { NumberingRule, SortMode, Student } from '../types/exam';
import {
  compareByVietnameseFirstName,
  compareVietnamese,
  seededShuffle,
} from './vietnamese';

export function sortStudents(students: Student[], mode: SortMode, seed = 2026): Student[] {
  const copy = [...students];
  switch (mode) {
    case 'vietnameseName':
      return copy.sort((a, b) => {
        const cmp = compareByVietnameseFirstName(a, b);
        if (cmp !== 0) return cmp;
        return compareVietnamese(a.className, b.className);
      });
    case 'fullName':
      return copy.sort((a, b) => {
        const cmp = compareVietnamese(a.fullName, b.fullName);
        if (cmp !== 0) return cmp;
        return compareVietnamese(a.className, b.className);
      });
    case 'className':
      return copy.sort((a, b) => {
        const cmp = compareVietnamese(a.className, b.className);
        if (cmp !== 0) return cmp;
        return compareByVietnameseFirstName(a, b);
      });
    case 'grade':
      return copy.sort((a, b) => {
        const cmpG = compareVietnamese(a.grade, b.grade);
        if (cmpG !== 0) return cmpG;
        const cmpC = compareVietnamese(a.className, b.className);
        if (cmpC !== 0) return cmpC;
        return compareByVietnameseFirstName(a, b);
      });
    case 'studentCode':
      return copy.sort((a, b) => compareVietnamese(a.studentCode, b.studentCode));
    case 'seededRandom':
      return seededShuffle(copy, seed);
    case 'original':
    default:
      return copy;
  }
}

export interface NumberingPreviewResult {
  assignments: { studentId: string; oldSBD: string; newSBD: string; groupKey: string }[];
  duplicates: string[];
  totalAssigned: number;
  preservedCount: number;
}

export function generateCandidateNumbers(
  students: Student[],
  rule: NumberingRule
): NumberingPreviewResult {
  const sorted = sortStudents(students, rule.sortMode, rule.seed);
  const usedSBDs = new Set<string>();
  const assignments: { studentId: string; oldSBD: string; newSBD: string; groupKey: string }[] = [];
  let preservedCount = 0;

  if (rule.preserveExisting) {
    for (const s of sorted) {
      if (s.candidateNumber.trim()) {
        usedSBDs.add(s.candidateNumber.trim());
      }
    }
  }

  const formatNum = (prefix: string, num: number, digits: number, suffix: string) =>
    `${prefix}${String(num).padStart(Math.max(1, digits), '0')}${suffix}`;

  if (rule.mode === 'global') {
    let counter = Math.max(1, Math.floor(rule.startNumber || 1));
    for (const s of sorted) {
      const existing = s.candidateNumber.trim();
      if (rule.preserveExisting && existing) {
        assignments.push({
          studentId: s.id,
          oldSBD: existing,
          newSBD: existing,
          groupKey: 'Toàn trường',
        });
        preservedCount++;
        continue;
      }
      let candidate = formatNum(rule.prefix, counter, rule.minDigits, rule.suffix);
      while (usedSBDs.has(candidate)) {
        counter++;
        candidate = formatNum(rule.prefix, counter, rule.minDigits, rule.suffix);
      }
      usedSBDs.add(candidate);
      assignments.push({
        studentId: s.id,
        oldSBD: existing,
        newSBD: candidate,
        groupKey: 'Toàn trường',
      });
      counter++;
    }
  } else {
    const groups = new Map<string, Student[]>();
    for (const s of sorted) {
      const key =
        rule.mode === 'byGrade'
          ? (s.grade || 'Khác')
          : (s.sourceGroup || s.className || 'Chung');
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    const sortedKeys = Array.from(groups.keys()).sort((a, b) => compareVietnamese(a, b));
    const defaultLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    sortedKeys.forEach((key, idx) => {
      const groupStudents = groups.get(key) ?? [];
      const prefix =
        rule.gradePrefixes[key] !== undefined
          ? rule.gradePrefixes[key]
          : rule.prefix || (rule.mode === 'byGrade' ? defaultLetters[idx % defaultLetters.length] : `${idx + 1}`);
      let counter =
        rule.gradeStarts[key] !== undefined
          ? Math.max(1, Math.floor(rule.gradeStarts[key]))
          : Math.max(1, Math.floor(rule.startNumber || 1));

      for (const s of groupStudents) {
        const existing = s.candidateNumber.trim();
        if (rule.preserveExisting && existing) {
          assignments.push({
            studentId: s.id,
            oldSBD: existing,
            newSBD: existing,
            groupKey: key,
          });
          preservedCount++;
          continue;
        }
        let candidate = formatNum(prefix, counter, rule.minDigits, rule.suffix);
        while (usedSBDs.has(candidate)) {
          counter++;
          candidate = formatNum(prefix, counter, rule.minDigits, rule.suffix);
        }
        usedSBDs.add(candidate);
        assignments.push({
          studentId: s.id,
          oldSBD: existing,
          newSBD: candidate,
          groupKey: key,
        });
        counter++;
      }
    });
  }

  // Verify absolute uniqueness across all generated SBDs
  const freq = new Map<string, number>();
  for (const a of assignments) {
    if (!a.newSBD) continue;
    freq.set(a.newSBD, (freq.get(a.newSBD) ?? 0) + 1);
  }
  const duplicates = Array.from(freq.entries())
    .filter(([, count]) => count > 1)
    .map(([sbd]) => sbd);

  return {
    assignments,
    duplicates,
    totalAssigned: assignments.length,
    preservedCount,
  };
}
