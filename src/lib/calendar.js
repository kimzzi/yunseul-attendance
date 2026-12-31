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

export function weeklyPeriod(start, end, includeFifthWeek = true, restByMonth = {}, priorByMonth = {}) {
  if (!isDateKey(start) || !isDateKey(end) || end < start) return null;
  const days = [];
  const byMonth = new Map();
  const occurrences = Math.floor((utcDay(end) - utcDay(start)) / (7 * 86_400_000)) + 1;
  for (let index = 0; index < occurrences; index += 1) {
    const day = shiftDay(start, index * 7);
    days.push(day);
    const month = day.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(day);
  }
  const restChoices = includeFifthWeek ? [] : [...byMonth]
    .map(([month, dates]) => {
      const count = Math.min(dates.length, Math.max(0, dates.length + (priorByMonth[month] ?? 0) - 4));
      const preferred = [restByMonth[month] ?? []].flat().filter((day) => dates.includes(day));
      const selected = [...new Set([...preferred, ...dates.toReversed()])].slice(0, count);
      return { month, dates, selected };
    }).filter(({ selected }) => selected.length);
  const restDates = restChoices.flatMap(({ selected }) => selected);
  const rest = new Set(restDates);
  const scheduled = days.filter((day) => !rest.has(day));
  return {
    count: scheduled.length, lastDay: scheduled.at(-1),
    weekday: weekLabels[(utcDay(start).getUTCDay() + 6) % 7],
    restChoices, restDates,
  };
}
