import type { SeatSlot, SeatingConfig, SeatingPattern, Student } from '../types/exam';
import { compareVietnamese, seededShuffle } from './vietnamese';

export function buildSeatOrder(
  rows: number,
  cols: number,
  seatsPerDesk: number,
  pattern: SeatingPattern
): { row: number; col: number; seatIndex: number; displayOrder: number }[] {
  const totalCols = cols * seatsPerDesk;
  const cells: { row: number; col: number; seatIndex: number }[] = [];

  if (pattern === 'colVertical' || pattern === 'zigzagVertical') {
    for (let c = 0; c < totalCols; c++) {
      const reverse = pattern === 'zigzagVertical' && c % 2 === 1;
      for (let r = 0; r < rows; r++) {
        const rr = reverse ? rows - 1 - r : r;
        cells.push({
          row: rr,
          col: Math.floor(c / seatsPerDesk),
          seatIndex: c % seatsPerDesk,
        });
      }
    }
  } else {
    for (let r = 0; r < rows; r++) {
      const reverse = pattern === 'zigzagHorizontal' && r % 2 === 1;
      for (let c = 0; c < totalCols; c++) {
        const cc = reverse ? totalCols - 1 - c : c;
        cells.push({
          row: r,
          col: Math.floor(cc / seatsPerDesk),
          seatIndex: cc % seatsPerDesk,
        });
      }
    }
  }

  return cells.map((cell, idx) => ({ ...cell, displayOrder: idx + 1 }));
}

export function generateExamCodes(count: number): string[] {
  const n = Math.max(1, Math.min(20, Math.floor(count || 1)));
  if (n === 1) return ['101'];
  return Array.from({ length: n }, (_, i) => String(101 + i));
}

export function countAdjacentSameClassConflicts(
  seats: SeatSlot[],
  seatsPerDesk: number,
  studentMap: Map<string, Student>
): number {
  const grid = new Map<string, SeatSlot>();
  for (const s of seats) {
    const absCol = s.col * seatsPerDesk + s.seatIndex;
    grid.set(`${s.row}:${absCol}`, s);
  }
  let conflicts = 0;
  for (const s of seats) {
    if (!s.studentId) continue;
    const stu = studentMap.get(s.studentId);
    if (!stu?.className) continue;
    const absCol = s.col * seatsPerDesk + s.seatIndex;
    // Check right neighbor and bottom neighbor (avoid double counting)
    const right = grid.get(`${s.row}:${absCol + 1}`);
    if (right?.studentId) {
      const rStu = studentMap.get(right.studentId);
      if (rStu?.className === stu.className) conflicts++;
    }
    const bottom = grid.get(`${s.row + 1}:${absCol}`);
    if (bottom?.studentId) {
      const bStu = studentMap.get(bottom.studentId);
      if (bStu?.className === stu.className) conflicts++;
    }
  }
  return conflicts;
}

