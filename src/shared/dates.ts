const MONTHS: Record<string, string> = {
  jan: "01",
  january: "01",
  gennaio: "01",
  janvier: "01",
  januar: "01",
  enero: "01",
  feb: "02",
  february: "02",
  febbraio: "02",
  fevrier: "02",
  février: "02",
  februar: "02",
  febrero: "02",
  mar: "03",
  march: "03",
  marzo: "03",
  mars: "03",
  marz: "03",
  märz: "03",
  apr: "04",
  april: "04",
  aprile: "04",
  avril: "04",
  abril: "04",
  may: "05",
  maggio: "05",
  mai: "05",
  mayo: "05",
  jun: "06",
  june: "06",
  giugno: "06",
  juin: "06",
  juni: "06",
  junio: "06",
  jul: "07",
  july: "07",
  luglio: "07",
  juillet: "07",
  juli: "07",
  julio: "07",
  aug: "08",
  august: "08",
  agosto: "08",
  aout: "08",
  août: "08",
  sep: "09",
  sept: "09",
  september: "09",
  settembre: "09",
  septembre: "09",
  septiembre: "09",
  oct: "10",
  october: "10",
  ottobre: "10",
  octobre: "10",
  oktober: "10",
  octubre: "10",
  nov: "11",
  november: "11",
  novembre: "11",
  noviembre: "11",
  dec: "12",
  december: "12",
  dicembre: "12",
  decembre: "12",
  décembre: "12",
  dezember: "12",
  diciembre: "12",
};

export interface ParsedGedcomDate {
  iso: string | null;
  raw: string;
  isRangeOrApprox: boolean;
}

