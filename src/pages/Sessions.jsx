import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useResource } from '../hooks/useResource';
import { useWorkspace } from '../hooks/useAccount';
import { getCenters } from '../lib/directory';
import { centerDefaults, paymentLabel } from '../lib/centerTerms';
import { isDateKey } from '../lib/calendar';
import { confirmSessions, deleteSession, formatDate, formatTime, getFutureAssignment, getFutureDeletion, getInstructors,
  getSession, instructorName, koreaDate, saveException, saveSessions, sessionStatus, workError } from '../lib/work';
import { RestDayChange, SessionReview } from '../components/InstructorTools';
import { CheckInButton, SessionBadge } from '../components/SessionUI';
import { ResourcePanel } from '../components/Workspace';
import SessionForm from '../components/SessionForm';
import Button from '../components/Button';
import Field from '../components/Field';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

function Actions({ row, clock, onDone, scheduleSearch }) {
  const [action, setAction] = useState('');
  const [note, setNote] = useState('');
  const [deleteScope, setDeleteScope] = useState('single');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const findDeleteScope = useCallback((signal) => action === 'delete' && !row.canceled_at
    ? getFutureDeletion(row.id, signal) : Promise.resolve(null), [action, row.id, row.canceled_at]);
  const deletePreview = useResource(findDeleteScope);
  const remaining = deletePreview.data;
  const bulkDelete = action === 'delete' && deleteScope === 'future';

  async function run(event) {
    event.preventDefault();
    if (busy || (bulkDelete && !remaining?.count)) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'delete') {
        const deleted = await deleteSession(row, bulkDelete ? remaining : null);
        const filters = new URLSearchParams(scheduleSearch);
        filters.set('date', koreaDate(row.starts_at));
        navigate({ pathname: '/schedule', search: '?' + filters.toString() }, { replace: true,
          state: { notice: '미등록 수업 배정 ' + deleted + '건을 삭제했어요.' } });
      } else if (action === 'confirm') {
        await confirmSessions([row.id]);
        onDone('수업을 확정했어요.');
      } else {
        await saveException(row.id, note.trim(), action === 'cancel');
        onDone(action === 'cancel' ? '수업을 취소했어요.' : '누락된 수업 기록을 반영했어요.');
      }
    } catch (problem) {
      setError(workError(problem, '요청을 완료하지 못했어요.'));
      if (bulkDelete && problem.message === 'WORK_FUTURE_DELETE_CHANGED') {
        setDeleteScope('single');
        deletePreview.reload();
      }
    } finally {
      setBusy(false);
    }
  }

  const labels = { confirm: '수업 확정', cancel: '수업 취소', fix: '미등록 수업 보정', delete: '배정 삭제' };
  const switchAction = (value) => {
    if (busy) return;
    setAction(value);
    setError('');
    setNote('');
    setDeleteScope('single');
  };
  const submitLabel = action === 'delete'
    ? bulkDelete ? '이후 배정 ' + (remaining?.count ?? '') + '건 삭제' : '이번 회차 삭제'
    : '이대로 처리';
  const requiresNote = action === 'cancel' || action === 'fix';

  return <div className="record-actions">
    <div className="actions">
      {!row.checked_in_at && !row.canceled_at && <Link className="button button--secondary" to={'/sessions/' + row.id + '/edit'} state={{ scheduleSearch }}>수업 수정</Link>}
      {row.checked_in_at && !row.confirmed_at && !row.canceled_at &&
        <Button onClick={() => switchAction('confirm')}>수업 확정</Button>}
      {!row.confirmed_at && !row.canceled_at &&
        <Button variant="secondary" onClick={() => switchAction('cancel')}>수업 취소</Button>}
      {!row.checked_in_at && !row.canceled_at && clock.value !== null && clock.value >= Date.parse(row.starts_at) &&
        <Button variant="secondary" onClick={() => switchAction('fix')}>미등록 수업 보정</Button>}
      {!row.checked_in_at && <Button variant="quiet" onClick={() => switchAction('delete')}>배정 삭제</Button>}
    </div>
    {action && <form className="panel confirmation" onSubmit={run}>
      <h2>{labels[action]}</h2>
      <Flash message={error} error />
      {action === 'delete' && <>
        <fieldset className="delete-scope" disabled={busy}>
          <legend>삭제 범위</legend>
          <label><input type="radio" name="delete-scope" checked={deleteScope === 'single'}
            onChange={() => { setDeleteScope('single'); setError(''); }} />이번 회차만</label>
          <label><input type="radio" name="delete-scope" checked={deleteScope === 'future'} disabled={!remaining?.count}
            onChange={() => { setDeleteScope('future'); setError(''); }} />이번 회차부터 이후 일정 모두 삭제</label>
        </fieldset>
        {deletePreview.status === 'success' && !remaining?.count &&
          <p className="subtext">함께 삭제할 이후 배정이 없어요.</p>}
        {deletePreview.status === 'loading' && <p className="subtext" role="status">이후 일정을 확인하고 있어요.</p>}
        {deletePreview.status === 'error' && <Button variant="quiet" disabled={busy} onClick={deletePreview.reload}>
          이후 일정 다시 확인
        </Button>}
        {bulkDelete && remaining ? <p>
          {koreaDate(row.starts_at)}부터 {remaining.endDate}까지의 미등록 수업 {remaining.count}건을 삭제할까요?
          {remaining.legacy && <> 같은 강사·기관·과목의 동일 요일과 시간에 이어진 배정이 대상이에요.</>}
        </p> : <p>{formatDate(row.starts_at)} {formatTime(row.starts_at)}의 미등록 수업 배정 1건을 삭제할까요?</p>}
      </>}
      {requiresNote && <Field name="exception-note" label="변경 사유" value={note} minLength={2} maxLength={160}
        onChange={(e) => setNote(e.target.value)} required />}
      <div className="actions">
        <Button type="submit" disabled={busy || (bulkDelete && !remaining?.count)}>
          {busy ? '처리 중…' : submitLabel}
        </Button>
        <Button disabled={busy} onClick={() => switchAction('')} variant="secondary">닫기</Button>
      </div>
    </form>}
  </div>;
}

