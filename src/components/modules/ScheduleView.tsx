import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, Plus, Printer, Trash2 } from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { createId, db } from '../../db/database';
import { calculateEndTime, detectScheduleConflicts } from '../../core/scheduling';
import { exportScheduleExcel } from '../../services/excelService';
import { generateSchedulePdfBlob } from '../../services/pdfService';
import type { ExamScheduleItem, ExamSessionPeriod } from '../../types/exam';

export const ScheduleView: React.FC = () => {
  const { activeExam, schedules, rooms, students, proctorAssignments, refreshAll, notify, confirm } =
    useExamContext();
  const [viewMode, setViewMode] = useState<'table' | 'week'>('table');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    subjectCode: '',
    subjectName: '',
    date: activeExam?.startDate || '2026-12-28',
    period: 'Sáng' as ExamSessionPeriod,
    sessionCode: 'CA1',
    gatherTime: '07:00',
    distributeTime: '07:25',
    startTime: '07:30',
    durationMinutes: 90,
    examType: 'Bắt buộc' as ExamScheduleItem['examType'],
    format: 'Tự luận' as ExamScheduleItem['format'],
    gradesText: '10, 11, 12',
    notes: '',
  });

  const conflicts = useMemo(
    () => detectScheduleConflicts(schedules, rooms, students, proctorAssignments),
    [schedules, rooms, students, proctorAssignments]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<string, ExamScheduleItem[]>();
    schedules.forEach((s) => {
      map.set(s.date, [...(map.get(s.date) ?? []), s]);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [schedules]);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chọn kỳ thi để quản lý lịch thi.
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subjectName.trim()) {
      notify('Vui lòng nhập tên môn thi.', 'warning');
      return;
    }
    const endTime = calculateEndTime(form.startTime, form.durationMinutes);
    const item: ExamScheduleItem = {
      id: createId('sch'),
      examId: activeExam.id,
      subjectCode: form.subjectCode.trim().toUpperCase() || form.subjectName.trim().slice(0, 4).toUpperCase(),
      subjectName: form.subjectName.trim(),
      date: form.date,
      period: form.period,
      sessionCode: form.sessionCode.trim() || `CA${schedules.length + 1}`,
      gatherTime: form.gatherTime,
      distributeTime: form.distributeTime,
      startTime: form.startTime,
      durationMinutes: Number(form.durationMinutes) || 60,
      endTime,
      examType: form.examType,
      format: form.format,
      grades: form.gradesText.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean),
      classNames: [],
      roomIds: [],
      notes: form.notes.trim(),
    };
    await db.schedules.put(item);
    setShowForm(false);
    await refreshAll();
    notify(`Đã thêm lịch thi môn ${item.subjectName}.`);
  };

  const handleDelete = async (item: ExamScheduleItem) => {
    const ok = await confirm({
      title: `Xóa ca thi ${item.subjectName}?`,
      message: 'Các phân công giám thị gắn với ca thi này cũng sẽ bị xóa.',
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (!ok) return;
    await db.transaction('rw', [db.schedules, db.proctorAssignments], async () => {
      await db.schedules.delete(item.id);
      await db.proctorAssignments.where('scheduleId').equals(item.id).delete();
    });
    await refreshAll();
  };

  const handleExportPdf = async () => {
    const blob = await generateSchedulePdfBlob(activeExam, schedules, rooms);
    saveAs(blob, `Lich_Thi_${activeExam.academicYear}.pdf`);
    notify('Đã xuất lịch thi PDF.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Quản lý lịch thi</h1>
          <p className="text-sm text-[#526764]">
            Tự động tính giờ kết thúc và phát hiện trùng lịch học sinh, phòng thi, giám thị.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#e8efed] p-1">
            <button onClick={() => setViewMode('table')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${viewMode === 'table' ? 'bg-white shadow-sm' : 'text-[#526764]'}`}>
              Dạng bảng
            </button>
            <button onClick={() => setViewMode('week')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${viewMode === 'week' ? 'bg-white shadow-sm' : 'text-[#526764]'}`}>
              Lịch ngày/tuần
            </button>
          </div>
          {schedules.length > 0 && (
            <>
              <button onClick={() => exportScheduleExcel(schedules, rooms)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-xs font-medium hover:bg-[#f4f7f6]">
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <button onClick={() => void handleExportPdf()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-xs font-medium hover:bg-[#f4f7f6]">
                <Printer className="w-3.5 h-3.5" /> PDF
              </button>
            </>
          )}
          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46]"
          >
            <Plus className="w-4 h-4" /> Thêm ca thi
          </button>
        </div>
      </div>

      {conflicts.length > 0 && (
        <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 space-y-1.5 text-sm text-[#991b1b]">
          <div className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Phát hiện {conflicts.length} xung đột lịch thi cần xử lý:
          </div>
          {conflicts.map((c, i) => (
            <div key={i} className="text-xs pl-6">• {c.message}</div>
          ))}
        </div>
      )}

      {viewMode === 'table' ? (
        <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
              <tr>
                <th className="py-2.5 px-3">Ngày thi</th>
                <th className="py-2.5 px-3">Buổi / Ca</th>
                <th className="py-2.5 px-3">Môn thi</th>
                <th className="py-2.5 px-3">Tập trung / Phát đề</th>
                <th className="py-2.5 px-3">Giờ làm bài</th>
                <th className="py-2.5 px-3">Thời lượng</th>
                <th className="py-2.5 px-3">Hình thức</th>
                <th className="py-2.5 px-3">Khối</th>
                <th className="py-2.5 px-3 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2f1]">
              {schedules.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-[#526764]">
                    Chưa có lịch thi nào. Nhấn <strong>Thêm ca thi</strong> để lập lịch.
                  </td>
                </tr>
              ) : (
                schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-[#f8fbfa]">
                    <td className="py-2.5 px-3 font-mono text-xs">{s.date}</td>
                    <td className="py-2.5 px-3 text-xs">{s.period} · {s.sessionCode}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#142422]">{s.subjectName} <span className="font-mono text-xs text-[#647a77]">({s.subjectCode})</span></td>
                    <td className="py-2.5 px-3 font-mono text-xs text-[#526764]">{s.gatherTime} / {s.distributeTime}</td>
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-[#0f5c54]">{s.startTime} – {s.endTime}</td>
                    <td className="py-2.5 px-3 font-mono text-xs tabular-nums">{s.durationMinutes} phút</td>
                    <td className="py-2.5 px-3 text-xs">{s.format}</td>
                    <td className="py-2.5 px-3 text-xs">{s.grades.join(', ') || 'Tất cả'}</td>
                    <td className="py-2.5 px-3">
                      <button onClick={() => void handleDelete(s)} className="text-[#b91c1c] hover:bg-[#fef2f2] p-1 rounded" aria-label="Xóa ca thi">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groupedByDate.map(([date, list]) => (
            <div key={date} className="rounded-xl border border-[#dce4e2] bg-white overflow-hidden">
              <div className="bg-[#f4f7f6] border-b border-[#dce4e2] px-4 py-2.5 font-mono font-bold text-sm text-[#0f5c54]">
                Ngày {date}
              </div>
              <div className="divide-y divide-[#edf2f1] p-3 space-y-2">
                {list.map((s) => (
                  <div key={s.id} className="pt-2 first:pt-0">
                    <div className="flex justify-between items-baseline">
                      <span className="font-semibold text-[#142422]">{s.subjectName}</span>
                      <span className="font-mono text-xs text-[#0f5c54]">{s.startTime}–{s.endTime}</span>
                    </div>
                    <div className="text-xs text-[#526764]">
                      {s.period} · {s.format} · {s.durationMinutes} phút · Khối {s.grades.join(', ') || 'Tất cả'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/45 p-4">
          <form onSubmit={(e) => void handleSave(e)} className="w-full max-w-xl rounded-xl bg-white p-6 shadow-2xl border border-[#dce4e2] space-y-3.5">
            <h2 className="text-base font-bold text-[#142422]">Thêm môn / ca thi</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[#526764]">Tên môn thi *</label>
                <input required value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} placeholder="Toán, Ngữ văn..." className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Mã môn</label>
                <input value={form.subjectCode} onChange={(e) => setForm({ ...form, subjectCode: e.target.value })} placeholder="TOAN, VAN..." className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Ngày thi</label>
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Buổi thi</label>
                <select value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value as ExamSessionPeriod })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white">
                  <option value="Sáng">Sáng</option>
                  <option value="Chiều">Chiều</option>
                  <option value="Tối">Tối</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[#526764]">Giờ tập trung</label>
                <input type="time" value={form.gatherTime} onChange={(e) => setForm({ ...form, gatherTime: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Giờ phát đề</label>
                <input type="time" value={form.distributeTime} onChange={(e) => setForm({ ...form, distributeTime: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Giờ bắt đầu</label>
                <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Thời gian làm bài (phút)</label>
                <input type="number" min={10} max={300} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) || 60 })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm font-mono tabular-nums" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Giờ kết thúc (tự tính)</label>
                <input readOnly value={calculateEndTime(form.startTime, form.durationMinutes)} className="mt-1 w-full rounded-lg border border-[#dce4e2] bg-[#f4f7f6] px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs text-[#526764]">Hình thức</label>
                <select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as ExamScheduleItem['format'] })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white">
                  <option value="Tự luận">Tự luận</option>
                  <option value="Trắc nghiệm">Trắc nghiệm</option>
                  <option value="Kết hợp">Kết hợp</option>
                  <option value="Thực hành">Thực hành</option>
                  <option value="Vấn đáp">Vấn đáp</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[#526764]">Loại môn</label>
                <select value={form.examType} onChange={(e) => setForm({ ...form, examType: e.target.value as ExamScheduleItem['examType'] })} className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm bg-white">
                  <option value="Bắt buộc">Bắt buộc</option>
                  <option value="Tự chọn">Tự chọn</option>
                  <option value="Tổ hợp">Tổ hợp</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[#526764]">Khối dự thi</label>
                <input value={form.gradesText} onChange={(e) => setForm({ ...form, gradesText: e.target.value })} placeholder="10, 11, 12" className="mt-1 w-full rounded-lg border border-[#dce4e2] px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-[#dce4e2] px-4 py-2 text-sm">Hủy</button>
              <button type="submit" className="rounded-lg bg-[#0f5c54] px-4 py-2 text-sm font-semibold text-white">Lưu ca thi</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
