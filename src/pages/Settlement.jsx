import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useWorkspace } from '../hooks/useAccount';
import { paymentDate } from '../lib/centerTerms';
import { useResource } from '../hooks/useResource';
import { centerFee, confirmSessions, currentMonth, formatDate, formatTime, getSessions,
  instructorName, koreaDate, money } from '../lib/work';
import { MonthControl, SessionBadge } from '../components/SessionUI';
import { ResourcePanel } from '../components/Workspace';
import Button from '../components/Button';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

function summarize(records, centers, month) {
  const groups = new Map();
  for (const row of records) {
    const key = centers ? row.center : row.instructor_id;
    if (!groups.has(key)) {
      groups.set(key, { key, label: centers ? row.center : instructorName(row),
        count: 0, waiting: 0, confirmed: 0, dueDates: new Set() });
    }
    const group = groups.get(key);
    const amount = centers ? centerFee(row) : row.instructor_fee;
    const due = centers && paymentDate(month, row.billing?.payment_rule);
    if (due) group.dueDates.add(due);
    group.count += 1;
    group[row.confirmed_at ? 'confirmed' : 'waiting'] += amount;
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, 'ko'));
}

function csvCell(value) {
  let cell = String(value ?? '');
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(cell)) cell = "'" + cell;
  return '"' + cell.replaceAll('"', '""') + '"';
}

