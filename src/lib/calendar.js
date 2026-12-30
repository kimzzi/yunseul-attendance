const weekLabels = ['월', '화', '수', '목', '금', '토', '일'];
const utcDay = (day) => new Date(day + 'T00:00:00Z');

export function isDateKey(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) return false;
  const date = utcDay(day);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function shiftDay(day, offset) {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function weekStart(day) {
  return shiftDay(day, -((utcDay(day).getUTCDay() + 6) % 7));
}

export function weekDays(start) {
  return weekLabels.map((label, index) => ({ label, day: shiftDay(start, index) }));
}

export function monthBounds(month) {
  const first = utcDay(month + '-01');
  const start = first.toISOString().slice(0, 10);
  first.setUTCMonth(first.getUTCMonth() + 1);
  return { start, end: first.toISOString().slice(0, 10) };
}

export function annualContractEnd(day) {
  if (!isDateKey(day)) return '';
  const date = utcDay(day);
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function weeklyPeriod(start, end, includeFifthWeek = true) {
  if (!isDateKey(start) || !isDateKey(end) || end < start) return null;
  const scheduled = Math.floor((utcDay(end) - utcDay(start)) / (7 * 86_400_000)) + 1;
  let count = 0;
  let lastDay = null;
  for (let index = 0; index < scheduled; index += 1) {
    const day = shiftDay(start, index * 7);
    if (!includeFifthWeek && Number(day.slice(-2)) > 28) continue;
    count += 1;
    lastDay = day;
  }
  return { count, lastDay, weekday: weekLabels[(utcDay(start).getUTCDay() + 6) % 7] };
}
