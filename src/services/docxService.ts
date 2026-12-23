import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  Footer,
} from 'docx';
import JSZip from 'jszip';
import type {
  Exam,
  ExamRoom,
  ExamScheduleItem,
  ProctorAssignment,
  ScoreRecord,
  Student,
  Teacher,
} from '../types/exam';
import { compareVietnamese } from '../core/vietnamese';

const FONT_NAME = 'Times New Roman';

const thinBorder = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '333333',
};
const tableBorders = {
  top: thinBorder,
  bottom: thinBorder,
  left: thinBorder,
  right: thinBorder,
  insideHorizontal: thinBorder,
  insideVertical: thinBorder,
};

function txt(text: string, opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }): TextRun {
  return new TextRun({
    text,
    font: FONT_NAME,
    size: (opts?.size ?? 11) * 2,
    bold: opts?.bold,
    italics: opts?.italics,
    color: opts?.color,
  });
}

function buildHeaderBlock(exam: Exam, title: string, subtitle?: string): Paragraph[] {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [txt((exam.governingBody || 'ĐƠN VỊ QUẢN LÝ').toUpperCase(), { size: 10 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [txt((exam.schoolName || 'TRƯỜNG HỌC').toUpperCase(), { bold: true, size: 11 })],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 60 },
      children: [txt(title.toUpperCase(), { bold: true, size: 14 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: subtitle ? 40 : 140 },
      children: [txt(`${exam.name} · Năm học ${exam.academicYear}`, { italics: true, size: 11 })],
    }),
    ...(subtitle
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [txt(subtitle, { bold: true, size: 11 })],
          }),
        ]
      : []),
  ];
}

