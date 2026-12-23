import { createId, db } from '../db/database';
import type { Exam, ExamScheduleItem, Student, Teacher } from '../types/exam';
import { splitVietnameseName } from './vietnamese';

const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng',
  'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Trịnh', 'Mai', 'Tô',
];

const MIDDLE_MALE = ['Văn', 'Minh', 'Quốc', 'Gia', 'Hữu', 'Đức', 'Anh', 'Thành', 'Tuấn', 'Bảo'];
const MIDDLE_FEMALE = ['Thị', 'Ngọc', 'Phương', 'Minh', 'Thanh', 'Thảo', 'Hoài', 'Khánh', 'Hồng', 'Tú'];

const FIRST_MALE = [
  'An', 'Bình', 'Cường', 'Dũng', 'Đạt', 'Hải', 'Hiếu', 'Hoàng', 'Hùng', 'Huy',
  'Khang', 'Khoa', 'Khôi', 'Kiên', 'Long', 'Mạnh', 'Minh', 'Nam', 'Nghĩa', 'Nguyên',
  'Nhật', 'Phong', 'Phúc', 'Quân', 'Quang', 'Sơn', 'Tài', 'Tâm', 'Thắng', 'Thiện',
  'Thịnh', 'Toàn', 'Trí', 'Trung', 'Tuấn', 'Tùng', 'Việt', 'Vũ',
];

const FIRST_FEMALE = [
  'An', 'Anh', 'Bích', 'Châu', 'Chi', 'Diệp', 'Dung', 'Giang', 'Hà', 'Hân',
  'Hằng', 'Hoa', 'Hương', 'Huyền', 'Khánh', 'Lam', 'Lan', 'Linh', 'Ly', 'Mai',
  'My', 'Nga', 'Ngân', 'Ngọc', 'Nhi', 'Nhung', 'Oanh', 'Phương', 'Quyên', 'Quỳnh',
  'Tâm', 'Thảo', 'Thi', 'Thu', 'Thư', 'Thủy', 'Tiên', 'Trang', 'Trâm', 'Trinh',
  'Tú', 'Uyên', 'Vân', 'Vy', 'Xuân', 'Yến',
];

const DEPARTMENTS = [
  { name: 'Tổ Toán - Tin', subjects: ['Toán', 'Tin học'] },
  { name: 'Tổ Ngữ văn', subjects: ['Ngữ văn'] },
  { name: 'Tổ Ngoại ngữ', subjects: ['Tiếng Anh'] },
  { name: 'Tổ Vật lí', subjects: ['Vật lí'] },
  { name: 'Tổ Hóa học', subjects: ['Hóa học'] },
  { name: 'Tổ Sinh học', subjects: ['Sinh học'] },
  { name: 'Tổ Lịch sử - Địa lí', subjects: ['Lịch sử', 'Địa lí'] },
];

/**
 * Generate a clearly labeled illustrative dataset of 866 THPT students
 * (Khối 10: 250, Khối 11: 300, Khối 12: 316) to demonstrate and verify TC06/TC07.
 */
