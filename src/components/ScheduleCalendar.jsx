import { monthBounds, shiftDay, weekDays } from '../lib/calendar';
import { formatDate } from '../lib/work';
import Button from './Button';
import { MonthControl } from './SessionUI';

export default function ScheduleCalendar({ day, today, start, counts, mode, onDay, onMode }) {
  const month = day.slice(0, 7);
  return <section className="schedule-calendar" aria-label="수업 날짜 선택">
    <div className="calendar-top">
      <div className="view-switch" role="group" aria-label="일정 보기">
        <button type="button" aria-pressed={mode === 'day'} onClick={() => onMode('day')}>일별</button>
        <button type="button" aria-pressed={mode === 'month'} onClick={() => onMode('month')}>월간</button>
        <button type="button" aria-pressed={mode === 'calendar'} onClick={() => onMode('calendar')}>월간 캘린더</button>
      </div>
      <div className="calendar-controls">
        {mode === 'day' ? <>
          <Button variant="quiet" onClick={() => onDay(today)}>오늘</Button>
          <input type="date" aria-label="날짜 선택" value={day}
            onChange={(event) => onDay(event.target.value)} />
        </> : <>
          {mode === 'calendar' && <Button variant="quiet" onClick={() => onDay(shiftDay(monthBounds(month).start, -1).slice(0, 7) + '-01')}>
            이전 달
          </Button>}
          <Button variant="quiet" onClick={() => onDay(today)}>이번 달</Button>
          <Button variant="secondary" onClick={() => onDay(monthBounds(month).end)}>다음 달</Button>
          <MonthControl value={month} onChange={(selectedMonth) => {
            onDay(selectedMonth === today.slice(0, 7) ? today : selectedMonth + '-01');
          }} />
        </>}
      </div>
    </div>
    {mode === 'day' && <div className="week-picker" role="group" aria-label="요일별 일정">
      <button className="week-arrow" type="button" aria-label="이전 주"
        onClick={() => onDay(shiftDay(day, -7))}><span aria-hidden="true">‹</span></button>
      <div className="week-days">
        {weekDays(start).map(({ day: date, label }, index) => {
          const count = counts.get(date) ?? 0;
          return <button key={date} type="button"
            className={'week-day' + (index > 4 ? ' week-day--weekend' : '')}
            aria-pressed={day === date} aria-current={date === today ? 'date' : undefined}
            aria-label={formatDate(date) + (date === today ? ', 오늘' : '') + ', ' + count + '건'}
            onClick={() => onDay(date)}>
            <span>{label}</span><strong>{Number(date.slice(-2))}</strong>
            <span className="week-count" aria-hidden="true">{count ? count : '·'}</span>
          </button>;
        })}
      </div>
      <button className="week-arrow" type="button" aria-label="다음 주"
        onClick={() => onDay(shiftDay(day, 7))}><span aria-hidden="true">›</span></button>
    </div>}
  </section>;
}
