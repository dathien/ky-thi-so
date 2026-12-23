import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  DoorOpen,
  Grid3x3,
  LayoutGrid,
  List,
  Printer,
  Table2,
  X,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { useExamContext } from '../../hooks/ExamContext';
import { db } from '../../db/database';
import { generateRoomPdfBlob } from '../../services/pdfService';
import { compareVietnamese } from '../../core/vietnamese';
import type { ExamRoom } from '../../types/exam';

export const RoomMapView: React.FC = () => {
  const {
    activeExam,
    rooms,
    students,
    selectedRoomIdForDetail,
    setSelectedRoomIdForDetail,
    setActiveSection,
    refreshAll,
    notify,
  } = useExamContext();

  const [viewMode, setViewMode] = useState<'map' | 'list' | 'table'>('map');
  const [transferTarget, setTransferTarget] = useState<string>('');
  const [draggingStudentId, setDraggingStudentId] = useState<string | null>(null);

  const studentsByRoom = useMemo(() => {
    const map = new Map<string, typeof students>();
    rooms.forEach((r) => map.set(r.id, []));
    students.forEach((s) => {
      if (s.roomId && map.has(s.roomId)) {
        map.get(s.roomId)!.push(s);
      }
    });
    map.forEach((list) =>
      list.sort((a, b) => compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName))
    );
    return map;
  }, [rooms, students]);

  const selectedRoom: ExamRoom | null =
    rooms.find((r) => r.id === selectedRoomIdForDetail) ?? null;

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center">
        <p className="text-sm text-[#526764]">Vui lòng chọn kỳ thi để xem bản đồ phòng.</p>
      </div>
    );
  }

  const getRoomVisualState = (r: ExamRoom, count: number) => {
    if (r.disabled || r.isReserve) {
      return {
        label: r.isReserve ? 'Dự phòng' : 'Ngừng dùng',
        cls: 'border-[#cbd5d3] bg-[#f1f4f3] text-[#526764]',
        dot: '#647a77',
      };
    }
    if (count > r.capacity) {
      return {
        label: 'Vượt sức chứa',
        cls: 'border-[#dc2626] bg-[#fef2f2] text-[#991b1b]',
        dot: '#dc2626',
      };
    }
    if (r.id === selectedRoomIdForDetail) {
      return {
        label: 'Đang chọn',
        cls: 'border-[#2563eb] bg-[#eff6ff] text-[#1e40af]',
        dot: '#2563eb',
      };
    }
    const free = r.capacity - count;
    if (free > r.capacity * 0.4) {
      return {
        label: 'Còn nhiều chỗ trống',
        cls: 'border-[#c98208]/70 bg-[#fef6e0] text-[#7c4d03]',
        dot: '#c98208',
      };
    }
    return {
      label: 'Hợp lệ',
      cls: 'border-[#0f5c54]/40 bg-white text-[#142422]',
      dot: '#0f5c54',
    };
  };

  const handleMoveStudent = async (studentId: string, toRoomId: string) => {
    if (activeExam.roomsLocked) {
      notify('Phòng thi đang bị khóa. Mở khóa tại mục Chia phòng thi để chuyển học sinh.', 'warning');
      return;
    }
    const targetRoom = rooms.find((r) => r.id === toRoomId);
    if (!targetRoom || targetRoom.disabled) {
      notify('Phòng đích không hợp lệ.', 'error');
      return;
    }
    const currentCount = (studentsByRoom.get(toRoomId) ?? []).length;
    if (currentCount >= targetRoom.capacity) {
      notify(`Phòng ${targetRoom.code} đã đủ sức chứa (${currentCount}/${targetRoom.capacity}).`, 'warning');
      return;
    }
    await db.students.update(studentId, { roomId: toRoomId, seatNumber: null, updatedAt: new Date().toISOString() });
    await refreshAll();
    notify(`Đã chuyển học sinh sang phòng ${targetRoom.code}.`);
  };

  const handlePrintRoomPdf = async (room: ExamRoom) => {
    const list = studentsByRoom.get(room.id) ?? [];
    const blob = await generateRoomPdfBlob(activeExam, room, list, 'roomList', 'A4', 'portrait');
    saveAs(blob, `Danh_Sach_Phong_${room.code}.pdf`);
    notify(`Đã xuất PDF phòng ${room.code}.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Bản đồ phòng thi trực quan</h1>
          <p className="text-sm text-[#526764]">
            Nhấn vào từng phòng để xem danh sách, chuyển học sinh (hoặc kéo thả học sinh sang cửa phòng khác).
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#e8efed] p-1">
          <button
            onClick={() => setViewMode('map')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${viewMode === 'map' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'}`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Bản đồ
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${viewMode === 'list' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'}`}
          >
            <List className="w-3.5 h-3.5" /> Danh sách
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${viewMode === 'table' ? 'bg-white text-[#142422] shadow-sm' : 'text-[#526764]'}`}
          >
            <Table2 className="w-3.5 h-3.5" /> Bảng
          </button>
        </div>
      </div>

      {/* Legend (unboxed clean text, no pill boxes!) */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#526764]">
        <span><strong className="text-[#0f5c54]">Xanh lá:</strong> Hợp lệ</span>
        <span><strong className="text-[#c98208]">Vàng:</strong> Còn nhiều chỗ trống</span>
        <span><strong className="text-[#dc2626]">Đỏ:</strong> Vượt sức chứa</span>
        <span><strong className="text-[#647a77]">Xám:</strong> Dự phòng / Ngừng dùng</span>
        <span><strong className="text-[#2563eb]">Xanh dương:</strong> Đang chọn</span>
      </div>

      {rooms.length === 0 ? (
        <div className="rounded-xl border border-[#dce4e2] bg-white p-10 text-center text-sm text-[#526764]">
          Chưa có phòng thi nào được tạo. Hãy vào <strong>Chia phòng thi</strong> để bắt đầu.
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-5 ${selectedRoom ? 'xl:grid-cols-12' : ''}`}>
          <div className={selectedRoom ? 'xl:col-span-7' : ''}>
            {viewMode === 'map' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                {rooms.map((room) => {
                  const list = studentsByRoom.get(room.id) ?? [];
                  const state = getRoomVisualState(room, list.length);
                  const free = room.capacity - list.length;
                  const fillPct = Math.min(100, Math.round((list.length / Math.max(1, room.capacity)) * 100));
                  return (
                    <button
                      key={room.id}
                      onClick={() => setSelectedRoomIdForDetail(room.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (draggingStudentId) {
                          void handleMoveStudent(draggingStudentId, room.id);
                          setDraggingStudentId(null);
                        }
                      }}
                      className={`text-left rounded-xl border p-3.5 transition-all hover:shadow-sm ${state.cls}`}
                    >
                      {/* Classroom door roof visual */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-current/15">
                        <span className="font-mono text-base font-bold">{room.code}</span>
                        <DoorOpen className="w-4 h-4 opacity-70" />
                      </div>
                      <div className="mt-2 text-xs font-medium truncate">{room.name}</div>
                      <div className="text-[11px] opacity-75 truncate">{room.gradeGroup || `${room.building} · ${room.floor}`}</div>
                      <div className="mt-2.5 flex items-baseline justify-between font-mono text-xs tabular-nums">
                        <span className="font-bold text-sm">
                          {list.length}/{room.capacity}
                        </span>
                        <span className="opacity-75">Trống {Math.max(0, free)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/10 overflow-hidden">
                        <div className="h-full" style={{ width: `${fillPct}%`, backgroundColor: state.dot }} />
                      </div>
                      <div className="mt-1.5 text-[11px] font-medium opacity-80">{state.label}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {viewMode === 'list' && (
              <div className="rounded-xl border border-[#dce4e2] bg-white divide-y divide-[#edf2f1]">
                {rooms.map((room) => {
                  const list = studentsByRoom.get(room.id) ?? [];
                  const state = getRoomVisualState(room, list.length);
                  return (
                    <button
                      key={room.id}
                      onClick={() => setSelectedRoomIdForDetail(room.id)}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#f8fbfa] ${
                        room.id === selectedRoomIdForDetail ? 'bg-[#eff6ff]' : ''
                      }`}
                    >
                      <div>
                        <span className="font-mono font-bold text-[#142422]">{room.code}</span>
                        <span className="ml-2 text-sm text-[#526764]">{room.name} · {room.gradeGroup || room.building}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <span className="font-mono font-semibold tabular-nums">{list.length}/{room.capacity} HS</span>
                        <span className="font-medium" style={{ color: state.dot }}>{state.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {viewMode === 'table' && (
              <div className="rounded-xl border border-[#dce4e2] bg-white overflow-x-auto">
                <table className="w-full text-sm border-collapse min-w-[600px]">
                  <thead className="bg-[#f4f7f6] border-b border-[#dce4e2] text-xs font-semibold text-[#526764] text-left">
                    <tr>
                      <th className="py-2.5 px-3">Mã phòng</th>
                      <th className="py-2.5 px-3">Tên phòng</th>
                      <th className="py-2.5 px-3">Nhóm / Tòa</th>
                      <th className="py-2.5 px-3">Sĩ số</th>
                      <th className="py-2.5 px-3">Còn trống</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf2f1]">
                    {rooms.map((room) => {
                      const list = studentsByRoom.get(room.id) ?? [];
                      const state = getRoomVisualState(room, list.length);
                      return (
                        <tr
                          key={room.id}
                          onClick={() => setSelectedRoomIdForDetail(room.id)}
                          className="cursor-pointer hover:bg-[#f8fbfa]"
                        >
                          <td className="py-2 px-3 font-mono font-bold">{room.code}</td>
                          <td className="py-2 px-3">{room.name}</td>
                          <td className="py-2 px-3 text-xs text-[#526764]">{room.gradeGroup || `${room.building} · ${room.floor}`}</td>
                          <td className="py-2 px-3 font-mono tabular-nums">{list.length}/{room.capacity}</td>
                          <td className="py-2 px-3 font-mono tabular-nums">{Math.max(0, room.capacity - list.length)}</td>
                          <td className="py-2 px-3 text-xs font-medium" style={{ color: state.dot }}>{state.label}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detail Drawer Panel */}
          {selectedRoom && (
            <div className="xl:col-span-5 rounded-xl border border-[#dce4e2] bg-white flex flex-col max-h-[720px] overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#dce4e2] flex items-center justify-between gap-2 bg-[#f8fbfa]">
                <div>
                  <h2 className="font-bold text-[#142422] font-mono">
                    {selectedRoom.code} · {selectedRoom.name}
                  </h2>
                  <p className="text-xs text-[#526764]">
                    {(studentsByRoom.get(selectedRoom.id) ?? []).length}/{selectedRoom.capacity} học sinh · {selectedRoom.building} · {selectedRoom.floor}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedRoomIdForDetail(null)}
                  className="p-1.5 rounded hover:bg-[#e6eeec]"
                  aria-label="Đóng chi tiết phòng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 py-2.5 border-b border-[#edf2f1] flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void handlePrintRoomPdf(selectedRoom)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] px-3 py-1.5 text-xs font-medium hover:bg-[#f4f7f6]"
                >
                  <Printer className="w-3.5 h-3.5" /> In danh sách PDF
                </button>
                <button
                  onClick={() => setActiveSection('seating')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f5c54] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c4d46]"
                >
                  <Grid3x3 className="w-3.5 h-3.5" /> Xem sơ đồ chỗ ngồi
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#edf2f1]">
                {(studentsByRoom.get(selectedRoom.id) ?? []).length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#526764]">Phòng hiện chưa có học sinh.</div>
                ) : (
                  (studentsByRoom.get(selectedRoom.id) ?? []).map((st, idx) => (
                    <div
                      key={st.id}
                      draggable={!activeExam.roomsLocked}
                      onDragStart={() => setDraggingStudentId(st.id)}
                      onDragEnd={() => setDraggingStudentId(null)}
                      className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#f8fbfa] text-sm cursor-grab"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-[#647a77] w-6 tabular-nums">{idx + 1}.</span>
                          <span className="font-mono text-xs font-bold text-[#0f5c54]">{st.candidateNumber || '—'}</span>
                          <span className="font-medium truncate">{st.fullName}</span>
                        </div>
                        <div className="pl-8 text-xs text-[#647a77]">
                          Lớp {st.className} · {st.dob || '—'}{st.seatNumber ? ` · Chỗ ${st.seatNumber}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          aria-label={`Chuyển phòng cho ${st.fullName}`}
                          value={transferTarget}
                          onChange={(e) => {
                            if (e.target.value) {
                              void handleMoveStudent(st.id, e.target.value);
                              setTransferTarget('');
                            }
                          }}
                          className="rounded border border-[#dce4e2] bg-white px-1.5 py-1 text-[11px]"
                        >
                          <option value="">Chuyển...</option>
                          {rooms
                            .filter((r) => r.id !== selectedRoom.id && !r.disabled)
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.code} ({(studentsByRoom.get(r.id) ?? []).length}/{r.capacity})
                              </option>
                            ))}
                        </select>
                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#9fb2ae]" />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
