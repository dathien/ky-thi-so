import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCheck, Download, QrCode, Search, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useExamContext } from '../../hooks/ExamContext';
import { db } from '../../db/database';
import { exportAttendancePapersExcel } from '../../services/excelService';
import { DEFAULT_ATTENDANCE_STATUSES } from '../../types/exam';
import { compareVietnamese, stripVietnameseDiacritics } from '../../core/vietnamese';

export const AttendancePapersView: React.FC<{ mode: 'attendance' | 'papers' }> = ({ mode }) => {
  const { activeExam, rooms, schedules, students, attendance, papers, refreshAll, notify } =
    useExamContext();

  const [scheduleId, setScheduleId] = useState(schedules[0]?.id ?? '');
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [qrModal, setQrModal] = useState<{ sbd: string; name: string; dataUrl: string } | null>(null);

  const effectiveScheduleId = scheduleId || schedules[0]?.id || 'default';
  const effectiveRoomId = roomId || rooms[0]?.id || '';

  const roomStudents = useMemo(() => {
    const q = stripVietnameseDiacritics(search);
    return students
      .filter((s) => !effectiveRoomId || s.roomId === effectiveRoomId)
      .filter((s) => {
        if (!q) return true;
        return stripVietnameseDiacritics(`${s.candidateNumber} ${s.fullName} ${s.className}`).includes(q);
      })
      .sort((a, b) => compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName));
  }, [students, effectiveRoomId, search]);

  const attMap = useMemo(() => {
    const m = new Map<string, typeof attendance[number]>();
    attendance.filter((a) => a.scheduleId === effectiveScheduleId).forEach((a) => m.set(a.studentId, a));
    return m;
  }, [attendance, effectiveScheduleId]);

  const paperMap = useMemo(() => {
    const m = new Map<string, typeof papers[number]>();
    papers.filter((p) => p.scheduleId === effectiveScheduleId).forEach((p) => m.set(p.studentId, p));
    return m;
  }, [papers, effectiveScheduleId]);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chọn kỳ thi để điểm danh và thu bài.
      </div>
    );
  }

  const statuses = [...DEFAULT_ATTENDANCE_STATUSES, ...(activeExam.customAttendanceStatuses ?? [])];

  const presentCount = roomStudents.filter((s) => {
    const st = attMap.get(s.id)?.status;
    return st === 'Có mặt' || st === 'Đến muộn';
  }).length;
  const absentCount = roomStudents.filter((s) => {
    const st = attMap.get(s.id)?.status;
    return st === 'Vắng có phép' || st === 'Vắng không phép';
  }).length;
  const submittedCount = roomStudents.filter((s) => paperMap.get(s.id)?.submitted).length;
  const totalSheets = roomStudents.reduce((acc, s) => acc + (paperMap.get(s.id)?.sheetCount ?? 0), 0);
  const paperMismatch = presentCount > 0 && submittedCount !== presentCount;

  const setAttendanceStatus = async (studentId: string, rId: string, status: string) => {
    const id = `${activeExam.id}:${effectiveScheduleId}:${studentId}`;
    const existing = attMap.get(studentId);
    await db.attendance.put({
      id,
      examId: activeExam.id,
      scheduleId: effectiveScheduleId,
      roomId: rId,
      studentId,
      status,
      note: existing?.note ?? '',
      updatedAt: new Date().toISOString(),
    });
    await refreshAll();
  };

  const handleBulkMarkPresent = async () => {
    const now = new Date().toISOString();
    await db.attendance.bulkPut(
      roomStudents.map((s) => ({
        id: `${activeExam.id}:${effectiveScheduleId}:${s.id}`,
        examId: activeExam.id,
        scheduleId: effectiveScheduleId,
        roomId: s.roomId,
        studentId: s.id,
        status: 'Có mặt',
        note: attMap.get(s.id)?.note ?? '',
        updatedAt: now,
      }))
    );
    await refreshAll();
    notify(`Đã điểm danh "Có mặt" cho ${roomStudents.length} học sinh.`);
  };

  const updatePaper = async (
    studentId: string,
    rId: string,
    patch: { submitted?: boolean; sheetCount?: number; examCode?: string; note?: string }
  ) => {
    const id = `${activeExam.id}:${effectiveScheduleId}:${studentId}`;
    const existing = paperMap.get(studentId);
    const stu = roomStudents.find((s) => s.id === studentId);
    await db.papers.put({
      id,
      examId: activeExam.id,
      scheduleId: effectiveScheduleId,
      roomId: rId,
      studentId,
      examCode: patch.examCode ?? existing?.examCode ?? stu?.examCode ?? '',
      sheetCount: patch.sheetCount ?? existing?.sheetCount ?? 1,
      paperCount: (patch.submitted ?? existing?.submitted) ? 1 : 0,
      submitted: patch.submitted ?? existing?.submitted ?? false,
      note: patch.note ?? existing?.note ?? '',
      updatedAt: new Date().toISOString(),
    });
    await refreshAll();
  };

  const handleBulkSubmitPapers = async () => {
    const now = new Date().toISOString();
    const presentStudents = roomStudents.filter((s) => {
      const st = attMap.get(s.id)?.status;
      return st !== 'Vắng có phép' && st !== 'Vắng không phép';
    });
    await db.papers.bulkPut(
      presentStudents.map((s) => {
        const existing = paperMap.get(s.id);
        return {
          id: `${activeExam.id}:${effectiveScheduleId}:${s.id}`,
          examId: activeExam.id,
          scheduleId: effectiveScheduleId,
          roomId: s.roomId,
          studentId: s.id,
          examCode: existing?.examCode || s.examCode,
          sheetCount: existing?.sheetCount || 1,
          paperCount: 1,
          submitted: true,
          note: existing?.note ?? '',
          updatedAt: now,
        };
      })
    );
    await refreshAll();
    notify(`Đã đánh dấu nộp bài cho ${presentStudents.length} thí sinh.`);
  };

  const showStudentQR = async (sbd: string, name: string) => {
    // Privacy rule: ONLY examId and candidateNumber (no DOB or sensitive PII)
    const payload = JSON.stringify({ examId: activeExam.id, sbd });
    const dataUrl = await QRCode.toDataURL(payload, { width: 220, margin: 1 });
    setQrModal({ sbd, name, dataUrl });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">
            {mode === 'attendance' ? 'Điểm danh phòng thi' : 'Thu bài thi & đối chiếu'}
          </h1>
          <p className="text-sm text-[#526764]">
            Hỗ trợ tìm nhanh theo số báo danh, thao tác hàng loạt và cảnh báo lệch số lượng bài thu.
          </p>
        </div>
        <button
          onClick={() => exportAttendancePapersExcel(roomStudents, Array.from(attMap.values()), Array.from(paperMap.values()), rooms)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium hover:bg-[#f4f7f6]"
        >
          <Download className="w-4 h-4" /> Xuất Excel đối chiếu
        </button>
      </div>

      {/* Filters & summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <select
          value={effectiveScheduleId}
          onChange={(e) => setScheduleId(e.target.value)}
          className="rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm"
        >
          {schedules.length === 0 ? (
            <option value="default">Môn thi chung</option>
          ) : (
            schedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.date} · {s.period} · {s.subjectName}
              </option>
            ))
          )}
        </select>
        <select
          value={effectiveRoomId}
          onChange={(e) => setRoomId(e.target.value)}
          className="rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-mono"
        >
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>{r.code} – {r.name}</option>
          ))}
        </select>
        <div className="relative">
          <Search className="w-4 h-4 text-[#647a77] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nhanh theo SBD hoặc họ tên..."
            className="w-full rounded-lg border border-[#dce4e2] bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#dce4e2] bg-white p-3.5">
          <div className="text-xs text-[#526764]">Có mặt</div>
          <div className="font-mono text-2xl font-bold text-[#0f5c54] tabular-nums">{presentCount}</div>
        </div>
        <div className="rounded-xl border border-[#dce4e2] bg-white p-3.5">
          <div className="text-xs text-[#526764]">Vắng thi</div>
          <div className="font-mono text-2xl font-bold text-[#c98208] tabular-nums">{absentCount}</div>
        </div>
        <div className="rounded-xl border border-[#dce4e2] bg-white p-3.5">
          <div className="text-xs text-[#526764]">Đã nộp bài</div>
          <div className={`font-mono text-2xl font-bold tabular-nums ${paperMismatch ? 'text-[#dc2626]' : 'text-[#137368]'}`}>
            {submittedCount}
          </div>
        </div>
        <div className="rounded-xl border border-[#dce4e2] bg-white p-3.5">
          <div className="text-xs text-[#526764]">Tổng số tờ giấy</div>
          <div className="font-mono text-2xl font-bold text-[#142422] tabular-nums">{totalSheets}</div>
        </div>
      </div>

      {paperMismatch && (
        <div className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-sm text-[#991b1b] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Cảnh báo lệch số lượng: Có mặt <strong>{presentCount}</strong> thí sinh nhưng đã thu <strong>{submittedCount}</strong> bài thi.
          </span>
        </div>
      )}

      <div className="flex justify-end">
        {mode === 'attendance' ? (
          <button onClick={() => void handleBulkMarkPresent()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">
            <CheckCheck className="w-4 h-4" /> Đánh dấu tất cả Có mặt
          </button>
        ) : (
          <button onClick={() => void handleBulkSubmitPapers()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">
            <CheckCheck className="w-4 h-4" /> Đánh dấu tất cả Đã nộp
          </button>
        )}
      </div>

      <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[700px]">
          <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
            <tr>
              <th className="py-2.5 px-3 w-12">STT</th>
              <th className="py-2.5 px-3">SBD</th>
              <th className="py-2.5 px-3">Họ và tên</th>
              <th className="py-2.5 px-3">Lớp</th>
              {mode === 'attendance' ? (
                <>
                  <th className="py-2.5 px-3">Trạng thái điểm danh</th>
                  <th className="py-2.5 px-3 w-16">QR</th>
                </>
              ) : (
                <>
                  <th className="py-2.5 px-3">Mã đề</th>
                  <th className="py-2.5 px-3 w-24">Số tờ</th>
                  <th className="py-2.5 px-3">Nộp bài</th>
                  <th className="py-2.5 px-3">Ghi chú</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf2f1]">
            {roomStudents.map((s, idx) => {
              const att = attMap.get(s.id);
              const pp = paperMap.get(s.id);
              return (
                <tr key={s.id} className="hover:bg-[#f8fbfa]">
                  <td className="py-2 px-3 font-mono text-xs text-[#647a77] tabular-nums">{idx + 1}</td>
                  <td className="py-2 px-3 font-mono font-bold text-[#0f5c54]">{s.candidateNumber || '—'}</td>
                  <td className="py-2 px-3 font-medium">{s.fullName}</td>
                  <td className="py-2 px-3">{s.className}</td>
                  {mode === 'attendance' ? (
                    <>
                      <td className="py-2 px-3">
                        <select
                          value={att?.status ?? 'Chưa điểm danh'}
                          onChange={(e) => void setAttendanceStatus(s.id, s.roomId, e.target.value)}
                          className="rounded border border-[#dce4e2] bg-white px-2 py-1 text-xs font-medium"
                        >
                          {statuses.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <button
                          onClick={() => void showStudentQR(s.candidateNumber || s.studentCode, s.fullName)}
                          className="p-1.5 rounded border border-[#dce4e2] hover:bg-[#eef8f6]"
                          title="Tạo mã QR (chỉ gồm mã kỳ thi và SBD)"
                        >
                          <QrCode className="w-4 h-4 text-[#0f5c54]" />
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-2 px-3">
                        <input
                          value={pp?.examCode ?? s.examCode}
                          onChange={(e) => void updatePaper(s.id, s.roomId, { examCode: e.target.value })}
                          className="w-20 rounded border border-[#dce4e2] px-2 py-1 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={pp?.sheetCount ?? 1}
                          onChange={(e) => void updatePaper(s.id, s.roomId, { sheetCount: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-16 rounded border border-[#dce4e2] px-2 py-1 text-xs font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <label className="inline-flex items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={Boolean(pp?.submitted)}
                            onChange={(e) => void updatePaper(s.id, s.roomId, { submitted: e.target.checked })}
                            className="accent-[#0f5c54]"
                          />
                          {pp?.submitted ? 'Đã nộp' : 'Chưa nộp'}
                        </label>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          value={pp?.note ?? ''}
                          onChange={(e) => void updatePaper(s.id, s.roomId, { note: e.target.value })}
                          placeholder="Ghi chú..."
                          className="w-full rounded border border-[#dce4e2] px-2 py-1 text-xs"
                        />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {qrModal && (
        <div className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-xs rounded-xl bg-white p-6 text-center shadow-2xl border border-[#dce4e2]">
            <div className="flex justify-end">
              <button onClick={() => setQrModal(null)}><X className="w-4 h-4 text-[#526764]" /></button>
            </div>
            <img src={qrModal.dataUrl} alt={`QR SBD ${qrModal.sbd}`} className="mx-auto mt-2" />
            <div className="mt-2 font-mono text-lg font-bold text-[#0f5c54]">{qrModal.sbd}</div>
            <div className="text-sm font-medium text-[#142422]">{qrModal.name}</div>
            <p className="mt-2 text-[11px] text-[#647a77]">
              Mã QR chỉ chứa mã kỳ thi và số báo danh để bảo vệ thông tin cá nhân học sinh.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
