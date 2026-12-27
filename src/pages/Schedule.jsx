import { useCallback, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { currentMonth, getSessions, instructorName, koreaDate, sessionStatus, statuses } from '../lib/work';
import { useResource } from '../hooks/useResource';
import { useWorkspace } from '../hooks/useAccount';
import { MonthControl, SessionRow } from '../components/SessionUI';
import { ResourcePanel } from '../components/Workspace';
import Button from '../components/Button';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

function ScheduleContent({ rows, admin, clock, onDone }) {
  const [instructor, setInstructor] = useState('');
  const [center, setCenter] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const instructors = useMemo(() => [...new Map(rows.map((row) => [row.instructor_id, instructorName(row)]))], [rows]);
  const centers = useMemo(() => [...new Set(rows.map((row) => row.center))].sort((a,b) => a.localeCompare(b,'ko')), [rows]);
  const visible = rows.filter((row) =>
    (!center || row.center === center) && (!instructor || row.instructor_id === instructor) &&
    (!selectedStatus || sessionStatus(row, clock.value) === selectedStatus));
  const today = koreaDate();
  const groups = [
    { title: '오늘', items: visible.filter((row) => koreaDate(row.starts_at) === today) },
    { title: '이후 일정', items: visible.filter((row) => koreaDate(row.starts_at) > today) },
    { title: '지난 일정', items: visible.filter((row) => koreaDate(row.starts_at) < today).reverse() },
  ];
  return <>
    <div className="filters">
      <label>기관<select value={center} onChange={(e) => setCenter(e.target.value)}>
        <option value="">전체 기관</option>{centers.map((name) => <option key={name}>{name}</option>)}
      </select></label>
      {admin && <label>강사<select value={instructor} onChange={(e) => setInstructor(e.target.value)}>
        <option value="">전체 강사</option>{instructors.map(([id,name]) => <option value={id} key={id}>{name}</option>)}
      </select></label>}
      <label>상태<select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
        <option value="">전체 상태</option>
        {Object.entries(statuses).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <p className="subtext count" aria-live="polite">표시 {visible.length}건</p>
    </div>
    {visible.length ? groups.filter((group) => group.items.length).map((group) => (
      <section className="schedule-section" key={group.title}>
        <h2>{group.title}</h2>
        {group.items.map((row) => <SessionRow key={row.id} row={row} clock={clock} admin={admin} onDone={onDone} />)}
      </section>
    )) : <StatusPanel title="조건에 맞는 일정이 없어요" />}
  </>;
}

export default function Schedule() {
  const { admin, clock, retryClock } = useWorkspace();
  const { state } = useLocation();
  const [month, setMonth] = useState(currentMonth);
  const [receipts, setReceipts] = useState({});
  const [notice, setNotice] = useState(state?.notice ?? '');
  const request = useCallback((signal) => getSessions(month, admin, signal), [month, admin]);
  const result = useResource(request);

  function registered(id, stamp) {
    setReceipts((current) => ({ ...current, [id]: stamp }));
    setNotice('출강을 등록했어요. 월별 정산에 반영됐습니다.');
  }

  return <>
    <PageHeader title={admin ? '전체 출강 일정' : '내 출강 일정'} description={admin
      ? '기관과 강사를 배정하고 출강 등록 내역을 확인하세요.'
      : '오늘 배정된 수업에서 등록 가능 시간이 열리면 출강을 등록하세요.'}
    action={admin && <Button to="/sessions/new">+ 수업 배정</Button>} />
    <div className="toolbar"><MonthControl value={month} onChange={setMonth} /></div>
    {clock.failed && <StatusPanel kind="error" title="서버 시각을 확인하지 못했어요"
      action={<Button onClick={retryClock}>시각 다시 확인</Button>} />}
    <Flash message={notice} />
    <ResourcePanel result={result} item="일정">
      {(data) => data.length === 0 ? (
        <StatusPanel title="이 달에 배정된 수업이 없어요"
          action={admin && <Button to="/sessions/new">첫 수업 배정</Button>} />
      ) : <ScheduleContent key={month} rows={data.map((row) => receipts[row.id]
        ? { ...row, checked_in_at: receipts[row.id] } : row)} admin={admin} clock={clock} onDone={registered} />}
    </ResourcePanel>
  </>;
}
