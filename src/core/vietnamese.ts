const viCollator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });

export function normalizeVietnameseText(input: unknown): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .normalize('NFC')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripVietnameseDiacritics(input: string): string {
  return normalizeVietnameseText(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function splitVietnameseName(fullName: string): {
  fullName: string;
  lastNameMiddle: string;
  firstName: string;
} {
  const cleaned = normalizeVietnameseText(fullName);
  if (!cleaned) return { fullName: '', lastNameMiddle: '', firstName: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { fullName: cleaned, lastNameMiddle: '', firstName: parts[0] };
  }
  const firstName = parts[parts.length - 1];
  const lastNameMiddle = parts.slice(0, -1).join(' ');
  return { fullName: cleaned, lastNameMiddle, firstName };
}

export function shortenVietnameseName(fullName: string): string {
  const parts = normalizeVietnameseText(fullName).split(' ');
  if (parts.length <= 2) return parts.join(' ');
  const first = parts[parts.length - 1];
  const middle = parts[parts.length - 2];
  return `${middle} ${first}`;
}

export function compareVietnamese(a: string, b: string): number {
  return viCollator.compare(normalizeVietnameseText(a), normalizeVietnameseText(b));
}

export function compareByVietnameseFirstName(
  a: { firstName: string; lastNameMiddle: string; fullName: string },
  b: { firstName: string; lastNameMiddle: string; fullName: string }
): number {
  const af = a.firstName || splitVietnameseName(a.fullName).firstName;
  const bf = b.firstName || splitVietnameseName(b.fullName).firstName;
  const cmpFirst = compareVietnamese(af, bf);
  if (cmpFirst !== 0) return cmpFirst;
  const al = a.lastNameMiddle || splitVietnameseName(a.fullName).lastNameMiddle;
  const bl = b.lastNameMiddle || splitVietnameseName(b.fullName).lastNameMiddle;
  return compareVietnamese(al, bl);
}

/**
 * Normalize Vietnamese date input (dd/mm/yyyy, yyyy-mm-dd, Excel serial date, dd-mm-yyyy)
 * into clean DD/MM/YYYY format. Returns empty string if blank.
 */
export function normalizeDateString(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const d = String(value.getDate()).padStart(2, '0');
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const y = value.getFullYear();
    return `${d}/${m}/${y}`;
  }
  if (typeof value === 'number' && value > 1000 && value < 100000) {
    // Excel serial date epoch (1899-12-30)
    const utcDays = Math.floor(value - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      const d = String(dt.getUTCDate()).padStart(2, '0');
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const y = dt.getUTCFullYear();
      return `${d}/${m}/${y}`;
    }
  }
  const s = normalizeVietnameseText(value);
  if (!s) return '';

  // ISO yyyy-mm-dd
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  }
  // VN dd/mm/yyyy
  const vnMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (vnMatch) {
    const day = Number(vnMatch[1]);
    const month = Number(vnMatch[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return `${vnMatch[1].padStart(2, '0')}/${vnMatch[2].padStart(2, '0')}/${vnMatch[3]}`;
    }
  }
  // Year only
  if (/^\d{4}$/.test(s)) return s;
  return s;
}

export function normalizeGender(value: unknown): 'Nam' | 'Nữ' | 'Khác' | '' {
  const s = stripVietnameseDiacritics(String(value ?? ''));
  if (!s) return '';
  if (s === 'nam' || s === 'm' || s === 'male' || s === '0' || s === 'trai') return 'Nam';
  if (s === 'nu' || s === 'f' || s === 'female' || s === '1' || s === 'gai') return 'Nữ';
  return 'Khác';
}

export function inferGradeFromClassName(className: string): string {
  const clean = normalizeVietnameseText(className);
  const m = clean.match(/^(\d{1,2})/);
  if (m) return m[1];
  const k = clean.match(/kh[oôố]i\s*(\d{1,2})/i);
  if (k) return k[1];
  return '';
}

export function formatNumberVN(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(n);
}

/** Deterministic PRNG (Mulberry32) for reproducible seeded shuffles */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  const rand = createSeededRng(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