export function SessionDetail() {
  const { id } = useParams();
  const { admin, clock } = useWorkspace();
  const { state } = useLocation();
  const [message, setMessage] = useState(state?.notice ?? '');
  const [returnSearch, setReturnSearch] = useState(state?.scheduleSearch ?? '');
  const schedule = { pathname: '/schedule', search: returnSearch };
  const request = useCallback((signal) => getSession(id, signal, { billing: admin }), [id, admin]);
  const result = useResource(request);
  const done = (notice) => { setMessage(notice); result.reload(); };
  function restChanged(stamp) {
    const params = new URLSearchParams(returnSearch);
    params.set('date', koreaDate(stamp));
    setReturnSearch('?' + params.toString());
    done('휴무일을 바꿨어요. 수업은 ' + formatDate(stamp) + '에 진행해요.');
  }
  return <>
    <Link className="back-link" to={schedule}>일정으로</Link>
    <Flash message={message} />
    <ResourcePanel result={result} item="수업">
      {(row) => !row ? <StatusPanel title="열 수 있는 수업이 없어요" action={<Button to="/schedule">일정 확인</Button>} /> : <>
        <PageHeader title={row.center} description={row.course} action={<SessionBadge status={sessionStatus(row, clock.value)} />} />
        <div className="session-detail">
          <article className="panel">
            <h2>수업 배정</h2>
            <dl className="details">
              <dt>시작</dt><dd>{formatDate(row.starts_at)} {formatTime(row.starts_at)}</dd>
              <dt>강사</dt><dd>{instructorName(row)}</dd>
              <dt>등록 시간</dt><dd>{formatTime(row.opens_at)} ~ {formatTime(row.closes_at)}</dd>
              <dt>등록 기록</dt><dd>{row.checked_in_at ? formatDate(row.checked_in_at) + ' ' + formatTime(row.checked_in_at) : '대기'}</dd>
              {row.location_note && <><dt>기관 안내</dt><dd>{row.location_note}</dd></>}
              {row.checkin_note && <><dt>변경 사유</dt><dd>{row.checkin_note}</dd></>}
              {admin && row.billing?.payment_rule && <><dt>기관 지급 기준</dt><dd>{paymentLabel(row.billing.payment_rule)}</dd></>}
              {admin && row.billing?.assignment_note && <><dt>요구사항·특이사항</dt><dd className="assignment-note">{row.billing.assignment_note}</dd></>}
            </dl>
            {!admin && <CheckInButton row={row} clock={clock} onDone={() => done('수업 시작을 기록했어요. 후기는 나중에 작성해도 돼요.')} />}
          </article>
        </div>
        {!row.checked_in_at && !row.canceled_at && clock.value !== null && clock.value < Date.parse(row.starts_at)
          && <RestDayChange row={row} onDone={restChanged} />}
        {row.checked_in_at && (!row.canceled_at || admin) && <SessionReview id={row.id}
          editable={!admin} />}
        {admin && <Actions row={row} clock={clock} onDone={done} scheduleSearch={schedule.search} />}
      </>}
    </ResourcePanel>
  </>;
}