function buildStyledTable(headers: string[], rows: string[][], colWidthsPercent?: number[]): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h, i) =>
        new TableCell({
          shading: { fill: 'E6F2F0' },
          width: colWidthsPercent ? { size: colWidthsPercent[i], type: WidthType.PERCENTAGE } : undefined,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 60, after: 60 },
              children: [txt(h, { bold: true, size: 10 })],
            }),
          ],
        })
    ),
  });

  const dataRows = rows.map(
    (row) =>
      new TableRow({
        children: row.map(
          (cell, i) =>
            new TableCell({
              width: colWidthsPercent ? { size: colWidthsPercent[i], type: WidthType.PERCENTAGE } : undefined,
              children: [
                new Paragraph({
                  alignment: i === 0 ? AlignmentType.CENTER : AlignmentType.LEFT,
                  spacing: { before: 40, after: 40 },
                  children: [txt(cell, { size: 10 })],
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: tableBorders,
    rows: [headerRow, ...dataRows],
  });
}

function buildSignatureBlock(leftTitle: string, rightTitle: string): Paragraph[] {
  return [
    new Paragraph({ spacing: { before: 280, after: 60 }, children: [txt('')] }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        txt(`${leftTitle}                                                ${rightTitle}`, {
          bold: true,
          size: 10,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
      children: [
        txt('(Ký và ghi rõ họ tên)                                    (Ký và ghi rõ họ tên)', {
          italics: true,
          size: 9,
        }),
      ],
    }),
  ];
}

export async function generateRoomDocxBlob(
  exam: Exam,
  room: ExamRoom,
  roomStudents: Student[],
  variant: 'roomList' | 'postedList' | 'signIn' | 'paperCollection' | 'proctorMinutes' | 'examCards' | 'deskLabels',
  landscape = false
): Promise<Blob> {
  const sorted = [...roomStudents].sort((a, b) =>
    compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName)
  );

  let children: (Paragraph | Table)[] = [];

  if (variant === 'deskLabels') {
    children.push(
      ...buildHeaderBlock(exam, `Thẻ số báo danh dán bàn - Phòng ${room.code}`, `Sĩ số: ${sorted.length} học sinh`)
    );
    const labelRows: TableRow[] = [];
    for (let i = 0; i < sorted.length; i += 2) {
      const cells: TableCell[] = [sorted[i], sorted[i + 1]].map((st) => {
        if (!st) return new TableCell({ children: [new Paragraph('')] });
        return new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80, after: 20 }, children: [txt(`PHÒNG ${room.code}`, { bold: true, size: 10 })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [txt(st.candidateNumber || '—', { bold: true, size: 22, color: '0F5C54' })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [txt(st.fullName, { bold: true, size: 11 })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [txt(`Lớp: ${st.className}${st.seatNumber ? ` · Chỗ ${st.seatNumber}` : ''}`, { size: 10 })] }),
          ],
        });
      });
      labelRows.push(new TableRow({ children: cells }));
    }
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: tableBorders, rows: labelRows }));
  } else if (variant === 'examCards') {
    children.push(...buildHeaderBlock(exam, `Thẻ dự thi - Phòng ${room.code}`));
    const cardRows: TableRow[] = sorted.map(
      (st) =>
        new TableRow({
          children: [
            new TableCell({
              children: [
                new Paragraph({ spacing: { before: 80, after: 20 }, children: [txt(`${exam.schoolName} – ${exam.name}`, { bold: true, size: 10 })] }),
                new Paragraph({ spacing: { after: 20 }, children: [txt(`THẺ DỰ THI  |  SBD: ${st.candidateNumber || '—'}  |  Phòng: ${room.code}`, { bold: true, size: 12, color: '0F5C54' })] }),
                new Paragraph({ spacing: { after: 20 }, children: [txt(`Họ và tên: ${st.fullName}    ·    Ngày sinh: ${st.dob}    ·    Lớp: ${st.className}`, { size: 10 })] }),
                new Paragraph({ spacing: { after: 80 }, children: [txt(`Địa điểm thi: ${exam.location || 'Cơ sở chính'}    ·    Chỗ ngồi: ${st.seatNumber ?? '—'}`, { italics: true, size: 9 })] }),
              ],
            }),
          ],
        })
    );
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: tableBorders, rows: cardRows }));
  } else if (variant === 'proctorMinutes') {
    children.push(
      ...buildHeaderBlock(exam, 'Biên bản coi thi (Mẫu tự thiết kế)', `Phòng thi: ${room.code} (${room.building} - ${room.floor}) · Sĩ số danh sách: ${sorted.length}`)
    );
    children.push(
      new Paragraph({ spacing: { after: 80 }, children: [txt('1. Môn thi: .........................................   Ngày thi: ....../....../20....   Buổi: ..........', { size: 11 })] }),
      new Paragraph({ spacing: { after: 80 }, children: [txt('2. Tổng số thí sinh có mặt: ..........   Vắng: ..........   (Có phép: ......   Không phép: ......)', { size: 11 })] }),
      new Paragraph({ spacing: { after: 80 }, children: [txt('3. Số báo danh thí sinh vắng: ....................................................................................', { size: 11 })] }),
      new Paragraph({ spacing: { after: 80 }, children: [txt('4. Tình hình đề thi, giấy thi và kỷ luật phòng thi: ...........................................................', { size: 11 })] }),
      new Paragraph({ spacing: { after: 140 }, children: [txt('5. Tổng số bài thi đã thu: .......... bài   |   Tổng số tờ giấy thi: .......... tờ.', { size: 11 })] })
    );
    children.push(...buildSignatureBlock('GIÁM THỊ 1', 'GIÁM THỊ 2'));
  } else {
    const titleMap = {
      roomList: `Danh sách phòng thi ${room.code}`,
      postedList: `Danh sách niêm yết phòng thi ${room.code}`,
      signIn: `Danh sách ký tên dự thi - Phòng ${room.code}`,
      paperCollection: `Phiếu thu bài thi - Phòng ${room.code}`,
    };
    children.push(
      ...buildHeaderBlock(
        exam,
        titleMap[variant],
        `${room.name} (${room.building} · ${room.floor}) — Sĩ số: ${sorted.length}/${room.capacity} thí sinh`
      )
    );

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

    children.push(buildStyledTable(headers, rows));
    children.push(
      new Paragraph({
        spacing: { before: 120 },
        children: [txt(`Tổng số thí sinh trong danh sách: ${sorted.length} học sinh.`, { bold: true, size: 10 })],
      })
    );
    children.push(...buildSignatureBlock('GIÁM THỊ 1', 'GIÁM THỊ 2'));
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  txt('Trang ', { size: 9, color: '666666' }),
                  new TextRun({ children: [PageNumber.CURRENT], font: FONT_NAME, size: 18 }),
                  txt(' / ', { size: 9, color: '666666' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT_NAME, size: 18 }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function generateSummaryDocxBlob(
  exam: Exam,
  title: string,
  headers: string[],
  rows: string[][],
  landscape = false
): Promise<Blob> {
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  txt('Trang ', { size: 9, color: '666666' }),
                  new TextRun({ children: [PageNumber.CURRENT], font: FONT_NAME, size: 18 }),
                ],
              }),
            ],
          }),
        },
        children: [
          ...buildHeaderBlock(exam, title),
          buildStyledTable(headers, rows),
          new Paragraph({ spacing: { before: 120 }, children: [txt(`Tổng số dòng: ${rows.length}`, { bold: true, size: 10 })] }),
          ...buildSignatureBlock('NGƯỜI LẬP BIỂU', 'HIỆU TRƯỞNG / TRƯỞNG BAN'),
        ],
      },
    ],
  });
  return Packer.toBlob(doc);
}