export async function createDemoExamWithData(): Promise<string> {
  const now = new Date().toISOString();
  const examId = createId('exam');

  const exam: Exam = {
    id: examId,
    schoolName: 'Trường THPT Minh Họa (Dữ liệu mẫu)',
    governingBody: 'Sở Giáo dục và Đào tạo',
    name: 'Kỳ kiểm tra cuối học kỳ I (Dữ liệu minh họa)',
    academicYear: '2026-2027',
    semester: 'Học kỳ I',
    level: 'THPT',
    grades: ['10', '11', '12'],
    startDate: '2026-12-28',
    endDate: '2026-12-30',
    location: 'Cơ sở chính',
    coordinator: 'Ban Khảo thí nhà trường',
    notes: 'Bộ dữ liệu 866 học sinh minh họa để trải nghiệm chia phòng, đánh SBD và in hồ sơ. Dữ liệu thật của trường nên được tạo trong kỳ thi riêng.',
    status: 'active',
    sbdLocked: false,
    roomsConfirmed: false,
    roomsLocked: false,
    scoresLocked: false,
    isDemoData: true,
    passThreshold: 5,
    maxScore: 10,
    customAttendanceStatuses: [],
    createdAt: now,
    updatedAt: now,
  };

  const gradePlan: { grade: string; total: number; classes: string[]; birthYear: number }[] = [
    { grade: '10', total: 250, classes: ['10A1', '10A2', '10A3', '10A4', '10A5', '10A6'], birthYear: 2011 },
    { grade: '11', total: 300, classes: ['11A1', '11A2', '11A3', '11A4', '11A5', '11A6', '11A7'], birthYear: 2010 },
    { grade: '12', total: 316, classes: ['12A1', '12A2', '12A3', '12A4', '12A5', '12A6', '12A7', '12A8'], birthYear: 2009 },
  ];

  const students: Student[] = [];
  let seq = 1;

  for (const gp of gradePlan) {
    for (let i = 0; i < gp.total; i++) {
      const cls = gp.classes[i % gp.classes.length];
      const isFemale = (seq * 7 + i * 3) % 2 === 0;
      const last = LAST_NAMES[(seq * 5 + i) % LAST_NAMES.length];
      const mid = isFemale
        ? MIDDLE_FEMALE[(seq * 3 + i * 2) % MIDDLE_FEMALE.length]
        : MIDDLE_MALE[(seq * 3 + i * 2) % MIDDLE_MALE.length];
      const first = isFemale
        ? FIRST_FEMALE[(seq * 11 + i * 5) % FIRST_FEMALE.length]
        : FIRST_MALE[(seq * 11 + i * 5) % FIRST_MALE.length];
      const nameParts = splitVietnameseName(`${last} ${mid} ${first}`);
      const day = String(((seq * 7 + i) % 28) + 1).padStart(2, '0');
      const month = String(((seq * 5 + i) % 12) + 1).padStart(2, '0');

      students.push({
        id: createId('stu'),
        examId,
        studentCode: `MH${gp.grade}${String(i + 1).padStart(4, '0')}`,
        fullName: nameParts.fullName,
        lastNameMiddle: nameParts.lastNameMiddle,
        firstName: nameParts.firstName,
        dob: `${day}/${month}/${gp.birthYear}`,
        gender: isFemale ? 'Nữ' : 'Nam',
        className: cls,
        grade: gp.grade,
        subjects: ['Toán', 'Ngữ văn', 'Tiếng Anh'],
        candidateNumber: '',
        roomId: '',
        seatNumber: null,
        examCode: '',
        notes: '',
        sourceGroup: `Khối ${gp.grade}`,
        eligible: true,
        specialSupport: i === 12 && gp.grade === '10',
        keepRoom: false,
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      });
      seq++;
    }
  }

  const allClasses = gradePlan.flatMap((g) => g.classes);
  const teachers: Teacher[] = [];
  for (let i = 0; i < 82; i++) {
    const dept = DEPARTMENTS[i % DEPARTMENTS.length];
    const isFemale = i % 2 === 1;
    const last = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const mid = isFemale ? MIDDLE_FEMALE[i % MIDDLE_FEMALE.length] : MIDDLE_MALE[i % MIDDLE_MALE.length];
    const first = isFemale ? FIRST_FEMALE[(i * 5) % FIRST_FEMALE.length] : FIRST_MALE[(i * 5) % FIRST_MALE.length];
    teachers.push({
      id: createId('gv'),
      examId,
      teacherCode: `GV${String(i + 1).padStart(3, '0')}`,
      fullName: `${last} ${mid} ${first}`,
      department: dept.name,
      subjects: dept.subjects,
      teachingClasses: [allClasses[i % allClasses.length], allClasses[(i + 7) % allClasses.length]],
      unavailableSessions: [],
      maxSessions: 6,
      role: i === 0 ? 'Phụ trách điểm thi' : i < 5 ? 'Giám sát hành lang' : i < 10 ? 'Dự phòng' : 'Giám thị',
      notes: 'Dữ liệu minh họa',
    });
  }

  const schedules: ExamScheduleItem[] = [
    {
      id: createId('sch'),
      examId,
      subjectCode: 'VAN',
      subjectName: 'Ngữ văn',
      date: '2026-12-28',
      period: 'Sáng',
      sessionCode: 'CA1',
      gatherTime: '07:00',
      distributeTime: '07:25',
      startTime: '07:30',
      durationMinutes: 90,
      endTime: '09:00',
      examType: 'Bắt buộc',
      format: 'Tự luận',
      grades: ['10', '11', '12'],
      classNames: [],
      roomIds: [],
      notes: '',
    },
    {
      id: createId('sch'),
      examId,
      subjectCode: 'TOAN',
      subjectName: 'Toán',
      date: '2026-12-29',
      period: 'Sáng',
      sessionCode: 'CA2',
      gatherTime: '07:00',
      distributeTime: '07:25',
      startTime: '07:30',
      durationMinutes: 90,
      endTime: '09:00',
      examType: 'Bắt buộc',
      format: 'Kết hợp',
      grades: ['10', '11', '12'],
      classNames: [],
      roomIds: [],
      notes: '',
    },
    {
      id: createId('sch'),
      examId,
      subjectCode: 'ANH',
      subjectName: 'Tiếng Anh',
      date: '2026-12-29',
      period: 'Chiều',
      sessionCode: 'CA3',
      gatherTime: '13:30',
      distributeTime: '13:55',
      startTime: '14:00',
      durationMinutes: 60,
      endTime: '15:00',
      examType: 'Bắt buộc',
      format: 'Trắc nghiệm',
      grades: ['10', '11', '12'],
      classNames: [],
      roomIds: [],
      notes: '',
    },
  ];

  await db.transaction('rw', [db.exams, db.students, db.teachers, db.schedules], async () => {
    await db.exams.put(exam);
    await db.students.bulkPut(students);
    await db.teachers.bulkPut(teachers);
    await db.schedules.bulkPut(schedules);
  });

  return examId;
}