export function SessionEditor({ edit = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { state: navigation } = useLocation();
  const scheduleParams = new URLSearchParams(edit ? navigation?.scheduleSearch : params);
  const schedule = '/schedule' + (scheduleParams.size ? '?' + scheduleParams.toString() : '');
  const instructors = useResource(getInstructors);
  const centers = useResource(getCenters);
  const request = useCallback(async (signal) => edit ? Promise.all([
    getSession(id, signal, { rates: true, billing: true }), getFutureAssignment(id, signal),
  ]) : [null, null], [id, edit]);
  const record = useResource(request);

  async function save(draft) {
    const stored = await saveSessions(draft, edit ? id : null);
    if (stored.id) {
      const bulk = draft.editScope === 'future';
      if (bulk) {
        scheduleParams.set('date', stored.date);
        if (scheduleParams.has('center')) scheduleParams.set('center', draft.center);
        if (scheduleParams.has('instructor')) scheduleParams.set('instructor', draft.instructor);
        scheduleParams.delete('instructorName');
      }
      const changes = bulk && [
        stored.changed > 0 && stored.changed + '회 수정',
        stored.added > 0 && stored.added + '회 추가',
        stored.canceled > 0 && stored.canceled + '회 취소',
      ].filter(Boolean).join(' · ');
      navigate('/sessions/' + stored.id, {
        state: { scheduleSearch: scheduleParams.size ? '?' + scheduleParams.toString() : '',
          notice: bulk ? '이후 일정을 변경했어요. ' + changes
            : edit ? '이번 회차를 수정했어요.' : '수업 1회를 배정했어요.' },
      });
      return;
    }

    scheduleParams.set('date', draft.date);
    if (scheduleParams.get('view') !== 'calendar') scheduleParams.set('view', 'month');
    const message = stored.created ? '정기 수업 ' + stored.created + '회를 배정했어요.' : '이 기간의 정기 수업은 이미 등록되어 있어요.';
    const retained = stored.retained ? ' 기존 일정 ' + stored.retained + '회는 유지했어요.' : '';
    navigate('/schedule?' + scheduleParams.toString(), { state: { notice: message + retained } });
  }

  return <>
    <Link className="back-link" to={edit ? '/sessions/' + id : schedule}
      state={edit ? { scheduleSearch: navigation?.scheduleSearch } : undefined}>일정으로</Link>
    <PageHeader title={edit ? '수업 수정' : '새 수업 배정'}
      description={edit ? '보강 날짜, 시간 또는 대타 강사를 지정할 수 있어요.' : '정기 수업은 배정 시작일과 계약 종료일을 입력해 주세요.'} />
    <ResourcePanel result={instructors} item="강사">
      {(people) => <ResourcePanel result={centers} item="기관">
        {(places) => <ResourcePanel result={record} item="배정">
          {([original, future]) => {
            if (edit && (!original || original.checked_in_at || original.canceled_at)) {
              return <StatusPanel title="수정할 수 있는 배정이 없어요" action={<Button to="/schedule">일정 확인</Button>} />;
            }
            if (!people.length || (!original && !places.length)) {
              return <StatusPanel title="배정할 기관과 강사를 먼저 등록해 주세요" action={<div className="actions">
                {!places.length && <Button to="/centers">기관 관리</Button>}
                {!people.length && <Button to="/instructors">강사 관리</Button>}
              </div>} />;
            }
            const center = !edit && places.find((place) => place.name === params.get('center'));
            const staff = !edit && people.find((person) => person.id === params.get('instructor'));
            const date = !edit && params.get('date');
            const defaults = {
              ...(center && { ...centerDefaults(center), center: center.name, location: center.location_note }),
              ...(staff && { instructor: staff.id }),
              ...(isDateKey(date) && { date }),
            };
            return <SessionForm key={id ?? 'new'} initial={original} future={future} instructors={people} centers={places}
              defaults={defaults} onSave={save} cancelTo={edit ? '/sessions/' + id : schedule} />;
          }}
        </ResourcePanel>}
      </ResourcePanel>}
    </ResourcePanel>
  </>;
}
