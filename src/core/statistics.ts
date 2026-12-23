import type {
  AttendanceRecord,
  Exam,
  ExamRoom,
  ExamScheduleItem,
  PaperCollectionRecord,
  ProctorAssignment,
  ScoreRecord,
  SeatingConfig,
  Student,
  Teacher,
} from '../types/exam';
import { validateStudents } from './validation';

export interface DashboardStats {
  totalStudents: number;
  totalClasses: number;
  totalGrades: number;
  totalSubjects: number;
  totalRooms: number;
  totalProctors: number;
  withSBD: number;
  unassignedRoom: number;
  absentCount: number;
  collectedPapers: number;
  gradedCount: number;
  progressSteps: { key: string; label: string; done: boolean; detail: string }[];
  completionPercent: number;
}

export function computeDashboardStats(params: {
  exam: Exam | null;
  students: Student[];
  rooms: ExamRoom[];
  seatingConfigs: SeatingConfig[];
  schedules: ExamScheduleItem[];
  teachers: Teacher[];
  proctorAssignments: ProctorAssignment[];
  attendance: AttendanceRecord[];
  papers: PaperCollectionRecord[];
  scores: ScoreRecord[];
}): DashboardStats {
  const {
    exam,
    students,
    rooms,
    seatingConfigs,
    schedules,
    teachers,
    proctorAssignments,
    attendance,
    papers,
    scores,
  } = params;

  const classes = new Set(students.map((s) => s.className).filter(Boolean));
  const grades = new Set(students.map((s) => s.grade).filter(Boolean));
  const subjects = new Set([
    ...schedules.map((sc) => sc.subjectName).filter(Boolean),
    ...students.flatMap((s) => s.subjects).filter(Boolean),
  ]);
  const activeRooms = rooms.filter((r) => !r.disabled);
  const withSBD = students.filter((s) => Boolean(s.candidateNumber.trim())).length;
  const unassignedRoom = students.filter((s) => s.eligible !== false && !s.roomId).length;
  const absentCount = attendance.filter(
    (a) => a.status === 'Vắng có phép' || a.status === 'Vắng không phép'
  ).length;
  const collectedPapers = papers.filter((p) => p.submitted).length;
  const gradedCount = scores.filter((sc) => sc.score !== null && !sc.isAbsent).length;

  const validation = students.length > 0 ? validateStudents(students) : null;
  const dataClean = Boolean(validation && validation.errorCount === 0);
  const allHaveSBD = students.length > 0 && withSBD === students.length;
  const allHaveRoom = students.length > 0 && unassignedRoom === 0 && activeRooms.length > 0;
  const hasSeating = seatingConfigs.some((sc) => sc.seats.some((s) => s.studentId));
  const hasSchedule = schedules.length > 0;
  const hasProctors = proctorAssignments.length > 0;
  const dossierReady = Boolean(exam?.roomsConfirmed && allHaveSBD && allHaveRoom);

  const progressSteps = [
    {
      key: 'import',
      label: 'Nhập danh sách',
      done: students.length > 0,
      detail: students.length > 0 ? `${students.length} học sinh` : 'Chưa có dữ liệu',
    },
    {
      key: 'validate',
      label: 'Kiểm tra dữ liệu',
      done: dataClean,
      detail:
        students.length === 0
          ? 'Chờ danh sách'
          : dataClean
          ? 'Hợp lệ'
          : `${validation?.errorCount ?? 0} lỗi cần sửa`,
    },
    {
      key: 'sbd',
      label: 'Đánh số báo danh',
      done: allHaveSBD,
      detail: `${withSBD}/${students.length}`,
    },
    {
      key: 'rooms',
      label: 'Chia phòng',
      done: allHaveRoom,
      detail: activeRooms.length > 0 ? `${activeRooms.length} phòng` : 'Chưa chia',
    },
    {
      key: 'seating',
      label: 'Xếp chỗ ngồi',
      done: hasSeating,
      detail: hasSeating ? `${seatingConfigs.length} sơ đồ` : 'Chưa lập',
    },
    {
      key: 'schedule',
      label: 'Lập lịch thi',
      done: hasSchedule,
      detail: hasSchedule ? `${schedules.length} ca thi` : 'Chưa lập',
    },
    {
      key: 'proctors',
      label: 'Phân công giám thị',
      done: hasProctors,
      detail: hasProctors ? `${proctorAssignments.length} lượt` : `${teachers.length} GV`,
    },
    {
      key: 'dossier',
      label: 'Hoàn tất hồ sơ',
      done: dossierReady,
      detail: dossierReady ? 'Sẵn sàng in ấn' : 'Chờ xác nhận phòng',
    },
  ];

  const doneCount = progressSteps.filter((s) => s.done).length;
  return {
    totalStudents: students.length,
    totalClasses: classes.size,
    totalGrades: grades.size,
    totalSubjects: subjects.size,
    totalRooms: activeRooms.length,
    totalProctors: teachers.length,
    withSBD,
    unassignedRoom,
    absentCount,
    collectedPapers,
    gradedCount,
    progressSteps,
    completionPercent: Math.round((doneCount / progressSteps.length) * 100),
  };
}

export interface ScoreStatistics {
  count: number;
  absentCount: number;
  pendingCount: number;
  average: number;
  highest: number;
  lowest: number;
  median: number;
  passCount: number;
  passRate: number;
  histogram: { label: string; count: number }[];
}

export function computeScoreStats(
  scores: ScoreRecord[],
  passThreshold = 5,
  maxScore = 10
): ScoreStatistics {
  const validValues = scores
    .filter((s) => !s.isAbsent && s.score !== null && Number.isFinite(s.score))
    .map((s) => Number(s.score))
    .sort((a, b) => a - b);

  const absentCount = scores.filter((s) => s.isAbsent).length;
  const pendingCount = scores.filter((s) => !s.isAbsent && s.score === null).length;

  if (validValues.length === 0) {
    return {
      count: 0,
      absentCount,
      pendingCount,
      average: 0,
      highest: 0,
      lowest: 0,
      median: 0,
      passCount: 0,
      passRate: 0,
      histogram: [],
    };
  }

  const sum = validValues.reduce((acc, v) => acc + v, 0);
  const mid = Math.floor(validValues.length / 2);
  const median =
    validValues.length % 2 === 0
      ? (validValues[mid - 1] + validValues[mid]) / 2
      : validValues[mid];
  const passCount = validValues.filter((v) => v >= passThreshold).length;

  const binCount = maxScore <= 10 ? 10 : 10;
  const step = maxScore / binCount;
  const histogram = Array.from({ length: binCount }, (_, i) => {
    const low = i * step;
    const high = (i + 1) * step;
    const count = validValues.filter((v) =>
      i === binCount - 1 ? v >= low && v <= high : v >= low && v < high
    ).length;
    return {
      label: `${low % 1 === 0 ? low : low.toFixed(1)}–${high % 1 === 0 ? high : high.toFixed(1)}`,
      count,
    };
  });

  return {
    count: validValues.length,
    absentCount,
    pendingCount,
    average: Math.round((sum / validValues.length) * 100) / 100,
    highest: validValues[validValues.length - 1],
    lowest: validValues[0],
    median: Math.round(median * 100) / 100,
    passCount,
    passRate: Math.round((passCount / validValues.length) * 1000) / 10,
    histogram,
  };
}
