import { useState } from 'react';
import { Link } from 'react-router';
import { checkIn, formatDate, formatTime, instructorName, koreaDate, sessionStatus, statuses, workError } from '../lib/work';
import Button from './Button';
import Flash from './Flash';

export function SessionBadge({ status }) {
  return <span className={'badge badge--' + status}>{statuses[status]}</span>;
}

export function MonthControl({ value, onChange }) {
  return <label className="month-control">조회 월
    <input type="month" value={value} onChange={(e) => { if (e.target.value) onChange(e.target.value); }} />
  </label>;
}

export function CheckInButton({ row, clock, onDone, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = sessionStatus(row, clock.value);

  async function register() {
    if (busy) return;
    setBusy(true);
    setError('');
    try { onDone(await checkIn(row.id)); }
    catch (problem) { setError(workError(problem, '등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.')); }
    finally { setBusy(false); }
  }

  if (row.checked_in_at) {
    return compact ? null : <p className="subtext">등록 {formatTime(row.checked_in_at)}</p>;
  }
  if (status === 'canceled' || (compact && status !== 'available' && !busy && !error)) return null;

  return <div className="checkin">
    <Button onClick={register} disabled={busy || status !== 'available'} variant="primary">
      {busy ? '등록 중…' : '수업 시작'}
    </Button>
    {!compact && <p className="subtext">{formatTime(row.opens_at)} ~ {formatTime(row.closes_at)} 시작 기록 가능</p>}
    <Flash message={error} error />
  </div>;
}

export function SessionRow({ row, clock, admin, onDone, scheduleSearch }) {
  const status = sessionStatus(row, clock.value);
  const [period, time] = formatTime(row.starts_at).split(/\s+/);
  return <article className={'schedule-slot' + (status === 'available' && !admin ? ' schedule-slot--available' : '')}>
    <header className="slot-meta">
      <time className="slot-date" dateTime={koreaDate(row.starts_at)}>{formatDate(row.starts_at)}</time>
      <SessionBadge status={status} />
    </header>
    <div className="slot-main">
      <time className="slot-time" dateTime={row.starts_at}><span>{period}</span><strong>{time}</strong></time>
      <div className="slot-title">
        <h3><Link to={'/sessions/' + row.id} state={{ scheduleSearch }}>{row.center}</Link></h3>
        <p>{row.course}</p>
        {admin && <span className="slot-instructor">{instructorName(row)}</span>}
      </div>
    </div>
    {!admin && <CheckInButton row={row} clock={clock} compact onDone={(stamp) => onDone(row.id, stamp)} />}
    {!admin && row.checked_in_at && !row.canceled_at &&
      <Link className="button button--secondary slot-review-link" to={'/sessions/' + row.id}
        state={{ scheduleSearch }}>수업 후기</Link>}
  </article>;
}