function parseSlashDate(s: string): string | null {
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!slash) return null;
  const n1 = Number(slash[1]);
  const n2 = Number(slash[2]);
  const [day, month] = n2 > 12 && n1 <= 12 ? [n2, n1] : [n1, n2];
  return `${slash[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseNamedMonthDate(s: string): string | null {
  const dmy = s.match(/^(\d{1,2})\s+([\p{L}]+)\.?\s+(\d{4})$/u);
  if (dmy) {
    const mon = MONTHS[dmy[2].toLowerCase()];
    if (mon) return `${dmy[3]}-${mon}-${dmy[1].padStart(2, "0")}`;
  }
  const mdy = s.match(
    /^([\p{L}]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/u,
  );
  if (mdy) {
    const mon = MONTHS[mdy[1].toLowerCase()];
    if (mon) return `${mdy[3]}-${mon}-${mdy[2].padStart(2, "0")}`;
  }
  const my = s.match(/^([\p{L}]+)\.?\s+(\d{4})$/u);
  if (my) {
    const mon = MONTHS[my[1].toLowerCase()];
    if (mon) return `${my[2]}-${mon}`;
  }
  return null;
}

/** True when a YYYY, YYYY-MM or YYYY-MM-DD string is a real calendar date. */
function isRealDate(iso: string): boolean {
  const [year, month, day] = iso.split("-").map(Number);
  if (month === undefined) return true;
  if (month < 1 || month > 12) return false;
  if (day === undefined) return true;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [
    31,
    isLeap ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day >= 1 && day <= daysInMonth[month - 1];
}

export function parseSingleDate(raw: string): string | null {
  const s = raw.trim();
  const iso = /^\d{4}(-\d{2}(-\d{2})?)?$/.test(s)
    ? s
    : (parseSlashDate(s) ?? parseNamedMonthDate(s));
  return iso && isRealDate(iso) ? iso : null;
}

const ABOUT_RE =
  /^(?:abt\.?|about|est\.?|cal\.?|circa|ca?\.?|~)\s*(?=[\p{L}\d])(.+)$/iu;

/**
 * Parses a date typed by a person into the stored form: a partial ISO date,
 * with a trailing "~" when it is approximate (as in EDTF, e.g. "1890~").
 * Returns null when the text is not a date we can store without losing meaning.
 */
export function parseDateInput(raw: string): string | null {
  const s = raw.trim();
  const bounds = s.match(/^(BEF|AFT|before|after|CAL|EST) (.+)$/i);
  if (bounds && parseSingleDate(bounds[2]))
    return `${bounds[1].toUpperCase().slice(0, 3)} ${bounds[2]}`;
  const range = s.match(/^(BET|FROM) (.+?) (AND|TO) (.+)$/i);
  if (
    range &&
    parseSingleDate(range[2]) &&
    parseSingleDate(range[4]) &&
    /^bet/i.test(s) === /^and$/i.test(range[3])
  )
    return s;
  const exact = parseSingleDate(s);
  if (exact) return exact;
  if (s.endsWith("~")) {
    const stored = parseSingleDate(s.slice(0, -1));
    return stored ? `${stored}~` : null;
  }
  const about = s.match(ABOUT_RE);
  const approximate = about ? parseSingleDate(about[1]) : null;
  return approximate ? `${approximate}~` : null;
}

/** Whether `end` is certainly before `start`, as far as both are precise. */
export function isBefore(end: string, start: string): boolean {
  const a = parseDateInput(end)?.replace(/~$/, "");
  const b = parseDateInput(start)?.replace(/~$/, "");
  if (!a || !b || /[A-Z]/i.test(a + b)) return false;
  const length = Math.min(a.length, b.length);
  return a.slice(0, length) < b.slice(0, length);
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Sortable ISO-like key so qualified dates sort chronologically, before undated rows. */
export function dateSortKey(stored?: string | null): string {
  if (!stored) return "9999";
  const s = stored.trim();
  const bounds = s.match(/^(?:BEF|AFT|CAL|EST) (.+)$/i);
  if (bounds) return parseSingleDate(bounds[1]) ?? "9999";
  const range = s.match(/^(?:BET|FROM) (.+?) (?:AND|TO) (.+)$/i);
  if (range) return parseSingleDate(range[1]) ?? "9999";
  return s.replace(/~$/, "");
}

/**
 * "June 12, 1950", "June 1950" or "1950", as precise as what is stored.
 * Use "short" months ("Jun 12, 1950") where dates line up in a column.
 */
export function formatDate(
  stored?: string | null,
  months: "long" | "short" = "long",
): string {
  if (!stored) return "";
  const formatPart = (part: string) => {
    const iso = parseSingleDate(part);
    return iso ? formatDate(iso, months) : part;
  };
  const bounds = stored.match(/^(BEF|AFT|CAL|EST) (.+)$/i);
  if (bounds) {
    const label = {
      BEF: "before",
      AFT: "after",
      CAL: "cal.",
      EST: "est.",
    }[bounds[1].toUpperCase()];
    return `${label} ${formatPart(bounds[2])}`;
  }
  const range = stored.match(/^(BET|FROM) (.+?) (AND|TO) (.+)$/i);
  if (range) {
    const [prefix, joiner] = /^bet/i.test(range[1])
      ? ["between", "and"]
      : ["from", "to"];
    return `${prefix} ${formatPart(range[2])} ${joiner} ${formatPart(range[4])}`;
  }
  const isApproximate = stored.endsWith("~");
  const [year, month, day] = stored.replace(/~$/, "").split("-");
  const fullName = month ? (MONTH_NAMES[Number(month) - 1] ?? month) : null;
  const monthName = months === "short" ? fullName?.slice(0, 3) : fullName;
  const text = !monthName
    ? year
    : day
      ? `${monthName} ${Number(day)}, ${year}`
      : `${monthName} ${year}`;
  return isApproximate ? `about ${text}` : text;
}

export function parseGedcomDate(raw: string | undefined): ParsedGedcomDate {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { iso: null, raw: "", isRangeOrApprox: false };

  const direct = parseSingleDate(trimmed);
  if (direct) return { iso: direct, raw: trimmed, isRangeOrApprox: false };

  const qualMatch = trimmed.match(
    /^(?:abt\.?|about|bef\.?|before|aft\.?|after|est\.?|cal\.?|circa|c\.)\s+(.+)$/i,
  );
  if (qualMatch) {
    return {
      iso: parseSingleDate(qualMatch[1]),
      raw: trimmed,
      isRangeOrApprox: true,
    };
  }

  const betMatch = trimmed.match(/^(?:bet\.?|between)\s+(.+?)\s+and\s+(.+)$/i);
  if (betMatch) {
    const startIso = parseSingleDate(betMatch[1]);
    if (startIso) return { iso: startIso, raw: trimmed, isRangeOrApprox: true };
  }

  const rangeMatch = trimmed.match(/^(.+?)\s*[-–]\s*(.+)$/);
  if (rangeMatch) {
    const startIso = parseSingleDate(rangeMatch[1]);
    if (startIso) return { iso: startIso, raw: trimmed, isRangeOrApprox: true };
  }

  const yearMatch = trimmed.match(/\b(\d{4})\b/);
  return {
    iso: yearMatch ? yearMatch[1] : null,
    raw: trimmed,
    isRangeOrApprox: true,
  };
}
