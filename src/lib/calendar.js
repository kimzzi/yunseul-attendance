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