export async function generateProctorDocxBlob(
  exam: Exam,
  assignments: ProctorAssignment[],
  schedules: ExamScheduleItem[],
  rooms: ExamRoom[],
  teachers: Teacher[]
): Promise<Blob> {
  const sMap = new Map(schedules.map((s) => [s.id, s]));
  const rMap = new Map(rooms.map((r) => [r.id, r]));
  const tMap = new Map(teachers.map((t) => [t.id, t]));
  const rows = assignments.map((a, i) => {
    const s = sMap.get(a.scheduleId);
    const r = rMap.get(a.roomId);
    const t = tMap.get(a.teacherId);
    return [
      String(i + 1),
      s?.date ?? '',
      s?.period ?? '',
      s?.subjectName ?? '',
      r?.code || 'Hành lang / Chung',
      a.role,
      t?.fullName ?? '',
      t?.department ?? '',
    ];
  });
  return generateSummaryDocxBlob(
    exam,
    'Bảng phân công giám thị coi thi',
    ['STT', 'Ngày', 'Buổi', 'Môn thi', 'Phòng', 'Vai trò', 'Họ tên giám thị', 'Tổ CM'],
    rows,
    true
  );
}

export async function generateScoresSummaryDocxBlob(
  exam: Exam,
  students: Student[],
  scores: ScoreRecord[],
  subjectCode: string
): Promise<Blob> {
  const scMap = new Map(scores.filter((sc) => sc.subjectCode === subjectCode).map((sc) => [sc.studentId, sc]));
  const rows = students.map((st, i) => {
    const sc = scMap.get(st.id);
    return [
      String(i + 1),
      st.candidateNumber,
      st.fullName,
      st.className,
      sc?.examCode || st.examCode,
      sc?.isAbsent ? 'Vắng' : sc?.score !== null && sc?.score !== undefined ? String(sc.score) : '',
      sc?.isAbsent ? 'Vắng thi' : sc?.score !== null && sc?.score !== undefined ? 'Đã chấm' : 'Chưa chấm',
    ];
  });
  return generateSummaryDocxBlob(
    exam,
    `Bảng tổng hợp kết quả thi - Môn ${subjectCode}`,
    ['STT', 'SBD', 'Họ và tên', 'Lớp', 'Mã đề', 'Điểm', 'Trạng thái'],
    rows,
    false
  );
}

/**
 * Inspect custom uploaded .docx template for placeholders like {{ten_truong}}, {{phong_thi}}
 * and warn about unsupported macros/charts.
 */
export async function inspectDocxTemplate(file: File): Promise<{
  placeholders: string[];
  warnings: string[];
}> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const warnings: string[] = [];
  if (Object.keys(zip.files).some((k) => k.includes('vbaProject'))) {
    warnings.push('Tệp Word chứa Macro (VBA) — nội dung Macro không được thực thi khi điền tự động.');
  }
  if (Object.keys(zip.files).some((k) => k.includes('charts/'))) {
    warnings.push('Tệp Word chứa biểu đồ nhúng — giữ nguyên vùng biểu đồ nhưng không tự cập nhật số liệu biểu đồ.');
  }
  const docXml = await zip.file('word/document.xml')?.async('string');
  const placeholders = new Set<string>();
  if (docXml) {
    // Strip XML tags inside runs cautiously for placeholder detection
    const plain = docXml.replace(/<[^>]+>/g, '');
    const matches = plain.match(/\{\{[a-zA-Z0-9_]+\}\}/g) ?? [];
    matches.forEach((m) => placeholders.add(m));
  }
  return { placeholders: Array.from(placeholders), warnings };
}

export async function fillDocxTemplate(
  base64Data: string,
  replacements: Record<string, string>
): Promise<Blob> {
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const zip = await JSZip.loadAsync(bytes);
  const xmlPath = 'word/document.xml';
  const xmlFile = zip.file(xmlPath);
  if (xmlFile) {
    let xml = await xmlFile.async('string');
    const escapeXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    for (const [key, value] of Object.entries(replacements)) {
      const token = key.startsWith('{{') ? key : `{{${key}}}`;
      xml = xml.split(token).join(escapeXml(value));
    }
    zip.file(xmlPath, xml);
  }
  return zip.generateAsync({ type: 'blob' });
}
