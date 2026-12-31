import { monthBounds, shiftDay, weekDays, weekStart } from '../lib/calendar';
import { calendarObservances, observanceYears, provisionalObservanceYear } from '../lib/calendarObservances';
import { formatDate } from '../lib/work';

const previewClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hour12: true,
});

function formatPreviewTime(value) {
  return previewClock.format(new Date(value)).replace(/\s/g, '').toLowerCase();
}

function shortObservance(label) {
  if (label.includes('대체공휴일')) return '대체휴일';
  if (label === '부처님오신날') return '석가탄신일';
  return label;
}

export default function MonthlyCalendar({ month, selected, today, byDay, total, onSelect }) {
  const [year, number] = month.split('-');
  const heading = year + '년 ' + Number(number) + '월';
  const { start, end } = monthBounds(month);
  const weeks = [];
  for (let week = weekStart(start); week < end; week = shiftDay(week, 7)) weeks.push(weekDays(week));

  return <section className="month-grid-panel" aria-labelledby="month-grid-title">
    <div className="schedule-section-head">
      <h2 id="month-grid-title">{heading}</h2>
      <p className="schedule-count">이달 수업 {total}건</p>
    </div>
    <table className="month-grid" aria-labelledby="month-grid-title">
      <thead><tr>
        {weeks[0].map(({ label }, index) => <th key={label} scope="col"
          className={index === 6 ? 'month-grid-holiday' : index === 5 ? 'month-grid-saturday' : undefined}>{label}</th>)}
      </tr></thead>
      <tbody>{weeks.map((week) => <tr key={week[0].day}>
        {week.map(({ day }, index) => {
          const number = Number(day.slice(-2));
          if (!day.startsWith(month)) {
            return <td className="month-grid-spill" key={day}><span aria-hidden="true">{number}</span></td>;
          }
          const rows = byDay.get(day) ?? [];
          const observances = calendarObservances(day);
          const solarTerm = observances.find(({ kind }) => kind === 'term');
          const markers = observances.filter(({ kind }) => kind !== 'term');
          const isHoliday = index === 6 || observances.some(({ kind }) => kind === 'holiday');
          const classes = ['month-grid-date', isHoliday && 'month-grid-holiday',
            !isHoliday && index === 5 && 'month-grid-saturday', rows.length && 'month-grid-has-sessions'].filter(Boolean).join(' ');
          const label = [formatDate(day), day === today && '오늘', ...observances.map((item) => item.label),
            rows.length ? '수업 ' + rows.length + '건' : '수업 없음'].filter(Boolean).join(', ');
          return <td key={day}>
            <button type="button" className={classes} aria-label={label} title={label}
              aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined}
              aria-controls="schedule-day-results" onClick={() => onSelect(day)}>
              <span className="month-grid-date-top" aria-hidden="true">
                <span className="month-grid-date-label">
                  <strong>{number}</strong>
                  {solarTerm && <span className="month-grid-label--term month-grid-inline-term">{solarTerm.label}</span>}
                </span>
                {rows.length > 0 && <span className="month-grid-count">{rows.length}건</span>}
              </span>
              {(markers.length > 0 || (!rows.length && !solarTerm)) && <span className="month-grid-markers" aria-hidden="true">
                {markers.map(({ label, kind }) => <span key={label} className={'month-grid-label month-grid-label--' + kind}>
                  <span className="month-grid-label-full">{label}</span>
                  <span className="month-grid-label-short">{shortObservance(label)}</span>
                </span>)}
                {!markers.length && <span className="month-grid-empty">·</span>}
              </span>}
              {rows.length > 0 && <span className="month-grid-previews" aria-hidden="true">
                {rows.slice(0, 2).map((row) => <span className="month-grid-preview" key={row.id}>
                  <time className="month-grid-preview-time" dateTime={row.starts_at}>{formatPreviewTime(row.starts_at)}</time>
                  <span className="month-grid-preview-center">{row.center}</span>
                </span>)}
              </span>}
            </button>
          </td>;
        })}
      </tr>)}</tbody>
    </table>
    {year === provisionalObservanceYear && <p className="subtext month-grid-note">2028년 공휴일·절기 자료는 잠정 자료예요.</p>}
    {!observanceYears.includes(year) && <p className="subtext month-grid-note">공휴일과 절기는 2026~2028년 자료를 표시해요.</p>}
  </section>;
}
