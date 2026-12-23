import { createId } from '../db/database';
import type { AllocationConfig, ExamRoom, Student } from '../types/exam';
import { compareVietnamese } from './vietnamese';
import { sortStudents } from './numbering';

export interface AllocationInvariantReport {
  valid: boolean;
  totalEligible: number;
  totalAssigned: number;
  unassignedCount: number;
  duplicateStudentIds: string[];
  overCapacityRooms: { roomCode: string; count: number; capacity: number }[];
  usedLockedRooms: string[];
  duplicateRoomCodes: string[];
  warnings: string[];
  errors: string[];
}

export interface AllocationResult {
  rooms: ExamRoom[];
  studentRoomMap: Record<string, string>; // studentId -> roomId
  invariants: AllocationInvariantReport;
  summary: {
    groupName: string;
    studentCount: number;
    roomCount: number;
    capacities: number[];
    distribution: string;
  }[];
}

/**
 * Pure balanced target size computation for N students into R rooms of max capacity C.
 * Guarantees sum === N and max - min <= 1.
 */
export function computeBalancedRoomSizes(totalStudents: number, roomCount: number): number[] {
  if (totalStudents <= 0 || roomCount <= 0) return [];
  const q = Math.floor(totalStudents / roomCount);
  const r = totalStudents % roomCount;
  const sizes: number[] = [];
  for (let i = 0; i < roomCount; i++) {
    sizes.push(i < r ? q + 1 : q);
  }
  return sizes;
}

/**
 * Compute fill-sequential room sizes for N students with capacity C.
 */
export function computeFillRoomSizes(totalStudents: number, capacity: number): number[] {
  if (totalStudents <= 0 || capacity <= 0) return [];
  const sizes: number[] = [];
  let remaining = totalStudents;
  while (remaining > 0) {
    const take = Math.min(remaining, capacity);
    sizes.push(take);
    remaining -= take;
  }
  return sizes;
}

/**
 * Interleave students by className so consecutive students in list come from different classes.
 * Prevents concentrating students from the same class in the same room.
 */
function interleaveByClass(students: Student[]): Student[] {
  const buckets = new Map<string, Student[]>();
  for (const s of students) {
    const key = s.className || 'Khác';
    buckets.set(key, [...(buckets.get(key) ?? []), s]);
  }
  // Sort class buckets by descending size for maximal spread
  const orderedKeys = Array.from(buckets.keys()).sort((a, b) => {
    const diff = (buckets.get(b)?.length ?? 0) - (buckets.get(a)?.length ?? 0);
    return diff !== 0 ? diff : compareVietnamese(a, b);
  });

  const result: Student[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const k of orderedKeys) {
      const list = buckets.get(k);
      if (list && list.length > 0) {
        result.push(list.shift()!);
        added = true;
      }
    }
  }
  return result;
}

