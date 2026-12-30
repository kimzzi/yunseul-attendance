import { monthBounds, shiftDay } from './calendar';

export const maxContractNoteLength = 1000;

export function centerDefaults(center) {
  return {
    centerFee: center?.center_fee == null ? '' : String(center.center_fee),
    includeFifthWeek: center?.include_fifth_week === false ? 'four' : 'all',
    paymentRule: center?.payment_rule ?? '',
    assignmentNote: center?.contract_note ?? '',
  };
}

export function paymentLabel(rule) {
  if (!rule) return '';
  const [month, day] = rule.split(':');
  return (month === 'next' ? '익월 ' : '당월 ') + (day === 'last' ? '말일' : day + '일');
}

export function paymentDate(month, rule) {
  if (!rule) return '';
  const [offset, day] = rule.split(':');
  const billingMonth = offset === 'next' ? monthBounds(month).end.slice(0, 7) : month;
  const lastDay = shiftDay(monthBounds(billingMonth).end, -1);
  if (day === 'last' || Number(day) > Number(lastDay.slice(-2))) return lastDay;
  return billingMonth + '-' + day.padStart(2, '0');
}
