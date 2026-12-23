import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Maximize2, Printer, RefreshCw, Unlock, ZoomIn, ZoomOut } from 'lucide-react';
import { useExamContext } from '../../hooks/ExamContext';
import { db } from '../../db/database';
import {
  buildAutoSeating,
  checkDuplicateSeats,
  swapTwoSeats,
} from '../../core/seating';
import { shortenVietnameseName } from '../../core/vietnamese';
import type { SeatingConfig, SeatingPattern } from '../../types/exam';

export const SeatingChartView: React.FC = () => {
  const { activeExam, rooms, students, seatingConfigs, selectedRoomIdForDetail, refreshAll, notify } =
    useExamContext();

  const [roomId, setRoomId] = useState<string>(selectedRoomIdForDetail ?? rooms[0]?.id ?? '');
  const [rows, setRows] = useState(4);
  const [cols, setCols] = useState(3);
  const [seatsPerDesk, setSeatsPerDesk] = useState(2);
  const [pattern, setPattern] = useState<SeatingPattern>('zigzagHorizontal');
  const [boardPosition, setBoardPosition] = useState<'top' | 'bottom'>('top');
  const [proctorDeskPosition, setProctorDeskPosition] = useState<'left' | 'center' | 'right'>('right');
  const [doorPosition, setDoorPosition] = useState<'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'>('topLeft');
  const [avoidSameClassAdjacent, setAvoidSameClassAdjacent] = useState(true);
  const [examCodeCount, setExamCodeCount] = useState(4);
  const [showSBD, setShowSBD] = useState(true);
  const [showName, setShowName] = useState(true);
  const [showClass, setShowClass] = useState(true);
  const [showExamCode, setShowExamCode] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<number | null>(null);
  const [dragOrder, setDragOrder] = useState<number | null>(null);

  useEffect(() => {
    if (!roomId && rooms.length > 0) setRoomId(selectedRoomIdForDetail ?? rooms[0].id);
  }, [rooms, roomId, selectedRoomIdForDetail]);

  const currentRoom = rooms.find((r) => r.id === roomId) ?? null;
  const roomStudents = useMemo(
    () => students.filter((s) => s.roomId === roomId),
    [students, roomId]
  );
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const currentConfig: SeatingConfig | null = useMemo(() => {
    if (!activeExam || !currentRoom) return null;
    return seatingConfigs.find((c) => c.id === `${activeExam.id}:${currentRoom.id}`) ?? null;
  }, [activeExam, currentRoom, seatingConfigs]);

  useEffect(() => {
    if (currentConfig) {
      setRows(currentConfig.rows);
      setCols(currentConfig.cols);
      setSeatsPerDesk(currentConfig.seatsPerDesk);
      setPattern(currentConfig.pattern);
      setBoardPosition(currentConfig.boardPosition);
      setProctorDeskPosition(currentConfig.proctorDeskPosition);
      setDoorPosition(currentConfig.doorPosition);
      setAvoidSameClassAdjacent(currentConfig.avoidSameClassAdjacent);
      setExamCodeCount(currentConfig.examCodeCount);
      setShowSBD(currentConfig.showSBD);
      setShowName(currentConfig.showName);
      setShowClass(currentConfig.showClass);
      setShowExamCode(currentConfig.showExamCode);
    }
  }, [currentConfig]);

  if (!activeExam || rooms.length === 0) {
    return (
      <div className="rounded-xl border border-[#dce4e2] bg-white p-8 text-center text-sm text-[#526764]">
        Vui lòng chia phòng thi trước khi lập sơ đồ chỗ ngồi.
      </div>
    );
  }

  const persistConfig = async (cfg: SeatingConfig) => {
    const dup = checkDuplicateSeats(cfg.seats);
    if (dup.length > 0) {
      notify('Phát hiện trùng vị trí học sinh! Thao tác đã bị hủy.', 'error');
      return;
    }
    await db.transaction('rw', [db.seatingConfigs, db.students], async () => {
      await db.seatingConfigs.put(cfg);
      for (const seat of cfg.seats) {
        if (seat.studentId) {
          await db.students.update(seat.studentId, {
            seatNumber: seat.displayOrder,
            examCode: seat.examCode,
          });
        }
      }
    });
    await refreshAll();
  };

  const handleAutoArrange = async () => {
    if (!currentRoom) return;
    const totalSeats = rows * cols * seatsPerDesk;
    if (totalSeats < roomStudents.length) {
      notify(`Số ghế (${totalSeats}) ít hơn sĩ số phòng (${roomStudents.length}). Hãy tăng số hàng hoặc cột.`, 'warning');
      return;
    }
    const cfg = buildAutoSeating(
      {
        id: `${activeExam.id}:${currentRoom.id}`,
        examId: activeExam.id,
        roomId: currentRoom.id,
        rows,
        cols,
        seatsPerDesk,
        boardPosition,
        proctorDeskPosition,
        doorPosition,
        aisleAfterCols: [],
        pattern,
        avoidSameClassAdjacent,
        examCodeCount,
        showSBD,
        showName,
        showClass,
        showExamCode,
      },
      roomStudents,
      currentConfig?.seats
    );
    await persistConfig(cfg);
    notify(
      cfg.adjacentConflicts > 0
        ? `Đã xếp chỗ xong. Còn ${cfg.adjacentConflicts} cặp cùng lớp ngồi liền kề (không thể tách thêm theo cơ cấu lớp).`
        : 'Đã xếp chỗ ngồi hoàn chỉnh (0 cặp cùng lớp liền kề).'
    );
  };

  const handleSeatClick = async (displayOrder: number) => {
    if (!currentConfig) return;
    if (selectedOrder === null) {
      setSelectedOrder(displayOrder);
      return;
    }
    if (selectedOrder === displayOrder) {
      setSelectedOrder(null);
      return;
    }
    const next = swapTwoSeats(currentConfig, selectedOrder, displayOrder, roomStudents);
    setSelectedOrder(null);
    await persistConfig(next);
    notify('Đã hoán đổi hai vị trí ngồi.');
  };

  const toggleLockSeat = async (displayOrder: number) => {
    if (!currentConfig) return;
    const next: SeatingConfig = {
      ...currentConfig,
      seats: currentConfig.seats.map((s) =>
        s.displayOrder === displayOrder ? { ...s, locked: !s.locked } : s
      ),
      updatedAt: new Date().toISOString(),
    };
    await db.seatingConfigs.put(next);
    await refreshAll();
  };

  const toggleDisableSeat = async (displayOrder: number) => {
    if (!currentConfig) return;
    const next: SeatingConfig = {
      ...currentConfig,
      seats: currentConfig.seats.map((s) =>
        s.displayOrder === displayOrder
          ? { ...s, disabled: !s.disabled, studentId: !s.disabled ? null : s.studentId }
          : s
      ),
      updatedAt: new Date().toISOString(),
    };
    await db.seatingConfigs.put(next);
    await refreshAll();
  };

  const deskHeaderBar = (
    <div className="flex items-center justify-between gap-2 text-xs text-[#526764] px-2">
      <div className="rounded border border-dashed border-[#0f5c54]/50 px-3 py-1">
        {doorPosition.startsWith('top') ? (doorPosition === 'topLeft' ? 'Cửa vào (trái)' : '') : ''}
      </div>
      <div className="rounded-lg bg-[#0f5c54] text-white px-8 py-1.5 font-semibold tracking-wide">
        BẢNG VIẾT
      </div>
      <div className="rounded border border-[#dce4e2] bg-[#fef6e0] px-3 py-1 font-medium text-[#7c4d03]">
        Bàn giám thị ({proctorDeskPosition === 'left' ? 'Trái' : proctorDeskPosition === 'center' ? 'Giữa' : 'Phải'})
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#142422]">Sơ đồ chỗ ngồi tương tác</h1>
          <p className="text-sm text-[#526764]">
            Phòng <strong>{currentRoom?.code}</strong> ({roomStudents.length} HS) · Nhấn chọn 2 ghế hoặc kéo thả để hoán đổi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={roomId}
            onChange={(e) => {
              setRoomId(e.target.value);
              setSelectedOrder(null);
            }}
            className="rounded-lg border border-[#dce4e2] bg-white px-3 py-2 text-sm font-mono font-semibold"
          >
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} ({students.filter((s) => s.roomId === r.id).length}/{r.capacity})
              </option>
            ))}
          </select>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dce4e2] bg-white px-3.5 py-2 text-sm font-medium hover:bg-[#f4f7f6]"
          >
            <Printer className="w-4 h-4" /> In sơ đồ
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="no-print rounded-xl border border-[#dce4e2] bg-white p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 items-end">
        <div>
          <label className="text-xs text-[#526764]">Số hàng</label>
          <input
            type="number"
            min={1}
            max={12}
            value={rows}
            onChange={(e) => setRows(Math.max(1, Number(e.target.value) || 4))}
            className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-xs text-[#526764]">Dãy bàn (cột)</label>
          <input
            type="number"
            min={1}
            max={8}
            value={cols}
            onChange={(e) => setCols(Math.max(1, Number(e.target.value) || 3))}
            className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-xs text-[#526764]">Ghế / bàn</label>
          <select
            value={seatsPerDesk}
            onChange={(e) => setSeatsPerDesk(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm bg-white"
          >
            <option value={1}>1 ghế/bàn</option>
            <option value={2}>2 ghế/bàn</option>
            <option value={3}>3 ghế/bàn</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-[#526764]">Kiểu đánh số</label>
          <select
            value={pattern}
            onChange={(e) => setPattern(e.target.value as SeatingPattern)}
            className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm bg-white"
          >
            <option value="rowHorizontal">Hàng ngang</option>
            <option value="colVertical">Hàng dọc</option>
            <option value="zigzagHorizontal">Zích zắc ngang</option>
            <option value="zigzagVertical">Zích zắc dọc</option>
            <option value="bySBD">Theo SBD</option>
            <option value="random">Ngẫu nhiên</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-[#526764]">Số mã đề xen kẽ</label>
          <select
            value={examCodeCount}
            onChange={(e) => setExamCodeCount(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#dce4e2] px-2.5 py-1.5 text-sm bg-white"
          >
            <option value={1}>1 mã đề</option>
            <option value={2}>2 mã đề</option>
            <option value={4}>4 mã đề</option>
            <option value={6}>6 mã đề</option>
            <option value={8}>8 mã đề</option>
          </select>
        </div>
        <button
          onClick={() => void handleAutoArrange()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0f5c54] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0c4d46] whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" /> Xếp tự động
        </button>

        <div className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[#edf2f1] text-xs">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={avoidSameClassAdjacent} onChange={(e) => setAvoidSameClassAdjacent(e.target.checked)} className="accent-[#0f5c54]" />
            Hạn chế cùng lớp ngồi liền kề
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showSBD} onChange={(e) => setShowSBD(e.target.checked)} className="accent-[#0f5c54]" />
            Hiện SBD
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} className="accent-[#0f5c54]" />
            Hiện tên
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showClass} onChange={(e) => setShowClass(e.target.checked)} className="accent-[#0f5c54]" />
            Hiện lớp
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showExamCode} onChange={(e) => setShowExamCode(e.target.checked)} className="accent-[#0f5c54]" />
            Hiện mã đề
          </label>
          <div className="ml-auto flex items-center gap-1.5">
            <button onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))} className="p-1 rounded border border-[#dce4e2]" aria-label="Thu nhỏ">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(1.4, z + 0.1))} className="p-1 rounded border border-[#dce4e2]" aria-label="Phóng to">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => document.getElementById('seating-print-area')?.requestFullscreen?.()}
              className="p-1 rounded border border-[#dce4e2]"
              aria-label="Toàn màn hình"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Print / Visual Canvas */}
      <div
        id="seating-print-area"
        className="rounded-xl border border-[#dce4e2] bg-white p-5 overflow-x-auto"
      >
        <div className="text-center mb-4">
          <div className="text-xs text-[#526764]">{activeExam.schoolName} · {activeExam.name}</div>
          <h2 className="text-lg font-bold text-[#0f5c54]">
            SƠ ĐỒ CHỖ NGỒI – PHÒNG {currentRoom?.code} ({roomStudents.length} HS)
          </h2>
          {currentConfig && (
            <p className="text-xs text-[#526764] mt-0.5">
              Số cặp cùng lớp ngồi liền kề:{' '}
              <strong className={currentConfig.adjacentConflicts > 0 ? 'text-[#c98208]' : 'text-[#137368]'}>
                {currentConfig.adjacentConflicts}
              </strong>
            </p>
          )}
        </div>

        {!currentConfig ? (
          <div className="py-12 text-center text-sm text-[#526764]">
            Chưa có sơ đồ cho phòng này. Nhấn <strong>Xếp tự động</strong> ở trên để khởi tạo sơ đồ.
          </div>
        ) : (
          <div
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
            className="space-y-4 min-w-[660px]"
          >
            {boardPosition === 'top' && deskHeaderBar}

            <div className="space-y-3">
              {Array.from({ length: currentConfig.rows }, (_, rIdx) => (
                <div key={rIdx} className="flex items-stretch justify-center gap-6">
                  {Array.from({ length: currentConfig.cols }, (_, cIdx) => (
                    <div
                      key={cIdx}
                      className="flex items-stretch gap-1.5 rounded-lg border border-[#d6e0de] bg-[#f8fbfa] p-1.5"
                    >
                      {Array.from({ length: currentConfig.seatsPerDesk }, (_, sIdx) => {
                        const seat = currentConfig.seats.find(
                          (sl) => sl.row === rIdx && sl.col === cIdx && sl.seatIndex === sIdx
                        );
                        if (!seat) return null;
                        const stu = seat.studentId ? studentMap.get(seat.studentId) : null;
                        const isSelected = selectedOrder === seat.displayOrder;
                        return (
                          <div
                            key={seat.displayOrder}
                            draggable={!seat.locked && !seat.disabled}
                            onDragStart={() => setDragOrder(seat.displayOrder)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (dragOrder !== null && dragOrder !== seat.displayOrder) {
                                const next = swapTwoSeats(currentConfig, dragOrder, seat.displayOrder, roomStudents);
                                void persistConfig(next);
                              }
                              setDragOrder(null);
                            }}
                            onClick={() => void handleSeatClick(seat.displayOrder)}
                            className={`relative w-[124px] min-h-[78px] rounded-md border p-2 text-left transition-all cursor-pointer select-none ${
                              seat.disabled
                                ? 'bg-[#e9eeed] border-[#cbd5d3] text-[#8ea39f] line-through'
                                : isSelected
                                ? 'bg-[#eff6ff] border-[#2563eb] ring-2 ring-[#2563eb]/30'
                                : seat.locked
                                ? 'bg-[#fef6e0] border-[#c98208]'
                                : stu
                                ? 'bg-white border-[#0f5c54]/30 hover:border-[#0f5c54]'
                                : 'bg-white/60 border-dashed border-[#cbd5d3]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono text-[#647a77]">
                              <span>#{seat.displayOrder}</span>
                              <div className="no-print flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => void toggleLockSeat(seat.displayOrder)}
                                  className="p-0.5 hover:text-[#0f5c54]"
                                  title={seat.locked ? 'Mở khóa ghế' : 'Khóa ghế'}
                                >
                                  {seat.locked ? <Lock className="w-3 h-3 text-[#c98208]" /> : <Unlock className="w-3 h-3" />}
                                </button>
                                <button
                                  onClick={() => void toggleDisableSeat(seat.displayOrder)}
                                  className="px-1 text-[10px] hover:text-[#dc2626]"
                                  title={seat.disabled ? 'Kích hoạt ghế' : 'Đánh dấu ghế trống'}
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                            {stu ? (
                              <div className="mt-1 space-y-0.5">
                                {showSBD && (
                                  <div className="font-mono text-xs font-bold text-[#0f5c54] truncate">
                                    {stu.candidateNumber || '—'}
                                  </div>
                                )}
                                {showName && (
                                  <div className="text-xs font-semibold text-[#142422] truncate">
                                    {shortenVietnameseName(stu.fullName)}
                                  </div>
                                )}
                                {(showClass || showExamCode) && (
                                  <div className="flex items-center justify-between text-[10.5px] text-[#526764]">
                                    <span>{showClass ? stu.className : ''}</span>
                                    {showExamCode && seat.examCode && (
                                      <span className="font-mono font-semibold text-[#c98208]">
                                        {seat.examCode}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="mt-3 text-center text-[11px] text-[#9fb2ae]">
                                {seat.disabled ? 'Không dùng' : 'Ghế trống'}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            {boardPosition === 'bottom' && deskHeaderBar}
          </div>
        )}
      </div>
    </div>
  );
};
