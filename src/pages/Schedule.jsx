import { useCallback, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { calendarObservances } from '../lib/calendarObservances';
import { isDateKey, monthBounds, shiftDay, weekStart } from '../lib/calendar';
import { formatDate, getAssignedDay, getSchedule, instructorName, isInstructorId, koreaDate, sessionStatus, statuses } from '../lib/work';
import { useResource } from '../hooks/useResource';
import { useWorkspace } from '../hooks/useAccount';
import { SessionRow } from '../components/SessionUI';
import MonthlyCalendar from '../components/MonthlyCalendar';
import ScheduleCalendar from '../components/ScheduleCalendar';
import ScheduleDateTabs from '../components/ScheduleDateTabs';
import { ResourcePanel } from '../components/Workspace';
import Button from '../components/Button';
import Field from '../components/Field';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

const noRows = [];

function groupSessions(rows) {
  const byDay = new Map();
  for (const row of rows) {
    const day = koreaDate(row.starts_at);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(row);
  }
  return byDay;
}

function ScheduleFilters({ centers, instructors, admin, filters, selectedInstructor, onChange }) {
  const active = Object.values(filters).filter(Boolean).length;
  const update = (name, value) => onChange({ ...filters, [name]: value });
  return <details className="schedule-filters">
    <summary>필터{active > 0 && <span className="filter-count">{active}개</span>}</summary>
    <div className="schedule-filter-fields">
      <Field name="schedule-center" label="기관" as="select" value={filters.center}
        onChange={(event) => update('center', event.target.value)}>
        <option value="">전체 기관</option>
        {filters.center && !centers.includes(filters.center) && <option>{filters.center}</option>}
        {centers.map((name) => <option key={name}>{name}</option>)}
      </Field>
      {admin && <Field name="schedule-instructor" label="강사" as="select" value={filters.instructor}
        onChange={(event) => update('instructor', event.target.value)}>
        <option value="">전체 강사</option>
        {filters.instructor && !instructors.has(filters.instructor) &&
          <option value={filters.instructor}>{selectedInstructor || '선택한 강사'}</option>}
        {[...instructors].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </Field>}
      <Field name="schedule-status" label="상태" as="select" value={filters.status}
        onChange={(event) => update('status', event.target.value)}>
        <option value="">전체 상태</option>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Field>
      {active > 0 && <Button variant="quiet" onClick={() => onChange({ center: '', instructor: '', status: '' })}>필터 해제</Button>}
    </div>
  </details>;
}

export default function Schedule() {
  const { admin, clock, retryClock } = useWorkspace();
  const { search, state } = useLocation();
  const [params, setParams] = useSearchParams();
  const today = koreaDate(clock.value ?? Date.now());
  const selected = params.get('date');
  const center = admin ? params.get('center')?.slice(0, 100) ?? '' : '';
  const instructorParam = params.get('instructor');
  const instructor = admin && isInstructorId(instructorParam) ? instructorParam : '';
  const selectedInstructor = instructor ? params.get('instructorName')?.slice(0, 80) ?? '' : '';
  const hasScope = Boolean(center || instructor);
  const findDate = hasScope && !isDateKey(selected);
  const lookup = useCallback((signal) => findDate
    ? getAssignedDay(center, instructor, today, signal) : Promise.resolve(null), [findDate, center, instructor, today]);
  const assignedDate = useResource(lookup);
  const locating = findDate && assignedDate.status === 'loading';
  const day = isDateKey(selected) ? selected : assignedDate.data ?? today;
  const view = params.get('view');
  const mode = view === 'month' || view === 'calendar' ? view : 'day';
  const week = weekStart(day);
  const month = day.slice(0, 7);
  const monthRange = monthBounds(month);
  const start = weekStart(monthRange.start);
  const end = shiftDay(weekStart(shiftDay(monthRange.end, -1)), 7);
  const request = useCallback((signal) => locating ? Promise.resolve(noRows) : getSchedule(start, end, signal),
    [start, end, locating]);
  const result = useResource(request);
  const [personalCenter, setPersonalCenter] = useState('');
  const filters = { center: admin ? center : personalCenter, instructor, status: params.get('status') ?? '' };
  const [receipts, setReceipts] = useState({});
  const [notice, setNotice] = useState(state?.notice ?? '');

  const raw = result.status === 'success' ? result.data : noRows;
  const groups = useMemo(() => groupSessions(raw.map((row) => receipts[row.id]
    ? { ...row, checked_in_at: row.checked_in_at ?? receipts[row.id] } : row)), [raw, receipts]);
  const monthRows = useMemo(() => raw.filter((row) => koreaDate(row.starts_at).startsWith(month)), [raw, month]);
  const centers = useMemo(() => [...new Set(monthRows.map((row) => row.center))]
    .sort((a, b) => a.localeCompare(b, 'ko')), [monthRows]);
  const instructors = useMemo(() => new Map(monthRows.map((row) => [row.instructor_id, instructorName(row)])), [monthRows]);
  const counts = useMemo(() => new Map([...groups].map(([date, rows]) => [date, rows.length])), [groups]);

  function selectDate(date, view = mode) {
    if (!isDateKey(date)) return;
    const next = new URLSearchParams(params);
    next.set('date', date);
    if (view === 'day') next.delete('view');
    else next.set('view', view);
    setParams(next, { replace: true });
    setNotice('');
  }

  function setFilters(values) {
    const next = new URLSearchParams(params);
    next.set('date', day);
    if (!admin) setPersonalCenter(values.center);
    if (values.instructor !== instructor) next.delete('instructorName');
    for (const [key, value] of Object.entries(values)) {
      if (key === 'center' && !admin) continue;
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }

  function registered(id, timestamp) {
    setReceipts((current) => ({ ...current, [id]: timestamp }));
    setNotice('수업 시작을 기록해 월별 정산에 반영했어요. 후기는 나중에 작성해도 돼요.');
  }

  const inScope = mode === 'day' ? [[day, groups.get(day) ?? noRows]]
    : [...groups].filter(([date]) => date.startsWith(month));
  const visible = inScope.map(([date, rows]) => [date, rows.filter((row) =>
    (!filters.center || row.center === filters.center) &&
    (!filters.instructor || row.instructor_id === filters.instructor) &&
    (!filters.status || sessionStatus(row, clock.value) === filters.status))]);
  const displayGroups = mode === 'calendar' && !filters.status
    ? visible.map(([date, rows]) => [date, rows.filter((row) => !row.canceled_at)])
    : visible;
  const total = displayGroups.reduce((count, [, rows]) => count + rows.length, 0);
  const scheduledDates = visible.filter(([, rows]) => rows.length > 0);
  const selectedGroup = mode === 'month'
    ? scheduledDates.find(([date]) => date >= day) ?? scheduledDates.at(-1)
    : [day, displayGroups.find(([date]) => date === day)?.[1] ?? noRows];
  const activeDate = selectedGroup?.[0];
  const returnParams = new URLSearchParams(params);
  if (mode === 'month' && activeDate) returnParams.set('date', activeDate);
  const returnSearch = returnParams.size ? '?' + returnParams.toString() : search;
  const hasFilters = Object.values(filters).some(Boolean);
  const dayLabel = (day === today ? '오늘 · ' : '') + formatDate(day);
  const selectedObservances = mode === 'calendar' ? calendarObservances(day) : [];
  const monthLabel = Number(month.slice(-2)) + '월 일정';
  const scopeLabel = [center, instructors.get(instructor) || selectedInstructor].filter(Boolean).join(' · ');
  const newAssignment = new URLSearchParams({ date: activeDate ?? day });
  if (mode !== 'day') newAssignment.set('view', mode);
  if (center) newAssignment.set('center', center);
  if (instructor) newAssignment.set('instructor', instructor);

  return <div className="schedule-view">
    <PageHeader compact title={hasScope ? '수업 배정 내역' : admin ? '전체 수업 일정' : '내 수업 일정'}
      description={scopeLabel || undefined}
      action={admin && <Button to={'/sessions/new?' + newAssignment.toString()}>+ 수업 배정</Button>} />
    <ScheduleCalendar day={day} today={today} start={week} counts={counts} mode={mode}
      onDay={selectDate} onMode={(view) => selectDate(day, view)} />
    {clock.failed && <StatusPanel kind="error" title="서버 시각을 확인하지 못했어요"
      action={<Button onClick={retryClock}>시각 다시 확인</Button>} />}
    <Flash message={notice} />
    <ResourcePanel result={locating ? assignedDate : result} item="일정">
      {() => <>
        <ScheduleFilters centers={centers} instructors={instructors} admin={admin}
          filters={filters} selectedInstructor={selectedInstructor} onChange={setFilters} />
        {mode === 'calendar' && <MonthlyCalendar month={month} selected={day} today={today}
          byDay={new Map(displayGroups)} total={total} onSelect={selectDate} />}
        <section id="schedule-day-results" className="schedule-section" aria-labelledby="schedule-day">
          <div className="schedule-section-head">
            <h2 id="schedule-day">{mode === 'month' ? monthLabel : dayLabel}</h2>
            <p className="schedule-count" aria-live="polite">{mode === 'calendar' ? selectedGroup[1].length : total}건</p>
          </div>
          {selectedObservances.length > 0 && <div className="month-grid-selected-labels">
            {selectedObservances.map(({ label, kind }) =>
              <span className={'month-grid-label month-grid-label--' + kind} key={label}>{label}</span>)}
          </div>}
          {!selectedGroup?.[1].length ? <StatusPanel kind="empty"
            title={hasFilters ? '조건에 맞는 일정이 없어요' : '배정된 수업이 없어요'} />
            : <>
              {mode === 'month' && <ScheduleDateTabs dates={scheduledDates} selected={activeDate} onSelect={selectDate} />}
              <div className="schedule-card-grid" id={mode === 'month' ? 'schedule-tab-panel' : undefined}
                role={mode === 'month' ? 'tabpanel' : undefined}
                aria-labelledby={mode === 'month' ? 'schedule-tab-' + activeDate : undefined}
                tabIndex={mode === 'month' ? 0 : undefined}>
                {selectedGroup[1].map((row) => <SessionRow key={row.id} row={row} clock={clock}
                  admin={admin} onDone={registered}
                  scheduleSearch={returnSearch} />)}
              </div>
            </>}
        </section>
      </>}
    </ResourcePanel>
  </div>;
}
