import { useState } from 'react';
import { createDraft, formatDate, validateDraft, workError } from '../lib/work';
import { annualContractEnd, isDateKey, weeklyPeriod } from '../lib/calendar';
import { centerDefaults, maxContractNoteLength } from '../lib/centerTerms';
import { MonthlyFrequencyField, PaymentFields } from './CenterTermsFields';
import Button from './Button';
import Field from './Field';
import Flash from './Flash';

export default function SessionForm({ initial, future, instructors, centers, defaults, onSave, cancelTo }) {
  const [draft, setDraft] = useState(() => {
    const assignment = { ...createDraft(initial), ...defaults };
    const restByMonth = Object.groupBy(future?.restDates ?? [], (day) => day.slice(0, 7));
    return { ...assignment, endDate: annualContractEnd(assignment.date), restByMonth,
      editScope: 'single', future, originalStart: initial?.starts_at };
  });
  const [endEdited, setEndEdited] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function change(event) {
    const { name, value } = event.target;
    if (name === 'endDate') setEndEdited(true);
    setDraft((old) => {
      if (name === 'date' && !endEdited && isDateKey(value)) {
        return { ...old, date: value, endDate: annualContractEnd(value) };
      }
      if (name !== 'center') return { ...old, [name]: value };
      const center = centers.find((entry) => entry.name === value);
      const previous = centers.find((entry) => entry.name === old.center);
      const useDefault = !old.location || old.location === previous?.location_note;
      return { ...old, ...centerDefaults(center), center: value,
        location: useDefault ? center?.location_note ?? '' : old.location };
    });
    setErrors((old) => ({
      ...old, [name]: undefined,
      ...(['date', 'frequency', 'includeFifthWeek', 'center'].includes(name) ? { endDate: undefined } : {}),
      ...(name === 'center' ? { centerFee: undefined, assignmentNote: undefined } : {}),
    }));
  }

  function selectRestDate(month, selected, index, day) {
    const dates = selected.with(index, day);
    setDraft((old) => ({ ...old, restByMonth: { ...old.restByMonth, [month]: dates } }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    setMessage('');
    const first = Object.keys(nextErrors)[0];
    if (first) { form.elements.namedItem(first)?.focus(); return; }
    setBusy(true);
    try { await onSave(draft); }
    catch (error) { setMessage(workError(error, '저장하지 못했어요. 입력 내용과 연결 상태를 확인해 주세요.')); }
    finally { setBusy(false); }
  }

  const weekly = !initial && draft.frequency === 'weekly';
  const changeFuture = Boolean(initial && future && draft.editScope === 'future');
  const period = (weekly || changeFuture) && weeklyPeriod(draft.date,
    changeFuture ? future.endDate : draft.endDate, changeFuture ? future.includeFifthWeek : draft.includeFifthWeek === 'all',
    draft.restByMonth, changeFuture ? future.priorByMonth : undefined);
  const selectedCenter = centers.find((entry) => entry.name === draft.center);
  const props = (name) => ({ name, value: draft[name], error: errors[name], onChange: change });
  return <div className="editor-grid">
    <form className="panel" noValidate onSubmit={submit} aria-busy={busy}>
      <Flash message={message} error />
      <fieldset disabled={busy}>
        {future && <Field {...props('editScope')} label="변경 범위" as="select"
          hint={changeFuture ? '이 회차부터 계약 종료일까지 적용해요. 이미 시작을 기록했거나 따로 조정한 회차는 유지돼요.' : undefined}>
          <option value="single">이번 회차만</option>
          <option value="future">이번 회차부터 이후 일정</option>
        </Field>}
        <div className="form-grid">
          <Field {...props('center')} label="기관" as="select" required>
            <option value="">기관을 선택하세요</option>
            {initial?.center && !centers.some((entry) => entry.name === initial.center) &&
              <option value={initial.center}>{initial.center}</option>}
            {centers.map(({ id, name }) => <option key={id} value={name}>{name}</option>)}
          </Field>
          <Field {...props('instructor')} label="담당 강사" as="select" required>
            <option value="">강사를 선택하세요</option>
            {instructors.map(({id,display_name}) => <option key={id} value={id}>{display_name}</option>)}
          </Field>
          <Field {...props('course')} label="과목명" placeholder="예: 신체레크리에이션" maxLength={100} required />
          <Field {...props('location')} label="기관 안내" placeholder="예: 2층 프로그램실" maxLength={300} />
          {!initial && <Field {...props('frequency')} label="배정 방식" as="select">
            <option value="weekly">정기 수업 · 매주</option>
            <option value="once">1회 수업</option>
          </Field>}
          <Field {...props('date')} label={changeFuture ? '변경 시작일' : weekly ? '배정 시작일' : '수업일'} type="date" required />
          <Field {...props('time')} label="시작 시간" type="time" required />
          {weekly && <Field {...props('endDate')} label="계약 종료일" type="date"
            min={draft.date || undefined} hint="기본 기간은 1년이에요. 계약 기간에 맞게 종료일을 바꿀 수 있어요." required />}
        </div>
        {changeFuture && <p className="subtext">계약 종료일 {future.endDate} · 종료일을 넘기는 회차는 취소돼요.</p>}
        {weekly && <MonthlyFrequencyField {...props('includeFifthWeek')} />}
        {period && period.restChoices.length > 0 && <>
          <h2>월별 휴무일</h2>
          <p className="subtext">마지막 날짜가 기본으로 선택돼요. 협의한 날짜로 바꿀 수 있어요.</p>
          <div className="form-grid">
            {period.restChoices.flatMap(({ month, dates, selected }) => {
              const [year, number] = month.split('-');
              const label = year + '년 ' + Number(number) + '월 휴무일';
              return selected.map((chosen, index) => <Field key={month + '-' + index}
                name={'rest-' + month + '-' + index}
                label={selected.length > 1 ? label + ' ' + (index + 1) : label}
                as="select" value={chosen}
                onChange={(event) => selectRestDate(month, selected, index, event.target.value)} required>
                {dates.filter((day) => day === chosen || !selected.includes(day))
                  .map((day) => <option key={day} value={day}>{formatDate(day)}</option>)}
              </Field>);
            })}
          </div>
        </>}
        {period && <p className="subtext" role="status">
          {period.count ? <>매주 {period.weekday}요일 · {changeFuture ? '배정 후보' : '총'} {period.count}회
            {' · 마지막 수업일 ' + formatDate(period.lastDay)}</> : '이 기간에 선택된 수업일이 없어요.'}
        </p>}
        <h2>수업 등록 가능 시간</h2>
        <div className="form-grid">
          <Field {...props('before')} label="수업 시작 전 (분)" type="number" min={0} max={120} required />
          <Field {...props('after')} label="수업 시작 후 (분)" type="number" min={0} max={180} required />
        </div>
        <h2>정산 조건</h2>
        {selectedCenter && <p className="subtext">
          {changeFuture ? '수정한 정산 조건은 변경 대상 수업에 적용돼요.' : initial ? '이 회차의 정산 조건을 수정할 수 있어요.' : '기관 기본값을 불러왔어요. 이 배정에 필요한 조건만 수정하세요.'}
        </p>}
        <div className="form-grid">
          <Field {...props('centerFee')} label="회당 기관 정산금 (원)" inputMode="numeric" pattern="[0-9]*" required />
          <Field {...props('instructorFee')} label="회당 강사료 (원)" inputMode="numeric" pattern="[0-9]*" required />
          <PaymentFields rule={draft.paymentRule}
            onChange={(paymentRule) => setDraft((current) => ({ ...current, paymentRule }))} />
        </div>
        <Field {...props('assignmentNote')} label="요구사항·특이사항" as="textarea"
          rows={3} maxLength={maxContractNoteLength} hint="이 배정에 저장되는 대표용 메모예요." />
        <div className="actions">
          <Button type="submit">{busy ? '저장 중…' : changeFuture ? '이후 일정 변경 저장' : '배정 저장'}</Button>
          {!busy && <Button to={cancelTo} variant="secondary">돌아가기</Button>}
        </div>
      </fieldset>
    </form>
    <aside className="panel draft">
      <p className="eyebrow">강사 화면 미리보기</p>
      <h2>{draft.center.trim() || '기관명'}</h2>
      <p>{draft.course.trim() || '과목명'} · {draft.date} {draft.time}</p>
      <p className="subtext">시작 전 {draft.before || '0'}분부터 시작 후 {draft.after || '0'}분까지</p>
    </aside>
  </div>;
}
