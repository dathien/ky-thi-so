import pdfMake from 'pdfmake/build/pdfmake';
import * as pdfFonts from 'pdfmake/build/vfs_fonts';
import type { Alignment, Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { Exam, ExamRoom, ExamScheduleItem, Student } from '../types/exam';
import { compareVietnamese } from '../core/vietnamese';

// Safely attach Roboto VFS fonts (native full Vietnamese UTF-8 glyph coverage)
const vfsSource = pdfFonts as unknown as {
  pdfMake?: { vfs?: Record<string, string> };
  vfs?: Record<string, string>;
  default?: { pdfMake?: { vfs?: Record<string, string> }; vfs?: Record<string, string> } | Record<string, string>;
};

const resolvedVfs: Record<string, string> | undefined =
  vfsSource.pdfMake?.vfs ??
  vfsSource.vfs ??
  (vfsSource.default && 'pdfMake' in vfsSource.default
    ? (vfsSource.default as { pdfMake?: { vfs?: Record<string, string> } }).pdfMake?.vfs
    : undefined) ??
  (vfsSource.default && 'vfs' in vfsSource.default
    ? (vfsSource.default as { vfs?: Record<string, string> }).vfs
    : undefined) ??
  (vfsSource.default && typeof vfsSource.default === 'object' && 'Roboto-Regular.ttf' in vfsSource.default
    ? (vfsSource.default as Record<string, string>)
    : undefined);

if (resolvedVfs) {
  const pm = pdfMake as unknown as {
    addVirtualFileSystem?: (vfs: Record<string, string>) => void;
    vfs?: Record<string, string>;
  };
  if (typeof pm.addVirtualFileSystem === 'function') {
    pm.addVirtualFileSystem(resolvedVfs);
  } else {
    pm.vfs = resolvedVfs;
  }
}

function makeDocHeader(exam: Exam, title: string, subtitle?: string): Content[] {
  const items: Content[] = [
    { text: (exam.governingBody || 'ĐƠN VỊ QUẢN LÝ').toUpperCase(), alignment: 'center', fontSize: 10 },
    {
      text: (exam.schoolName || 'TRƯỜNG HỌC').toUpperCase(),
      alignment: 'center',
      bold: true,
      fontSize: 11,
      margin: [0, 2, 0, 8],
    },
    {
      text: title.toUpperCase(),
      alignment: 'center',
      bold: true,
      fontSize: 14,
      color: '#0f5c54',
      margin: [0, 2, 0, 4],
    },
    {
      text: `${exam.name} · Năm học ${exam.academicYear}`,
      alignment: 'center',
      italics: true,
      fontSize: 10,
      margin: [0, 0, 0, subtitle ? 3 : 10],
    },
  ];
  if (subtitle) {
    items.push({ text: subtitle, alignment: 'center', bold: true, fontSize: 10, margin: [0, 0, 0, 10] });
  }
  return items;
}

async function pdfDocToBlob(docDefinition: TDocumentDefinitions): Promise<Blob> {
  const pdf = pdfMake.createPdf(docDefinition);
  const res = await (pdf.getBlob() as unknown as Promise<Blob>);
  return res;
}

export async function generateRoomPdfBlob(
  exam: Exam,
  room: ExamRoom,
  roomStudents: Student[],
  variant: 'roomList' | 'postedList' | 'signIn' | 'paperCollection' | 'deskLabels',
  pageSize: 'A4' | 'A5' | 'A3' = 'A4',
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<Blob> {
  const sorted = [...roomStudents].sort((a, b) =>
    compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName)
  );

  let bodyContent: Content[] = [];
  if (variant === 'deskLabels') {
    const tableBody: TableCell[][] = [];
    for (let i = 0; i < sorted.length; i += 2) {
      const cells: TableCell[] = [sorted[i], sorted[i + 1]].map((st): TableCell => {
        if (!st) return { text: '' };
        return {
          stack: [
            { text: `PHÒNG ${room.code}`, bold: true, fontSize: 9, alignment: 'center', color: '#526764' },
            {
              text: st.candidateNumber || '—',
              bold: true,
              fontSize: 22,
              alignment: 'center',
              color: '#0f5c54',
              margin: [0, 4, 0, 4],
            },
            { text: st.fullName, bold: true, fontSize: 11, alignment: 'center' },
            {
              text: `Lớp: ${st.className}${st.seatNumber ? ` · Chỗ ${st.seatNumber}` : ''}`,
              fontSize: 9,
              alignment: 'center',
              margin: [0, 2, 0, 0],
            },
          ],
          margin: [6, 10, 6, 10],
        };
      });
      tableBody.push(cells);
    }
    bodyContent = [
      ...makeDocHeader(exam, `Thẻ số báo danh dán bàn - Phòng ${room.code}`, `Sĩ số: ${sorted.length} thí sinh`),
      { table: { widths: ['*', '*'], body: tableBody } },
    ];
  } else {
    const titleMap = {
      roomList: `Danh sách phòng thi ${room.code}`,
      postedList: `Danh sách niêm yết phòng thi ${room.code}`,
      signIn: `Danh sách ký tên dự thi - Phòng ${room.code}`,
      paperCollection: `Phiếu thu bài thi - Phòng ${room.code}`,
    };
    const headers =
      variant === 'paperCollection'
        ? ['STT', 'SBD', 'Họ và tên', 'Lớp', 'Mã đề', 'Số tờ', 'Ký nộp', 'Ghi chú']
        : variant === 'signIn'
        ? ['STT', 'SBD', 'Họ và tên', 'Ngày sinh', 'Lớp', 'Mã đề', 'Ký tên', 'Ghi chú']
        : ['STT', 'SBD', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Lớp', 'Ghi chú'];

    const rows = sorted.map((st, idx) =>
      variant === 'paperCollection'
        ? [String(idx + 1), st.candidateNumber, st.fullName, st.className, st.examCode, '', '', '']
        : variant === 'signIn'
        ? [String(idx + 1), st.candidateNumber, st.fullName, st.dob, st.className, st.examCode, '', '']
        : [String(idx + 1), st.candidateNumber, st.fullName, st.dob, st.gender, st.className, st.notes]
    );

    const widths: (number | string)[] =
      variant === 'paperCollection'
        ? [26, 56, '*', 42, 42, 36, 48, 60]
        : variant === 'signIn'
        ? [26, 56, '*', 62, 42, 42, 54, 52]
        : [28, 60, '*', 68, 48, 48, 70];

    const tableBody: TableCell[][] = [
      headers.map(
        (h): TableCell => ({
          text: h,
          bold: true,
          fillColor: '#e6f2f0',
          alignment: 'center',
          fontSize: 9,
        })
      ),
      ...rows.map((r) =>
        r.map(
          (val, ci): TableCell => ({
            text: val,
            fontSize: 9,
            alignment: (ci === 0 ? 'center' : 'left') as Alignment,
          })
        )
      ),
    ];

    bodyContent = [
      ...makeDocHeader(
        exam,
        titleMap[variant],
        `${room.name} (${room.building} · ${room.floor}) — Sĩ số: ${sorted.length}/${room.capacity} thí sinh`
      ),
      {
        table: {
          headerRows: 1,
          widths,
          body: tableBody,
        },
        layout: {
          hLineColor: () => '#444444',
          vLineColor: () => '#444444',
          paddingLeft: () => 5,
          paddingRight: () => 5,
          paddingTop: () => 4,
          paddingBottom: () => 4,
        },
      },
      { text: `Tổng số thí sinh: ${sorted.length} học sinh.`, bold: true, fontSize: 9.5, margin: [0, 10, 0, 18] },
      {
        columns: [
          { text: 'GIÁM THỊ 1\n(Ký và ghi rõ họ tên)', alignment: 'center', bold: true, fontSize: 9.5 },
          { text: 'GIÁM THỊ 2\n(Ký và ghi rõ họ tên)', alignment: 'center', bold: true, fontSize: 9.5 },
        ],
      },
    ];
  }

  const docDefinition: TDocumentDefinitions = {
    pageSize,
    pageOrientation: orientation,
    pageMargins: [32, 32, 32, 38],
    footer: (currentPage, pageCount) => ({
      text: `Trang ${currentPage} / ${pageCount}`,
      alignment: 'center',
      fontSize: 8.5,
      color: '#666666',
      margin: [0, 10, 0, 0],
    }),
    content: bodyContent,
  };

  return pdfDocToBlob(docDefinition);
}

export async function generateTablePdfBlob(
  exam: Exam,
  title: string,
  headers: string[],
  rows: string[][],
  pageSize: 'A4' | 'A5' | 'A3' = 'A4',
  orientation: 'portrait' | 'landscape' = 'landscape',
  subtitle?: string
): Promise<Blob> {
  const tableBody: TableCell[][] = [
    headers.map(
      (h): TableCell => ({
        text: h,
        bold: true,
        fillColor: '#e6f2f0',
        alignment: 'center',
        fontSize: 9,
      })
    ),
    ...rows.map((r) =>
      r.map(
        (val, ci): TableCell => ({
          text: val,
          fontSize: 8.5,
          alignment: (ci === 0 ? 'center' : 'left') as Alignment,
        })
      )
    ),
  ];

  const docDefinition: TDocumentDefinitions = {
    pageSize,
    pageOrientation: orientation,
    pageMargins: [28, 30, 28, 36],
    footer: (currentPage, pageCount) => ({
      text: `Trang ${currentPage} / ${pageCount}`,
      alignment: 'center',
      fontSize: 8.5,
      color: '#666666',
      margin: [0, 10, 0, 0],
    }),
    content: [
      ...makeDocHeader(exam, title, subtitle),
      {
        table: {
          headerRows: 1,
          widths: headers.map((_, idx) => (idx === 0 ? 28 : '*')),
          body: tableBody,
        },
        layout: {
          hLineColor: () => '#444444',
          vLineColor: () => '#444444',
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 3,
          paddingBottom: () => 3,
        },
      },
      { text: `Tổng số dòng: ${rows.length}`, bold: true, fontSize: 9.5, margin: [0, 10, 0, 16] },
      {
        columns: [
          { text: 'NGƯỜI LẬP BIỂU\n(Ký và ghi rõ họ tên)', alignment: 'center', bold: true, fontSize: 9.5 },
          { text: 'HIỆU TRƯỞNG / TRƯỞNG BAN\n(Ký và ghi rõ họ tên)', alignment: 'center', bold: true, fontSize: 9.5 },
        ],
      },
    ],
  };

  return pdfDocToBlob(docDefinition);
}

export async function generateSchedulePdfBlob(
  exam: Exam,
  schedules: ExamScheduleItem[],
  rooms: ExamRoom[],
  subtitle?: string
): Promise<Blob> {
  const rMap = new Map(rooms.map((r) => [r.id, r.code]));
  const rows = schedules.map((s, i) => [
    String(i + 1),
    s.date,
    s.period,
    s.subjectName,
    `${s.startTime} - ${s.endTime}`,
    `${s.durationMinutes} phút`,
    s.format,
    s.grades.join(', '),
    s.roomIds.length ? s.roomIds.map((id) => rMap.get(id) ?? id).join(', ') : 'Tất cả phòng',
  ]);
  return generateTablePdfBlob(
    exam,
    'Lịch thi chính thức',
    ['STT', 'Ngày thi', 'Buổi', 'Môn thi', 'Giờ thi', 'Thời gian', 'Hình thức', 'Khối', 'Phòng thi'],
    rows,
    'A4',
    'landscape',
    subtitle
  );
}
