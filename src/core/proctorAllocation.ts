import { createId } from '../db/database';
import type {
  ExamRoom,
  ExamScheduleItem,
  ProctorAssignment,
  ProctorRole,
  Student,
  Teacher,
} from '../types/exam';
import { sessionsOverlap } from './scheduling';

export interface ProctorAllocationOptions {
  proctorsPerRoom: number; // e.g., 2 (Giám thị 1 & 2)
  corridorProctorsPerSession: number;
  reserveProctorsPerSession: number;
  avoidTeachingClass: boolean;
  avoidTeachingSubject: boolean;
  avoidRepeatPairs: boolean;
}

export interface ProctorAllocationResult {
  assignments: ProctorAssignment[];
  deficitCount: number;
  warnings: string[];
  loadByTeacher: Record<string, number>;
}

export function allocateProctors(
  examId: string,
  schedules: ExamScheduleItem[],
  rooms: ExamRoom[],
  teachers: Teacher[],
  students: Student[],
  options: ProctorAllocationOptions,
  existingLocked: ProctorAssignment[] = []
): ProctorAllocationResult {
  const assignments: ProctorAssignment[] = [...existingLocked];
  const warnings: string[] = [];
  let deficitCount = 0;

  const loadByTeacher: Record<string, number> = {};
  teachers.forEach((t) => (loadByTeacher[t.id] = 0));
  const pairCounts = new Map<string, number>();

  const scheduleById = new Map(schedules.map((s) => [s.id, s]));

  // Map room -> classes present in that room
  const roomClasses = new Map<string, Set<string>>();
  for (const st of students) {
    if (st.roomId && st.className) {
      if (!roomClasses.has(st.roomId)) roomClasses.set(st.roomId, new Set());
      roomClasses.get(st.roomId)!.add(st.className);
    }
  }

  // Register pre-locked load
  for (const a of existingLocked) {
    loadByTeacher[a.teacherId] = (loadByTeacher[a.teacherId] ?? 0) + 1;
  }

  const isBusyInOverlap = (teacherId: string, targetSchedule: ExamScheduleItem) =>
    assignments.some((a) => {
      if (a.teacherId !== teacherId) return false;
      const other = scheduleById.get(a.scheduleId);
      if (!other) return false;
      return a.scheduleId === targetSchedule.id || sessionsOverlap(other, targetSchedule);
    });

  const isUnavailable = (t: Teacher, s: ExamScheduleItem) => {
    const key = `${s.date}_${s.period}`;
    return t.unavailableSessions.includes(key) || t.unavailableSessions.includes(s.id);
  };

  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const sortedSchedules = [...schedules].sort((a, b) =>
    `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)
  );

  for (const sched of sortedSchedules) {
    const activeRooms = rooms.filter(
      (r) => !r.disabled && !r.isReserve && (sched.roomIds.length === 0 || sched.roomIds.includes(r.id))
    );

    for (const room of activeRooms) {
      const assignedInRoom: string[] = assignments
        .filter((a) => a.scheduleId === sched.id && a.roomId === room.id)
        .map((a) => a.teacherId);

      const needed = Math.max(0, options.proctorsPerRoom - assignedInRoom.length);
      for (let slot = 0; slot < needed; slot++) {
        const role: ProctorRole = assignedInRoom.length === 0 ? 'Giám thị 1' : 'Giám thị 2';
        const classesHere = roomClasses.get(room.id) ?? new Set();

        let candidates = teachers.filter((t) => {
          if (isBusyInOverlap(t.id, sched)) return false;
          if (isUnavailable(t, sched)) return false;
          if (t.maxSessions > 0 && (loadByTeacher[t.id] ?? 0) >= t.maxSessions) return false;
          return true;
        });

        if (options.avoidTeachingSubject) {
          const filtered = candidates.filter(
            (t) =>
              !t.subjects.some(
                (sub) =>
                  sub.toLowerCase() === sched.subjectName.toLowerCase() ||
                  sub.toLowerCase() === sched.subjectCode.toLowerCase()
              )
          );
          if (filtered.length > 0) {
            candidates = filtered;
          } else if (candidates.length > 0) {
            warnings.push(
              `Ca ${sched.subjectName} (${room.code}): phải dùng giáo viên cùng chuyên môn do thiếu giám thị.`
            );
          }
        }

        if (options.avoidTeachingClass && classesHere.size > 0) {
          const filtered = candidates.filter(
            (t) => !t.teachingClasses.some((cls) => classesHere.has(cls))
          );
          if (filtered.length > 0) {
            candidates = filtered;
          } else if (candidates.length > 0) {
            warnings.push(
              `Phòng ${room.code} (${sched.subjectName}): không thể tránh giáo viên dạy lớp trong phòng do thiếu nhân sự.`
            );
          }
        }

        if (candidates.length === 0) {
          deficitCount++;
          warnings.push(
            `Thiếu ${role} cho phòng ${room.code} ca ${sched.subjectName} (${sched.date} ${sched.period}).`
          );
          continue;
        }

        candidates.sort((a, b) => {
          // Prefer teachers matching 'Giám thị' role first
          const rolePenaltyA = a.role === 'Giám thị' ? 0 : 1;
          const rolePenaltyB = b.role === 'Giám thị' ? 0 : 1;
          if (rolePenaltyA !== rolePenaltyB) return rolePenaltyA - rolePenaltyB;

          const loadDiff = (loadByTeacher[a.id] ?? 0) - (loadByTeacher[b.id] ?? 0);
          if (loadDiff !== 0) return loadDiff;

          if (options.avoidRepeatPairs && assignedInRoom.length > 0) {
            const repA = assignedInRoom.reduce((sum, prev) => sum + (pairCounts.get(pairKey(a.id, prev)) ?? 0), 0);
            const repB = assignedInRoom.reduce((sum, prev) => sum + (pairCounts.get(pairKey(b.id, prev)) ?? 0), 0);
            if (repA !== repB) return repA - repB;
          }
          return a.teacherCode.localeCompare(b.teacherCode);
        });

        const chosen = candidates[0];
        assignments.push({
          id: createId('pa'),
          examId,
          scheduleId: sched.id,
          roomId: room.id,
          teacherId: chosen.id,
          role,
        });
        loadByTeacher[chosen.id] = (loadByTeacher[chosen.id] ?? 0) + 1;
        for (const prev of assignedInRoom) {
          const pk = pairKey(chosen.id, prev);
          pairCounts.set(pk, (pairCounts.get(pk) ?? 0) + 1);
        }
        assignedInRoom.push(chosen.id);
      }
    }

    // Assign corridor & reserve proctors
    const extraRoles: { role: ProctorRole; count: number }[] = [
      { role: 'Giám sát hành lang', count: options.corridorProctorsPerSession },
      { role: 'Cán bộ dự phòng', count: options.reserveProctorsPerSession },
    ];
    for (const er of extraRoles) {
      const existingCount = assignments.filter(
        (a) => a.scheduleId === sched.id && a.role === er.role
      ).length;
      const need = Math.max(0, er.count - existingCount);
      for (let i = 0; i < need; i++) {
        const candidates = teachers
          .filter(
            (t) =>
              !isBusyInOverlap(t.id, sched) &&
              !isUnavailable(t, sched) &&
              (t.maxSessions <= 0 || (loadByTeacher[t.id] ?? 0) < t.maxSessions)
          )
          .sort((a, b) => (loadByTeacher[a.id] ?? 0) - (loadByTeacher[b.id] ?? 0));
        if (candidates.length === 0) {
          deficitCount++;
          warnings.push(
            `Thiếu ${er.role} cho ca ${sched.subjectName} (${sched.date} ${sched.period}).`
          );
          break;
        }
        const chosen = candidates[0];
        assignments.push({
          id: createId('pa'),
          examId,
          scheduleId: sched.id,
          roomId: '',
          teacherId: chosen.id,
          role: er.role,
        });
        loadByTeacher[chosen.id] = (loadByTeacher[chosen.id] ?? 0) + 1;
      }
    }
  }

  return { assignments, deficitCount, warnings, loadByTeacher };
}

export function detectProctorConflicts(
  assignments: ProctorAssignment[],
  schedules: ExamScheduleItem[]
): { teacherId: string; scheduleA: string; scheduleB: string }[] {
  const byId = new Map(schedules.map((s) => [s.id, s]));
  const conflicts: { teacherId: string; scheduleA: string; scheduleB: string }[] = [];
  for (let i = 0; i < assignments.length; i++) {
    for (let j = i + 1; j < assignments.length; j++) {
      const a = assignments[i];
      const b = assignments[j];
      if (a.teacherId !== b.teacherId) continue;
      if (a.scheduleId === b.scheduleId) {
        conflicts.push({ teacherId: a.teacherId, scheduleA: a.scheduleId, scheduleB: b.scheduleId });
        continue;
      }
      const sA = byId.get(a.scheduleId);
      const sB = byId.get(b.scheduleId);
      if (sA && sB && sessionsOverlap(sA, sB)) {
        conflicts.push({ teacherId: a.teacherId, scheduleA: a.scheduleId, scheduleB: b.scheduleId });
      }
    }
  }
  return conflicts;
}