export function allocateRooms(
  examId: string,
  allStudents: Student[],
  existingRooms: ExamRoom[],
  config: AllocationConfig
): AllocationResult {
  const eligibleStudents = allStudents.filter((s) => s.eligible !== false);

  // TC01: 0 students -> do not create rooms, do not error
  if (eligibleStudents.length === 0) {
    return {
      rooms: [],
      studentRoomMap: {},
      invariants: {
        valid: true,
        totalEligible: 0,
        totalAssigned: 0,
        unassignedCount: 0,
        duplicateStudentIds: [],
        overCapacityRooms: [],
        usedLockedRooms: [],
        duplicateRoomCodes: [],
        warnings: [],
        errors: [],
      },
      summary: [],
    };
  }

  const capacity = Math.max(1, Math.floor(config.capacityPerRoom || 24));
  const studentRoomMap: Record<string, string> = {};
  const generatedRooms: ExamRoom[] = [];
  const summary: AllocationResult['summary'] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  // Mode: use existing rooms' actual capacities (supports variable room capacities - TC13)
  if (config.useExistingRoomCapacities) {
    const usableRooms = existingRooms
      .filter((r) => !r.disabled && !r.isReserve && !r.locked)
      .sort((a, b) => a.orderIndex - b.orderIndex || compareVietnamese(a.code, b.code));

    const totalCapacity = usableRooms.reduce((acc, r) => acc + Math.max(0, r.capacity), 0);
    if (usableRooms.length === 0) {
      errors.push('Không có phòng thi khả dụng (tất cả đang khóa, dự phòng hoặc ngừng sử dụng).');
      return {
        rooms: existingRooms,
        studentRoomMap,
        invariants: buildInvariants(eligibleStudents, existingRooms, studentRoomMap, warnings, errors),
        summary,
      };
    }

    if (totalCapacity < eligibleStudents.length) {
      const deficit = eligibleStudents.length - totalCapacity;
      errors.push(
        `Thiếu sức chứa: cần ${eligibleStudents.length} chỗ nhưng chỉ có ${totalCapacity} chỗ (thiếu ${deficit} chỗ). Vui lòng thêm phòng hoặc tăng sức chứa.`
      );
      return {
        rooms: existingRooms,
        studentRoomMap,
        invariants: buildInvariants(eligibleStudents, existingRooms, studentRoomMap, warnings, errors),
        summary,
      };
    }

    const orderedStudents =
      config.mode === 'mixClass'
        ? interleaveByClass(sortStudents(eligibleStudents, config.sortWithinRoom))
        : sortStudents(eligibleStudents, config.sortWithinRoom);

    const roomLoad = new Map<string, number>();
    usableRooms.forEach((r) => roomLoad.set(r.id, 0));

    // Step 1: Respect keepRoom constraints if any
    const remainingStudents: Student[] = [];
    if (config.mode === 'constrained') {
      for (const s of orderedStudents) {
        if (s.keepRoom && s.roomId) {
          const target = usableRooms.find((r) => r.id === s.roomId);
          if (target && (roomLoad.get(target.id) ?? 0) < target.capacity) {
            studentRoomMap[s.id] = target.id;
            roomLoad.set(target.id, (roomLoad.get(target.id) ?? 0) + 1);
            continue;
          }
        }
        remainingStudents.push(s);
      }

      // Priority special support students into priority rooms first
      const supportStudents = remainingStudents.filter((s) => s.specialSupport);
      const normalStudents = remainingStudents.filter((s) => !s.specialSupport);
      const priorityRooms = usableRooms.filter((r) => r.priorityForSupport);

      const unplacedSupport: Student[] = [];
      for (const s of supportStudents) {
        const room = priorityRooms.find((r) => (roomLoad.get(r.id) ?? 0) < r.capacity);
        if (room) {
          studentRoomMap[s.id] = room.id;
          roomLoad.set(room.id, (roomLoad.get(room.id) ?? 0) + 1);
        } else {
          unplacedSupport.push(s);
        }
      }
      remainingStudents.length = 0;
      remainingStudents.push(...unplacedSupport, ...normalStudents);
    } else {
      remainingStudents.push(...orderedStudents);
    }

    // Step 2: Check dedicated rooms & separated groups
    const separatedMap = new Map<string, Set<string>>();
    for (const [g1, g2] of config.separatedGroups ?? []) {
      if (!g1 || !g2) continue;
      if (!separatedMap.has(g1)) separatedMap.set(g1, new Set());
      if (!separatedMap.has(g2)) separatedMap.set(g2, new Set());
      separatedMap.get(g1)!.add(g2);
      separatedMap.get(g2)!.add(g1);
    }

    const roomClasses = new Map<string, Set<string>>();
    usableRooms.forEach((r) => roomClasses.set(r.id, new Set()));

    // Pre-populate roomClasses from already placed students
    for (const s of eligibleStudents) {
      const rid = studentRoomMap[s.id];
      if (rid && s.className) roomClasses.get(rid)?.add(s.className);
    }

    if (config.mode === 'fill') {
      let roomIdx = 0;
      for (const s of remainingStudents) {
        while (
          roomIdx < usableRooms.length &&
          (roomLoad.get(usableRooms[roomIdx].id) ?? 0) >= usableRooms[roomIdx].capacity
        ) {
          roomIdx++;
        }
        if (roomIdx >= usableRooms.length) {
          errors.push('Không thể xếp hết học sinh vào các phòng khả dụng.');
          break;
        }
        const r = usableRooms[roomIdx];
        studentRoomMap[s.id] = r.id;
        roomLoad.set(r.id, (roomLoad.get(r.id) ?? 0) + 1);
      }
    } else {
      // Balanced / MixClass / Constrained across variable capacities using proportional fill ratios
      for (const s of remainingStudents) {
        let candidates = usableRooms.filter((r) => {
          if ((roomLoad.get(r.id) ?? 0) >= r.capacity) return false;
          if (config.mode === 'constrained' && r.dedicatedGroup) {
            return r.dedicatedGroup === s.className || r.dedicatedGroup === s.grade;
          }
          return true;
        });

        // Respect separatedGroups if possible
        if (config.mode === 'constrained' && separatedMap.has(s.className)) {
          const banned = separatedMap.get(s.className)!;
          const safe = candidates.filter((r) => {
            const present = roomClasses.get(r.id);
            if (!present) return true;
            for (const c of banned) {
              if (present.has(c)) return false;
            }
            return true;
          });
          if (safe.length > 0) {
            candidates = safe;
          } else {
            warnings.push(
              `Không thể tách hoàn toàn lớp ${s.className} theo ràng buộc phòng do thiếu sức chứa phù hợp.`
            );
          }
        }

        if (candidates.length === 0) {
          // Relax dedicated group only if strictly necessary? No, report clear error!
          errors.push(`Không tìm được phòng phù hợp cho học sinh ${s.fullName} (lớp ${s.className}).`);
          continue;
        }

        // Choose room minimizing fill ratio (load/capacity) so variable-capacity rooms balance proportionally!
        // For mixClass, add small penalty for rooms already containing same class
        candidates.sort((a, b) => {
          const loadA = roomLoad.get(a.id) ?? 0;
          const loadB = roomLoad.get(b.id) ?? 0;
          const ratioA = loadA / Math.max(1, a.capacity);
          const ratioB = loadB / Math.max(1, b.capacity);
          const sameClassPenaltyA =
            config.mode === 'mixClass' && roomClasses.get(a.id)?.has(s.className) ? 0.15 : 0;
          const sameClassPenaltyB =
            config.mode === 'mixClass' && roomClasses.get(b.id)?.has(s.className) ? 0.15 : 0;
          const diff = ratioA + sameClassPenaltyA - (ratioB + sameClassPenaltyB);
          if (Math.abs(diff) > 0.0001) return diff;
          return loadA - loadB || a.orderIndex - b.orderIndex;
        });

        const chosen = candidates[0];
        studentRoomMap[s.id] = chosen.id;
        roomLoad.set(chosen.id, (roomLoad.get(chosen.id) ?? 0) + 1);
        if (s.className) roomClasses.get(chosen.id)?.add(s.className);
      }
    }

    const usedCounts = usableRooms
      .map((r) => roomLoad.get(r.id) ?? 0)
      .filter((c) => c > 0);
    summary.push({
      groupName: 'Theo phòng hiện có',
      studentCount: eligibleStudents.length,
      roomCount: usedCounts.length,
      capacities: usableRooms.map((r) => r.capacity),
      distribution: formatDistribution(usedCounts),
    });

    return {
      rooms: existingRooms,
      studentRoomMap,
      invariants: buildInvariants(eligibleStudents, existingRooms, studentRoomMap, warnings, errors),
      summary,
    };
  }

  // Generate fresh rooms according to scope (global, byGrade, byClass, byGroup, bySubject)
  const groups = new Map<string, Student[]>();
  for (const s of eligibleStudents) {
    let key = 'Toàn trường';
    switch (config.scope) {
      case 'byGrade':
        key = s.grade ? `Khối ${s.grade}` : 'Chưa rõ khối';
        break;
      case 'byClass':
        key = s.className ? `Lớp ${s.className}` : 'Chưa rõ lớp';
        break;
      case 'byGroup':
        key = s.sourceGroup || 'Nhóm chung';
        break;
      case 'bySubject': {
        const sub = config.subjectFilter || s.subjects[0] || 'Môn chung';
        key = sub;
        break;
      }
      case 'global':
      default:
        key = 'Toàn trường';
        break;
    }
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  const sortedGroupKeys = Array.from(groups.keys()).sort((a, b) => compareVietnamese(a, b));
  let roomNumber = Math.max(1, Math.floor(config.startRoomNumber || 1));
  let orderIndex = 0;

  for (const groupKey of sortedGroupKeys) {
    const rawGroup = groups.get(groupKey) ?? [];
    if (rawGroup.length === 0) continue;

    const sortedGroup = sortStudents(rawGroup, config.sortWithinRoom);
    const orderedStudents =
      config.mode === 'mixClass' ? interleaveByClass(sortedGroup) : sortedGroup;

    const minRoomsNeeded = Math.ceil(orderedStudents.length / capacity);
    let roomCount = minRoomsNeeded;
    if (config.scope === 'global' && config.roomCountOverride && config.roomCountOverride > 0) {
      if (config.roomCountOverride * capacity < orderedStudents.length) {
        errors.push(
          `Số phòng chỉ định (${config.roomCountOverride}) không đủ sức chứa cho ${orderedStudents.length} học sinh với tối đa ${capacity} HS/phòng (cần ít nhất ${minRoomsNeeded} phòng).`
        );
        return {
          rooms: [],
          studentRoomMap: {},
          invariants: buildInvariants(eligibleStudents, [], {}, warnings, errors),
          summary: [],
        };
      }
      roomCount = Math.max(config.roomCountOverride, minRoomsNeeded);
    }

    const sizes =
      config.mode === 'fill'
        ? computeFillRoomSizes(orderedStudents.length, capacity)
        : computeBalancedRoomSizes(orderedStudents.length, roomCount);

    let cursor = 0;
    const actualSizes: number[] = [];
    for (let i = 0; i < sizes.length; i++) {
      const targetSize = sizes[i];
      const numStr = String(roomNumber).padStart(Math.max(1, config.roomDigits || 2), '0');
      const code = `${config.roomPrefix || 'P'}${numStr}`;
      const room: ExamRoom = {
        id: createId('room'),
        examId,
        code,
        physicalCode: code,
        name: `Phòng ${numStr}`,
        building: config.building || 'Dãy A',
        floor: config.floor || 'Tầng 1',
        capacity,
        gradeGroup: groupKey,
        subjectGroup: config.scope === 'bySubject' ? groupKey : '',
        isReserve: false,
        disabled: false,
        locked: false,
        dedicatedGroup: '',
        priorityForSupport: false,
        notes: '',
        orderIndex,
      };
      generatedRooms.push(room);

      const slice = orderedStudents.slice(cursor, cursor + targetSize);
      cursor += targetSize;
      actualSizes.push(slice.length);
      for (const s of slice) {
        studentRoomMap[s.id] = room.id;
      }

      roomNumber++;
      orderIndex++;
    }

    // For mixClass mode, redistribute across created rooms with round-robin so same class spreads evenly
    if (config.mode === 'mixClass' && sizes.length > 1) {
      const groupRooms = generatedRooms.slice(generatedRooms.length - sizes.length);
      const counts = new Array(groupRooms.length).fill(0);
      Object.keys(studentRoomMap).forEach((sid) => {
        const idx = groupRooms.findIndex((gr) => gr.id === studentRoomMap[sid]);
        if (idx >= 0) delete studentRoomMap[sid];
      });
      orderedStudents.forEach((s, i) => {
        // Pick room index in zigzag round-robin while respecting target balanced size
        const startIdx = i % groupRooms.length;
        let placed = false;
        for (let offset = 0; offset < groupRooms.length; offset++) {
          const idx = (startIdx + offset) % groupRooms.length;
          if (counts[idx] < sizes[idx]) {
            studentRoomMap[s.id] = groupRooms[idx].id;
            counts[idx]++;
            placed = true;
            break;
          }
        }
        if (!placed) {
          const fallbackIdx = groupRooms.findIndex((gr, idx) => counts[idx] < gr.capacity);
          if (fallbackIdx >= 0) {
            studentRoomMap[s.id] = groupRooms[fallbackIdx].id;
            counts[fallbackIdx]++;
          }
        }
      });
    }

    summary.push({
      groupName: groupKey,
      studentCount: orderedStudents.length,
      roomCount: sizes.length,
      capacities: sizes.map(() => capacity),
      distribution: formatDistribution(actualSizes),
    });
  }

  return {
    rooms: generatedRooms,
    studentRoomMap,
    invariants: buildInvariants(eligibleStudents, generatedRooms, studentRoomMap, warnings, errors),
    summary,
  };
}

function formatDistribution(sizes: number[]): string {
  const freq = new Map<number, number>();
  sizes.forEach((s) => freq.set(s, (freq.get(s) ?? 0) + 1));
  return Array.from(freq.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([size, count]) => `${count} phòng ${size} HS`)
    .join(', ');
}

export function buildInvariants(
  eligibleStudents: Student[],
  rooms: ExamRoom[],
  studentRoomMap: Record<string, string>,
  extraWarnings: string[] = [],
  extraErrors: string[] = []
): AllocationInvariantReport {
  const warnings = [...extraWarnings];
  const errors = [...extraErrors];

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const roomCounts = new Map<string, number>();
  const seenStudents = new Set<string>();
  const duplicateStudentIds: string[] = [];
  const usedLockedRooms = new Set<string>();

  let totalAssigned = 0;
  for (const s of eligibleStudents) {
    if (seenStudents.has(s.id)) {
      duplicateStudentIds.push(s.id);
      continue;
    }
    seenStudents.add(s.id);

    const rid = studentRoomMap[s.id];
    if (rid && roomById.has(rid)) {
      totalAssigned++;
      roomCounts.set(rid, (roomCounts.get(rid) ?? 0) + 1);
      const r = roomById.get(rid)!;
      if (r.locked) usedLockedRooms.add(r.code);
    }
  }

  const unassignedCount = eligibleStudents.length - totalAssigned;
  if (unassignedCount > 0 && errors.length === 0) {
    errors.push(`Còn ${unassignedCount} học sinh đủ điều kiện chưa được xếp phòng.`);
  }

  const overCapacityRooms: { roomCode: string; count: number; capacity: number }[] = [];
  const codeCount = new Map<string, number>();
  for (const r of rooms) {
    codeCount.set(r.code, (codeCount.get(r.code) ?? 0) + 1);
    const count = roomCounts.get(r.id) ?? 0;
    if (count > r.capacity) {
      overCapacityRooms.push({ roomCode: r.code, count, capacity: r.capacity });
      errors.push(`Phòng ${r.code} vượt sức chứa (${count}/${r.capacity} HS).`);
    }
  }

  const duplicateRoomCodes = Array.from(codeCount.entries())
    .filter(([, cnt]) => cnt > 1)
    .map(([code]) => code);
  if (duplicateRoomCodes.length > 0) {
    errors.push(`Trùng mã phòng thi: ${duplicateRoomCodes.join(', ')}.`);
  }

  const valid =
    errors.length === 0 &&
    unassignedCount === 0 &&
    duplicateStudentIds.length === 0 &&
    overCapacityRooms.length === 0 &&
    duplicateRoomCodes.length === 0;

  return {
    valid,
    totalEligible: eligibleStudents.length,
    totalAssigned,
    unassignedCount,
    duplicateStudentIds,
    overCapacityRooms,
    usedLockedRooms: Array.from(usedLockedRooms),
    duplicateRoomCodes,
    warnings,
    errors,
  };
}
