import React, { useMemo, useState } from 'react';
import { Printer, Search } from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { stripVietnameseDiacritics } from '../../core/vietnamese';

export const LookupView: React.FC = () => {
  const { activeExam, students, rooms, schedules } = useExamContext();
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const classes = useMemo(() => Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort(), [students]);

  const matches = useMemo(() => {
    const q = stripVietnameseDiacritics(query);
    if (!q && !classFilter) return [];
    return students
      .filter((s) => {
        if (classFilter && s.className !== classFilter) return false;
        if (!q) return true;
        return (
          stripVietnameseDiacritics(s.candidateNumber).includes(q) ||
          stripVietnameseDiacritics(s.studentCode).includes(q) ||
          stripVietnameseDiacritics(s.fullName).includes(q)
        );
      })
      .slice(0, 20);
  }, [students, query, classFilter]);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chọn kỳ thi để tra cứu thông tin dự thi.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="text-xl font-bold text-[#142422]">Tra cứu thông tin dự thi nội bộ</h1>
        <p className="text-sm text-[#526764]">
          Phiên bản offline chỉ tra cứu trực tiếp từ dữ liệu lưu trên thiết bị này.
        </p>
      </div>

      <div className="no-print rounded-xl border border-[#dce4e2] bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[#647a77] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập số báo danh, mã học sinh hoặc họ tên..."
            className="w-full rounded-lg border border-[#dce4e2] pl-9 pr-3 py-2.5 text-sm"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-[#dce4e2] bg-white px-3 py-2.5 text-sm"
        >
          <option value="">Tất cả lớp</option>
          {classes.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-xl border border-[#dce4e2] bg-white p-10 text-center text-sm text-[#526764]">
          {query || classFilter
            ? 'Không tìm thấy thí sinh phù hợp với từ khóa tra cứu.'
            : 'Nhập số báo danh, mã học sinh hoặc chọn lớp để tra cứu phiếu báo dự thi.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {matches.map((st) => {
            const room = roomMap.get(st.roomId);
            return (
              <div key={st.id} className="print-avoid-break rounded-xl border border-[#dce4e2] bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#edf2f1]">
                  <div>
                    <div className="text-xs text-[#526764]">{activeExam.schoolName} · {activeExam.name}</div>
                    <h3 className="text-base font-bold text-[#142422]">{st.fullName}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-[#526764]">SBD</div>
                    <div className="font-mono text-xl font-bold text-[#0f5c54]">{st.candidateNumber || '—'}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div><span className="text-[#647a77]">Lớp:</span> <strong>{st.className}</strong></div>
                  <div><span className="text-[#647a77]">Mã HS:</span> <span className="font-mono">{st.studentCode || '—'}</span></div>
                  <div><span className="text-[#647a77]">Phòng thi:</span> <strong className="font-mono text-[#0f5c54]">{room?.code || 'Chưa xếp'}</strong></div>
                  <div><span className="text-[#647a77]">Chỗ ngồi:</span> <strong className="font-mono">{st.seatNumber ?? '—'}</strong></div>
                </div>
                {schedules.length > 0 && (
                  <div className="pt-2 border-t border-[#edf2f1] text-xs space-y-1">
                    <div className="font-semibold text-[#526764]">Lịch thi các môn:</div>
                    {schedules
                      .filter((sc) => sc.grades.length === 0 || sc.grades.includes(st.grade))
                      .map((sc) => (
                        <div key={sc.id} className="flex justify-between">
                          <span>{sc.subjectName}</span>
                          <span className="font-mono">{sc.date} · {sc.startTime}–{sc.endTime}</span>
                        </div>
                      ))}
                  </div>
                )}
                <div className="no-print pt-1 flex justify-end">
                  <button
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f5c54] hover:underline"
                  >
                    <Printer className="w-3.5 h-3.5" /> In phiếu dự thi
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
