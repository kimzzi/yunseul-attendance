// Dates use Korean standard time. Source links and year coverage are in the README.
const fixedHolidays = {
  '01-01': '신정', '03-01': '삼일절', '05-01': '노동절', '05-05': '어린이날',
  '06-06': '현충일', '07-17': '제헌절', '08-15': '광복절', '10-03': '개천절',
  '10-09': '한글날', '12-25': '성탄절',
};

const solarTerms = [
  '소한', '대한', '입춘', '우수', '경칩', '춘분', '청명', '곡우',
  '입하', '소만', '망종', '하지', '소서', '대서', '입추', '처서',
  '백로', '추분', '한로', '상강', '입동', '소설', '대설', '동지',
];

const yearData = {
  2026: {
    termDays: [5, 20, 4, 19, 5, 20, 5, 20, 5, 21, 6, 21, 7, 23, 7, 23, 7, 23, 8, 23, 7, 22, 7, 22],
    holidays: {
      '02-16': '설 연휴', '02-17': '설날', '02-18': '설 연휴', '03-02': '삼일절 대체공휴일',
      '05-24': '부처님오신날', '05-25': '부처님오신날 대체공휴일', '06-03': '전국동시지방선거',
      '08-17': '광복절 대체공휴일', '09-24': '추석 연휴', '09-25': '추석', '09-26': '추석 연휴',
      '10-05': '개천절 대체공휴일',
    },
    customs: {
      '03-03': '정월대보름', '04-06': '한식', '06-19': '단오', '07-15': '초복',
      '07-25': '중복', '08-14': '말복', '08-19': '칠석',
    },
  },
  2027: {
    termDays: [5, 20, 4, 19, 6, 21, 5, 20, 6, 21, 6, 21, 7, 23, 8, 23, 8, 23, 8, 24, 8, 22, 7, 22],
    holidays: {
      '02-06': '설 연휴', '02-07': '설날', '02-08': '설 연휴', '02-09': '설날 대체공휴일',
      '05-03': '노동절 대체공휴일', '05-13': '부처님오신날', '07-19': '제헌절 대체공휴일',
      '08-16': '광복절 대체공휴일', '09-14': '추석 연휴', '09-15': '추석', '09-16': '추석 연휴',
      '10-04': '개천절 대체공휴일', '10-11': '한글날 대체공휴일', '12-27': '성탄절 대체공휴일',
    },
    customs: {
      '02-21': '정월대보름', '04-06': '한식', '06-09': '단오', '07-20': '초복',
      '07-30': '중복', '08-08': '칠석', '08-09': '말복',
    },
  },
  2028: {
    termDays: [6, 20, 4, 19, 5, 20, 4, 19, 5, 20, 5, 21, 6, 22, 7, 22, 7, 22, 8, 23, 7, 22, 6, 21],
    holidays: {
      '01-26': '설 연휴', '01-27': '설날', '01-28': '설 연휴', '04-12': '국회의원 선거',
      '05-02': '부처님오신날', '10-02': '추석 연휴', '10-03': '추석', '10-04': '추석 연휴',
      '10-05': '대체공휴일',
    },
    customs: {
      '02-10': '정월대보름', '04-05': '한식', '05-28': '단오', '07-14': '초복',
      '07-24': '중복', '08-13': '말복', '08-26': '칠석',
    },
  },
};

export const observanceYears = Object.keys(yearData);
export const provisionalObservanceYear = '2028';

export function calendarObservances(date) {
  const data = yearData[date.slice(0, 4)];
  if (!data) return [];
  const monthDay = date.slice(5);
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(-2));
  const termOffset = (month - 1) * 2;

  const labels = [fixedHolidays[monthDay], data.holidays[monthDay]].filter(Boolean)
    .map((label) => ({ label, kind: 'holiday' }));
  for (const index of [termOffset, termOffset + 1]) {
    if (data.termDays[index] === day) labels.push({ label: solarTerms[index], kind: 'term' });
  }
  if (data.customs[monthDay]) labels.push({ label: data.customs[monthDay], kind: 'custom' });
  return labels;
}