function exportCsv(records, centers, month) {
  const heading = ['수업일', '시작 시간', '기관', '강사', '과목', '상태', centers ? '기관 청구액(원)' : '강사료(원)'];
  if (centers) heading.push('지급 예정일');
  const rows = records.map((row) => [
    koreaDate(row.starts_at), formatTime(row.starts_at), row.center, instructorName(row), row.course,
    row.confirmed_at ? '확정' : '확정 대기', centers ? centerFee(row) : row.instructor_fee,
    ...(centers ? [paymentDate(month, row.billing?.payment_rule)] : []),
  ]);
  const csv = [heading, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=UTF-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = month + (centers ? '-기관-정산.csv' : '-강사-정산.csv');
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Metric({ label, value }) {
  return <div className="panel metric"><dt>{label}</dt><dd>{value}</dd></div>;
}

function SettlementContent({ sessions, centers, admin, month, onConfirmed }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = useMemo(() => {
    const text = search.trim().toLocaleLowerCase('ko');
    return sessions.filter((row) => row.checked_in_at && !row.canceled_at &&
      [row.center, instructorName(row), row.course].some((value) => value.toLocaleLowerCase('ko').includes(text)));
  }, [sessions, search]);
  const visible = useMemo(() => rows.filter((row) => filter === 'all' ||
    (filter === 'confirmed' ? !!row.confirmed_at : !row.confirmed_at)), [rows, filter]);
  const groups = useMemo(() => summarize(visible, centers, month), [visible, centers, month]);
  const waiting = visible.filter((row) => !row.confirmed_at);
  const totals = groups.reduce((sum, group) => ({
    waiting: sum.waiting + group.waiting, confirmed: sum.confirmed + group.confirmed,
  }), { waiting: 0, confirmed: 0 });

  async function confirmVisible() {
    if (busy || !waiting.length) return;
    setBusy(true);
    setError('');
    try {
      const count = await confirmSessions(waiting.map((row) => row.id));
      onConfirmed(count);
    } catch {
      setError('정산을 확정하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="filters">
      <label>검색<input type="search" placeholder="기관명, 강사명 또는 과목명" value={search} disabled={busy}
        onChange={(event) => { setSearch(event.target.value); setReview(false); }} /></label>
      <label>정산 상태<select value={filter} disabled={busy}
        onChange={(event) => { setFilter(event.target.value); setReview(false); }}>
        <option value="all">전체 상태</option><option value="waiting">확정 대기</option><option value="confirmed">확정</option>
      </select></label>
    </div>
    {!visible.length ? <StatusPanel kind="empty" title={search || filter !== 'all'
      ? '조건에 맞는 정산 내역이 없어요' : '이달에 등록된 수업이 없어요'} /> : <>
      <dl className="metrics">
        <Metric label="수업 건수" value={visible.length + '건'} />
        <Metric label="확정 대기 금액" value={money(totals.waiting)} />
        <Metric label="확정 금액" value={money(totals.confirmed)} />
      </dl>
      <div className="actions settlement-actions">
        <Button variant="secondary" disabled={busy} onClick={() => exportCsv(visible, centers, month)}>CSV 내려받기</Button>
        {admin && waiting.length > 0 && <Button disabled={busy} onClick={() => setReview(true)}>표시된 대기 {waiting.length}건 확정</Button>}
      </div>
      {admin && review && <div className="panel confirmation">
        <h2>수업 {waiting.length}건을 확정할까요?</h2>
        <p>현재 조회에 표시된 확정 대기 건을 기관 정산과 강사 정산에 함께 확정합니다.</p>
        <Flash message={error} error />
        <div className="actions">
          <Button disabled={busy} onClick={confirmVisible}>{busy ? '확정 중…' : '정산 확정'}</Button>
          <Button disabled={busy} variant="secondary" onClick={() => setReview(false)}>닫기</Button>
        </div>
      </div>}
      <section className="panel ledger">
        <h2>{centers ? '기관별 합계' : '강사별 합계'}</h2>
        <div className="table-scroll" role="region" aria-label="정산 합계표" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">{centers ? '기관' : '강사'}</th><th scope="col">수업</th>
              <th scope="col">확정 대기</th><th scope="col">확정</th><th scope="col">합계</th>
              {centers && <th scope="col">지급 예정일</th>}</tr></thead>
            <tbody>{groups.map((group) => <tr key={group.key}><th scope="row">{group.label}</th>
              <td>{group.count}건</td><td>{money(group.waiting)}</td><td>{money(group.confirmed)}</td>
              <td>{money(group.waiting + group.confirmed)}</td>
              {centers && <td>{[...group.dueDates].sort().map((day) =>
                <div key={day}>{formatDate(day)}</div>)}</td>}</tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="schedule-section">
        <h2>수업 내역</h2>
        {visible.map((row) => <article className="session-row" key={row.id}>
          <div className="session-time"><span>{formatDate(row.starts_at)}</span><strong>{formatTime(row.starts_at)}</strong></div>
          <div className="session-main"><h3><Link to={'/sessions/' + row.id}>{row.center}</Link></h3>
            <p>{row.course}{admin && ' · ' + instructorName(row)}</p></div>
          <div className="session-end"><strong>{money(centers ? centerFee(row) : row.instructor_fee)}</strong>
            <SessionBadge status={row.confirmed_at ? 'confirmed' : 'registered'} /></div>
        </article>)}
      </section>
    </>}
  </>;
}

export default function Settlement({ mode }) {
  const { admin } = useWorkspace();
  const centers = mode === 'centers';
  const [month, setMonth] = useState(currentMonth);
  const [message, setMessage] = useState('');
  const request = useCallback((signal) => getSessions(month, admin, signal), [month, admin]);
  const result = useResource(request);
  const title = centers ? '기관 정산' : admin ? '강사 정산' : '내 정산';

  return <div className="settlement-view">
    <PageHeader compact title={title} description={centers
      ? '월별 기관 정산금과 지급 예정일을 확인하세요.'
      : '월별 강사료 예정액·확정액'} />
    <div className="toolbar"><MonthControl value={month} onChange={(value) => { setMonth(value); setMessage(''); }} /></div>
    <Flash message={message} />
    <ResourcePanel result={result} item="정산">
      {(sessions) => <SettlementContent sessions={sessions} centers={centers} admin={admin} month={month}
        onConfirmed={(count) => {
          setMessage(count ? count + '건을 확정했어요.' : '이미 처리된 기록입니다. 내역을 새로 불러왔어요.');
          result.reload();
        }} />}
    </ResourcePanel>
  </div>;
}
