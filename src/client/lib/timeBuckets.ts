const MONTH_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
});

function parseTimestamp(raw: string): Date {
  return new Date(`${raw.replace(" ", "T")}Z`);
}

/** Human recency bucket for a UTC SQLite timestamp, or "Earlier" when unknown. */
export function timeBucket(
  raw: string | null | undefined,
  now = new Date(),
): string {
  if (!raw) return "Earlier";
  const date = parseTimestamp(raw);
  if (Number.isNaN(date.getTime())) return "Earlier";
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  if (date >= startOfToday) return "Today";
  const weekAgo = new Date(startOfToday);
  weekAgo.setDate(weekAgo.getDate() - 6);
  if (date >= weekAgo) return "This week";
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  if (date >= startOfMonth) return "This month";
  return MONTH_FORMAT.format(date);
}

/** Splits an already-ordered list into consecutive runs sharing a label. */
export function groupByBucket<T>(
  items: T[],
  getLabel: (item: T) => string,
): { label: string; items: T[] }[] {
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const label = getLabel(item);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
