import React, { useMemo, useState } from 'react';
import { Download, FileArchive, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import {
  buildStudentsExcelBlob,
  exportAttendancePapersExcel,
  exportProctorExcel,
  exportScheduleExcel,
  exportScoresExcel,
} from '../../services/excelService';
import {
  generateProctorDocxBlob,
  generateRoomDocxBlob,
  generateScoresSummaryDocxBlob,
  generateSummaryDocxBlob,
} from '../../services/docxService';
import {
  generateRoomPdfBlob,
  generateSchedulePdfBlob,
  generateTablePdfBlob,
} from '../../services/pdfService';
import { downloadFilesAsZip, type ZipFileItem } from '../../services/zipExport';
import { compareVietnamese } from '../../core/vietnamese';

interface DocItem {
  id: string;
  label: string;
  group: string;
  scope: 'all' | 'room' | 'class' | 'grade';
}

const DOC_TYPES: DocItem[] = [
  { id: 'all_students', label: '1. Danh sách học sinh toàn trường', group: 'Danh sách', scope: 'all' },
  { id: 'by_class', label: '2. Danh sách theo từng lớp', group: 'Danh sách', scope: 'class' },
  { id: 'by_grade', label: '3. Danh sách theo từng khối', group: 'Danh sách', scope: 'grade' },
  { id: 'room_list', label: '4. Danh sách theo từng phòng thi', group: 'Phòng thi', scope: 'room' },
  { id: 'posted_list', label: '5. Danh sách niêm yết trước phòng thi', group: 'Phòng thi', scope: 'room' },
  { id: 'sign_in', label: '6. Danh sách ký tên dự thi', group: 'Phòng thi', scope: 'room' },
  { id: 'paper_collection', label: '7. Phiếu thu bài thi', group: 'Phòng thi', scope: 'room' },
  { id: 'proctor_minutes', label: '8. Biên bản coi thi (mẫu tự thiết kế)', group: 'Biên bản', scope: 'room' },
  { id: 'handover_minutes', label: '9. Biên bản bàn giao bài thi (mẫu tự thiết kế)', group: 'Biên bản', scope: 'all' },
  { id: 'absent_list', label: '10. Danh sách học sinh vắng thi', group: 'Biên bản', scope: 'all' },
  { id: 'exam_cards', label: '11. Thẻ dự thi', group: 'Thẻ in ấn', scope: 'room' },
  { id: 'desk_labels', label: '12. Thẻ số báo danh dán bàn', group: 'Thẻ in ấn', scope: 'room' },
  { id: 'schedule_all', label: '13. Lịch thi toàn trường', group: 'Tổ chức', scope: 'all' },
  { id: 'proctor_assign', label: '14. Danh sách phân công giám thị', group: 'Tổ chức', scope: 'all' },
  { id: 'scores_summary', label: '15. Bảng tổng hợp kết quả thi', group: 'Kết quả', scope: 'all' },
  { id: 'exam_report', label: '16. Báo cáo tổng kết kỳ thi', group: 'Kết quả', scope: 'all' },
];

export const PrintExportView: React.FC = () => {
  const {
    activeExam,
    students,
    rooms,
    schedules,
    teachers,
    proctorAssignments,
    attendance,
    papers,
    scores,
    notify,
    setActiveSection,
  } = useExamContext();

  const [selectedDoc, setSelectedDoc] = useState('room_list');
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id ?? 'ALL');
  const [pageSize, setPageSize] = useState<'A4' | 'A5' | 'A3'>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [busy, setBusy] = useState(false);

  const docMeta = DOC_TYPES.find((d) => d.id === selectedDoc) ?? DOC_TYPES[0];
  const subjects = useMemo(
    () => Array.from(new Set([...schedules.map((s) => s.subjectCode), ...scores.map((s) => s.subjectCode)].filter(Boolean))),
    [schedules, scores]
  );
  const [subjectCode, setSubjectCode] = useState(subjects[0] ?? 'TOAN');

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chọn kỳ thi để in và xuất hồ sơ.
      </div>
    );
  }

  const targetRooms =
    selectedRoomId === 'ALL' ? rooms : rooms.filter((r) => r.id === selectedRoomId);

  const getRoomStudents = (roomId: string) =>
    students
      .filter((s) => s.roomId === roomId)
      .sort((a, b) => compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName));

  const handleExportExcel = async () => {
    setBusy(true);
    try {
      if (selectedDoc === 'all_students') {
        saveAs(buildStudentsExcelBlob(activeExam, students, rooms, 'single'), 'Danh_Sach_Toan_Truong.xlsx');
      } else if (selectedDoc === 'by_class') {
        saveAs(buildStudentsExcelBlob(activeExam, students, rooms, 'byClass'), 'Danh_Sach_Theo_Lop.xlsx');
      } else if (selectedDoc === 'by_grade') {
        saveAs(buildStudentsExcelBlob(activeExam, students, rooms, 'byGrade'), 'Danh_Sach_Theo_Khoi.xlsx');
      } else if (selectedDoc === 'schedule_all') {
        exportScheduleExcel(schedules, rooms);
      } else if (selectedDoc === 'proctor_assign') {
        exportProctorExcel(proctorAssignments, schedules, rooms, teachers);
      } else if (selectedDoc === 'absent_list') {
        const absIds = new Set(
          attendance
            .filter((a) => a.status === 'Vắng có phép' || a.status === 'Vắng không phép')
            .map((a) => a.studentId)
        );
        const absStudents = students.filter((s) => absIds.has(s.id));
        exportAttendancePapersExcel(absStudents, attendance, papers, rooms, 'Danh_Sach_Vang_Thi.xlsx');
      } else if (selectedDoc === 'scores_summary') {
        exportScoresExcel(students, scores, subjectCode);
      } else {
        saveAs(buildStudentsExcelBlob(activeExam, students, rooms, 'byRoom'), 'Danh_Sach_Theo_Phong.xlsx');
      }
      notify('Đã xuất tệp Excel (.xlsx) thành công.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportDocx = async () => {
    setBusy(true);
    try {
      if (docMeta.scope === 'room') {
        if (targetRooms.length === 0) {
          notify('Chưa có phòng thi nào để xuất Word.', 'warning');
          return;
        }
        const variantMap: Record<string, 'roomList' | 'postedList' | 'signIn' | 'paperCollection' | 'proctorMinutes' | 'examCards' | 'deskLabels'> = {
          room_list: 'roomList',
          posted_list: 'postedList',
          sign_in: 'signIn',
          paper_collection: 'paperCollection',
          proctor_minutes: 'proctorMinutes',
          exam_cards: 'examCards',
          desk_labels: 'deskLabels',
        };
        const variant = variantMap[selectedDoc] ?? 'roomList';
        if (targetRooms.length === 1) {
          const r = targetRooms[0];
          const blob = await generateRoomDocxBlob(activeExam, r, getRoomStudents(r.id), variant, orientation === 'landscape');
          saveAs(blob, `${selectedDoc}_Phong_${r.code}.docx`);
        } else {
          const items: ZipFileItem[] = [];
          for (const r of targetRooms) {
            const blob = await generateRoomDocxBlob(activeExam, r, getRoomStudents(r.id), variant, orientation === 'landscape');
            items.push({ fileName: `${selectedDoc}_Phong_${r.code}.docx`, blob });
          }
          await downloadFilesAsZip(items, `HoSo_${selectedDoc}_Word.zip`);
        }
      } else if (selectedDoc === 'proctor_assign') {
        const blob = await generateProctorDocxBlob(activeExam, proctorAssignments, schedules, rooms, teachers);
        saveAs(blob, 'Phan_Cong_Giam_Thi.docx');
      } else if (selectedDoc === 'scores_summary') {
        const blob = await generateScoresSummaryDocxBlob(activeExam, students, scores, subjectCode);
        saveAs(blob, `Bang_Diem_${subjectCode}.docx`);
      } else if (selectedDoc === 'absent_list') {
        const absIds = new Set(attendance.filter((a) => a.status.startsWith('Vắng')).map((a) => a.studentId));
        const rMap = new Map(rooms.map((r) => [r.id, r.code]));
        const rows = students
          .filter((s) => absIds.has(s.id))
          .map((s, i) => [String(i + 1), s.candidateNumber, s.fullName, s.className, rMap.get(s.roomId) ?? '', 'Vắng thi']);
        const blob = await generateSummaryDocxBlob(activeExam, 'Danh sách học sinh vắng thi', ['STT', 'SBD', 'Họ tên', 'Lớp', 'Phòng', 'Trạng thái'], rows);
        saveAs(blob, 'Danh_Sach_Vang_Thi.docx');
      } else if (selectedDoc === 'exam_report' || selectedDoc === 'handover_minutes') {
        const rows = [
          ['1', 'Tổng số học sinh', String(students.length)],
          ['2', 'Tổng số phòng thi', String(rooms.filter((r) => !r.disabled).length)],
          ['3', 'Tổng số giám thị', String(teachers.length)],
          ['4', 'Số lượt vắng thi', String(attendance.filter((a) => a.status.startsWith('Vắng')).length)],
          ['5', 'Số bài thi đã thu', String(papers.filter((p) => p.submitted).length)],
          ['6', 'Tổng số tờ giấy thi', String(papers.reduce((s, p) => s + (p.sheetCount ?? 0), 0))],
        ];
        const blob = await generateSummaryDocxBlob(
          activeExam,
          selectedDoc === 'handover_minutes' ? 'Biên bản bàn giao bài thi (mẫu tự thiết kế)' : 'Báo cáo tổng kết kỳ thi',
          ['STT', 'Chỉ tiêu', 'Số liệu'],
          rows
        );
        saveAs(blob, `${selectedDoc}.docx`);
      } else {
        const rMap = new Map(rooms.map((r) => [r.id, r.code]));
        const rows = students.map((s, i) => [
          String(i + 1), s.candidateNumber, s.fullName, s.dob, s.gender, s.className, rMap.get(s.roomId) ?? '',
        ]);
        const blob = await generateSummaryDocxBlob(
          activeExam,
          docMeta.label.replace(/^\d+\.\s*/, ''),
          ['STT', 'SBD', 'Họ và tên', 'Ngày sinh', 'Giới tính', 'Lớp', 'Phòng'],
          rows,
          orientation === 'landscape'
        );
        saveAs(blob, `${selectedDoc}.docx`);
      }
      notify('Đã xuất tệp Word (.docx) thành công.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = async () => {
    setBusy(true);
    try {
      if (docMeta.scope === 'room') {
        if (targetRooms.length === 0) {
          notify('Chưa có phòng thi nào.', 'warning');
          return;
        }
        const pdfVariant =
          selectedDoc === 'posted_list'
            ? 'postedList'
            : selectedDoc === 'sign_in'
            ? 'signIn'
            : selectedDoc === 'paper_collection'
            ? 'paperCollection'
            : selectedDoc === 'desk_labels'
            ? 'deskLabels'
            : 'roomList';
        if (targetRooms.length === 1) {
          const r = targetRooms[0];
          const blob = await generateRoomPdfBlob(activeExam, r, getRoomStudents(r.id), pdfVariant, pageSize, orientation);
          saveAs(blob, `${selectedDoc}_Phong_${r.code}.pdf`);
        } else {
          const items: ZipFileItem[] = [];
          for (const r of targetRooms) {
            const blob = await generateRoomPdfBlob(activeExam, r, getRoomStudents(r.id), pdfVariant, pageSize, orientation);
            items.push({ fileName: `${selectedDoc}_Phong_${r.code}.pdf`, blob });
          }
          await downloadFilesAsZip(items, `HoSo_${selectedDoc}_PDF.zip`);
        }
      } else if (selectedDoc === 'schedule_all') {
        const blob = await generateSchedulePdfBlob(activeExam, schedules, rooms);
        saveAs(blob, 'Lich_Thi_Toan_Truong.pdf');
      } else {
        const rMap = new Map(rooms.map((r) => [r.id, r.code]));
        const rows = students.map((s, i) => [
          String(i + 1), s.candidateNumber, s.fullName, s.dob, s.className, rMap.get(s.roomId) ?? '',
        ]);
        const blob = await generateTablePdfBlob(
          activeExam,
          docMeta.label.replace(/^\d+\.\s*/, ''),
          ['STT', 'SBD', 'Họ và tên', 'Ngày sinh', 'Lớp', 'Phòng'],
          rows,
          pageSize,
          orientation
        );
        saveAs(blob, `${selectedDoc}.pdf`);
      }
      notify('Đã xuất tệp PDF tiếng Việt thành công.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">In và xuất hồ sơ kỳ thi</h1>
          <p className="text-sm text-[#526764]">
            Xuất file thật định dạng .xlsx, .docx, .pdf (hỗ trợ đầy đủ tiếng Việt) hoặc đóng gói ZIP nhiều phòng.
          </p>
        </div>
        <button
          onClick={() => setActiveSection('seating')}
          className="text-sm font-medium text-[#0f5c54] hover:underline whitespace-nowrap"
        >
          In sơ đồ chỗ ngồi →
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 rounded-xl border border-[#dce4e2] bg-white p-4 space-y-1">
          <div className="text-xs font-semibold text-[#526764] px-2 pb-2">Chọn loại hồ sơ</div>
          {DOC_TYPES.map((item) => (
            <button
              key={item.id}
              onClick={() => setSelectedDoc(item.id)}
              className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                selectedDoc === item.id
                  ? 'bg-[#0f5c54] text-white font-medium'
                  : 'text-[#243836] hover:bg-[#eef8f6]'
              }`}
            >
              <span className="truncate">{item.label}</span>
              <span className={`text-[11px] ml-2 shrink-0 ${selectedDoc === item.id ? 'text-white/80' : 'text-[#647a77]'}`}>
                {item.group}
              </span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-6 rounded-xl border border-[#dce4e2] bg-white p-5 space-y-4">
          <h2 className="text-base font-bold text-[#142422]">{docMeta.label}</h2>
          <p className="text-xs text-[#526764]">
            Lưu ý: Các mẫu biên bản mang nhãn "mẫu tự thiết kế" là biểu mẫu tiện ích do ứng dụng tạo để trường tùy chỉnh thêm nếu cần.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#526764]">Khổ giấy (PDF)</label>
              <select value={pageSize} onChange={(e) => setPageSize(e.target.value as 'A4' | 'A5' | 'A3')} className="mt-1 w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm">
                <option value="A4">A4</option>
                <option value="A5">A5</option>
                <option value="A3">A3</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#526764]">Chiều trang</label>
              <select value={orientation} onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')} className="mt-1 w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm">
                <option value="portrait">Trang dọc</option>
                <option value="landscape">Trang ngang</option>
              </select>
            </div>
          </div>

          {docMeta.scope === 'room' && (
            <div>
              <label className="text-xs text-[#526764]">Phạm vi phòng thi</label>
              <select value={selectedRoomId} onChange={(e) => setSelectedRoomId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-mono">
                <option value="ALL">Tất cả phòng ({rooms.length} phòng – đóng gói ZIP cho Word/PDF)</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} – {r.name} ({getRoomStudents(r.id).length} HS)
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedDoc === 'scores_summary' && subjects.length > 0 && (
            <div>
              <label className="text-xs text-[#526764]">Môn thi</label>
              <select value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)} className="mt-1 w-full rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-mono">
                {subjects.map((sub) => <option key={sub} value={sub}>{sub}</option>)}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            <button
              disabled={busy}
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f5c54] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0c4d46] disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Xuất Excel (.xlsx)
            </button>
            <button
              disabled={busy}
              onClick={() => void handleExportDocx()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#0f5c54] bg-[#eef8f6] px-4 py-2.5 text-sm font-semibold text-[#0f5c54] hover:bg-[#d9f0ec] disabled:opacity-50"
            >
              {targetRooms.length > 1 && docMeta.scope === 'room' ? <FileArchive className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
              Xuất Word (.docx)
            </button>
            <button
              disabled={busy}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#dce4e2] bg-white px-4 py-2.5 text-sm font-semibold text-[#142422] hover:bg-[#f4f7f6] disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Xuất PDF tiếng Việt
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#dce4e2] bg-white px-4 py-2.5 text-sm font-medium text-[#243836] hover:bg-[#f4f7f6]"
            >
              <Printer className="w-4 h-4" />
              In trực tiếp
            </button>
          </div>
          {busy && <p className="text-xs text-[#0f5c54]">Đang khởi tạo tệp hồ sơ, vui lòng chờ giây lát...</p>}
        </div>
      </div>
    </div>
  );
};