export function buildAutoSeating(
  config: Omit<SeatingConfig, 'seats' | 'adjacentConflicts' | 'updatedAt'>,
  roomStudents: Student[],
  existingSeats?: SeatSlot[]
): SeatingConfig {
  const studentMap = new Map(roomStudents.map((s) => [s.id, s]));
  const ordered = buildSeatOrder(config.rows, config.cols, config.seatsPerDesk, config.pattern);

  // Preserve disabled & locked seats if compatible
  const existingMap = new Map<string, SeatSlot>();
  (existingSeats ?? []).forEach((s) => {
    existingMap.set(`${s.row}:${s.col}:${s.seatIndex}`, s);
  });

  const seats: SeatSlot[] = ordered.map((cell) => {
    const prev = existingMap.get(`${cell.row}:${cell.col}:${cell.seatIndex}`);
    const validLockedStudent =
      prev?.locked && prev.studentId && studentMap.has(prev.studentId) ? prev.studentId : null;
    return {
      ...cell,
      studentId: validLockedStudent,
      locked: Boolean(validLockedStudent),
      disabled: Boolean(prev?.disabled),
      examCode: '',
    };
  });

  const lockedIds = new Set(seats.map((s) => s.studentId).filter(Boolean) as string[]);
  let unassigned = roomStudents.filter((s) => !lockedIds.has(s.id));

  if (config.pattern === 'random') {
    unassigned = seededShuffle(unassigned, 2026 + config.rows * 31 + config.cols);
  } else {
    unassigned = [...unassigned].sort((a, b) =>
      compareVietnamese(a.candidateNumber || a.fullName, b.candidateNumber || b.fullName)
    );
  }

  const availableSeats = seats.filter((s) => !s.disabled && !s.locked);

  if (config.avoidSameClassAdjacent && unassigned.length > 1) {
    // Greedy placement minimizing adjacent same-class conflicts
    const grid = new Map<string, SeatSlot>();
    seats.forEach((s) => grid.set(`${s.row}:${s.col * config.seatsPerDesk + s.seatIndex}`, s));

    const remaining = [...unassigned];
    for (const seat of availableSeats) {
      if (remaining.length === 0) break;
      const absCol = seat.col * config.seatsPerDesk + seat.seatIndex;
      const neighborClasses = new Set<string>();
      const dirs = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ];
      for (const [dr, dc] of dirs) {
        const nb = grid.get(`${seat.row + dr}:${absCol + dc}`);
        if (nb?.studentId) {
          const st = studentMap.get(nb.studentId);
          if (st?.className) neighborClasses.add(st.className);
        }
      }
      const bestIdx = remaining.findIndex((st) => !neighborClasses.has(st.className));
      const pickIdx = bestIdx >= 0 ? bestIdx : 0;
      seat.studentId = remaining.splice(pickIdx, 1)[0].id;
    }
  } else {
    availableSeats.forEach((seat, idx) => {
      seat.studentId = unassigned[idx]?.id ?? null;
    });
  }

  // Interleave exam codes across grid (row + col) % codeCount to prevent adjacent identical codes!
  const codes = generateExamCodes(config.examCodeCount);
  seats.forEach((seat) => {
    if (seat.studentId) {
      const absCol = seat.col * config.seatsPerDesk + seat.seatIndex;
      seat.examCode = codes[(seat.row + absCol) % codes.length];
    } else {
      seat.examCode = '';
    }
  });

  const conflicts = countAdjacentSameClassConflicts(seats, config.seatsPerDesk, studentMap);

  return {
    ...config,
    seats,
    adjacentConflicts: conflicts,
    updatedAt: new Date().toISOString(),
  };
}

export function swapTwoSeats(
  config: SeatingConfig,
  orderA: number,
  orderB: number,
  students: Student[]
): SeatingConfig {
  const seats = config.seats.map((s) => ({ ...s }));
  const a = seats.find((s) => s.displayOrder === orderA);
  const b = seats.find((s) => s.displayOrder === orderB);
  if (!a || !b || a.disabled || b.disabled || a.locked || b.locked) return config;

  const tmp = a.studentId;
  a.studentId = b.studentId;
  b.studentId = tmp;

  const codes = generateExamCodes(config.examCodeCount);
  [a, b].forEach((s) => {
    if (s.studentId) {
      const absCol = s.col * config.seatsPerDesk + s.seatIndex;
      s.examCode = codes[(s.row + absCol) % codes.length];
    } else {
      s.examCode = '';
    }
  });

  const studentMap = new Map(students.map((st) => [st.id, st]));
  return {
    ...config,
    seats,
    adjacentConflicts: countAdjacentSameClassConflicts(seats, config.seatsPerDesk, studentMap),
    updatedAt: new Date().toISOString(),
  };
}

export function checkDuplicateSeats(seats: SeatSlot[]): string[] {
  const seen = new Map<string, number>();
  for (const s of seats) {
    if (!s.studentId) continue;
    seen.set(s.studentId, (seen.get(s.studentId) ?? 0) + 1);
  }
  return Array.from(seen.entries())
    .filter(([, count]) => count > 1)
    .map(([id]) => id);
}
