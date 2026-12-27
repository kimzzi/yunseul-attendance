import { useState } from 'react';
import { Link } from 'react-router';
import { checkIn, formatDate, formatTime, instructorName, sessionStatus, statuses, workError } from '../lib/work';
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

export function CheckInButton({ row, clock, onDone }) {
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
    return <p className="subtext">등록 {formatTime(row.checked_in_at)}</p>;
  }
  if (status === 'canceled') return null;

  return <div className="checkin">
    <Button onClick={register} disabled={busy || status !== 'available'} variant="primary">
      {busy ? '등록 중…' : '출강 등록'}
    </Button>
    <p className="subtext">{formatTime(row.opens_at)} ~ {formatTime(row.closes_at)} 등록 가능</p>
    <Flash message={error} error />
  </div>;
}

export function SessionRow({ row, clock, admin, onDone }) {
  const status = sessionStatus(row, clock.value);
  return <article className="session-row">
    <div className="session-time"><span>{formatDate(row.starts_at)}</span><strong>{formatTime(row.starts_at)}</strong></div>
    <div className="session-main">
      <h3><Link to={'/sessions/' + row.id}>{row.center}</Link></h3>
      <p>{row.course}{admin && ' · ' + instructorName(row)}</p>
    </div>
    <div className="session-end">
      <SessionBadge status={status} />
      {!admin && <CheckInButton row={row} clock={clock} onDone={(stamp) => onDone(row.id, stamp)} />}
    </div>
  </article>;
}
