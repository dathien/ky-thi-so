import type { ExamRoom, ExamScheduleItem, ProctorAssignment, Student } from '../types/exam';

export function timeToMinutes(hhmm: string): number {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return -1;
  return h * 60 + min;
}

export function minutesToTime(totalMinutes: number): string {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const h = String(Math.floor(norm / 60)).padStart(2, '0');
  const m = String(norm % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function calculateEndTime(startTime: string, durationMinutes: number): string {
  const start = timeToMinutes(startTime);
  if (start < 0 || durationMinutes <= 0) return '';
  return minutesToTime(start + durationMinutes);
}

export function sessionsOverlap(a: ExamScheduleItem, b: ExamScheduleItem): boolean {
  if (!a.date || !b.date || a.date !== b.date) return false;
  const s1 = timeToMinutes(a.startTime);
  const e1 = timeToMinutes(a.endTime || calculateEndTime(a.startTime, a.durationMinutes));
  const s2 = timeToMinutes(b.startTime);
  const e2 = timeToMinutes(b.endTime || calculateEndTime(b.startTime, b.durationMinutes));
  if (s1 < 0 || e1 < 0 || s2 < 0 || e2 < 0) {
    return a.period === b.period;
  }
  return s1 < e2 && s2 < e1;
}

export interface ScheduleConflict {
  type: 'time' | 'room' | 'student' | 'proctor';
  severity: 'error' | 'warning';
  message: string;
  scheduleIds: string[];
}

export function detectScheduleConflicts(
  schedules: ExamScheduleItem[],
  rooms: ExamRoom[],
  students: Student[],
  proctors: ProctorAssignment[]
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  for (const s of schedules) {
    const start = timeToMinutes(s.startTime);
    const end = timeToMinutes(s.endTime);
    if (start < 0 || end < 0 || end <= start || s.durationMinutes <= 0) {
      conflicts.push({
        type: 'time',
        severity: 'error',
        message: `Môn ${s.subjectName} (${s.date}) có khung giờ không hợp lệ (${s.startTime} - ${s.endTime}).`,
        scheduleIds: [s.id],
      });
    }
  }

  for (let i = 0; i < schedules.length; i++) {
    for (let j = i + 1; j < schedules.length; j++) {
      const a = schedules[i];
      const b = schedules[j];
      if (!sessionsOverlap(a, b)) continue;

      // Room conflict
      const overlapRooms = a.roomIds.filter((rid) => b.roomIds.includes(rid));
      if (overlapRooms.length > 0) {
        const names = overlapRooms.map((id) => roomById.get(id)?.code ?? id).join(', ');
        conflicts.push({
          type: 'room',
          severity: 'error',
          message: `Phòng thi (${names}) bị trùng lịch giữa "${a.subjectName}" và "${b.subjectName}" ngày ${a.date}.`,
          scheduleIds: [a.id, b.id],
        });
      }

      // Student / grade conflict
      const overlapGrades = a.grades.filter((g) => b.grades.includes(g));
      const overlapClasses = a.classNames.filter((c) => b.classNames.includes(c));
      if (overlapGrades.length > 0 || overlapClasses.length > 0) {
        const target = overlapClasses.length
          ? `Lớp ${overlapClasses.join(', ')}`
          : `Khối ${overlapGrades.join(', ')}`;
        conflicts.push({
          type: 'student',
          severity: 'error',
          message: `${target} bị trùng ca thi giữa "${a.subjectName}" (${a.startTime}-${a.endTime}) và "${b.subjectName}" (${b.startTime}-${b.endTime}) ngày ${a.date}.`,
          scheduleIds: [a.id, b.id],
        });
      } else if (students.length > 0 && a.examType === 'Bắt buộc' && b.examType === 'Bắt buộc') {
        const stuA = new Set(
          students
            .filter((st) => st.subjects.includes(a.subjectCode) || st.subjects.includes(a.subjectName))
            .map((st) => st.id)
        );
        const dup = students.filter(
          (st) => stuA.has(st.id) && (st.subjects.includes(b.subjectCode) || st.subjects.includes(b.subjectName))
        );
        if (dup.length > 0) {
          conflicts.push({
            type: 'student',
            severity: 'error',
            message: `Có ${dup.length} học sinh bị trùng lịch thi giữa "${a.subjectName}" và "${b.subjectName}" ngày ${a.date}.`,
            scheduleIds: [a.id, b.id],
          });
        }
      }

      // Proctor conflict
      const pA = proctors.filter((p) => p.scheduleId === a.id);
      const pB = proctors.filter((p) => p.scheduleId === b.id);
      const setA = new Set(pA.map((p) => p.teacherId));
      const dupTeachers = pB.filter((p) => setA.has(p.teacherId));
      if (dupTeachers.length > 0) {
        conflicts.push({
          type: 'proctor',
          severity: 'error',
          message: `Có ${dupTeachers.length} giám thị bị phân công trùng lịch giữa "${a.subjectName}" và "${b.subjectName}" ngày ${a.date}.`,
          scheduleIds: [a.id, b.id],
        });
      }
    }
  }

  return conflicts;
}
