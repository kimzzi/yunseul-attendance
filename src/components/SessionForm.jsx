import { useState } from 'react';
import { createDraft, validateDraft, workError } from '../lib/work';
import Button from './Button';
import Field from './Field';
import Flash from './Flash';

export default function SessionForm({ initial, instructors, centers, defaults, onSave, cancelTo }) {
  const [draft, setDraft] = useState(() => ({ ...createDraft(initial), ...defaults }));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function change(event) {
    const { name, value } = event.target;
    setDraft((old) => {
      if (name !== 'center') return { ...old, [name]: value };
      const center = centers.find((entry) => entry.name === value);
      const previous = centers.find((entry) => entry.name === old.center);
      const useDefault = !old.location || old.location === previous?.location_note;
      return { ...old, center: value, location: useDefault ? center?.location_note ?? '' : old.location };
    });
    setErrors((old) => ({ ...old, [name]: undefined }));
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

  const props = (name) => ({ name, value: draft[name], error: errors[name], onChange: change });
  return <div className="editor-grid">
    <form className="panel" noValidate onSubmit={submit} aria-busy={busy}>
      <Flash message={message} error />
      <fieldset disabled={busy}>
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
          <Field {...props('date')} label="첫 수업일" type="date" required />
          <Field {...props('time')} label="시작 시간" type="time" required />
          {!initial && <Field {...props('repeats')} label="매주 반복 횟수" type="number" min={1} max={16}
            hint="1회는 단일 수업이에요. 4회면 같은 요일과 시간에 4건을 배정해요." required />}
        </div>
        <h2>수업 등록 가능 시간</h2>
        <div className="form-grid">
          <Field {...props('before')} label="수업 시작 전 (분)" type="number" min={0} max={120} required />
          <Field {...props('after')} label="수업 시작 후 (분)" type="number" min={0} max={180} required />
        </div>
        <h2>회당 강사료·기관 청구액</h2>
        <div className="form-grid">
          <Field {...props('centerFee')} label="기관 청구액 (원)" type="number" min={0} step={1} required />
          <Field {...props('instructorFee')} label="강사료 (원)" type="number" min={0} step={1} required />
        </div>
        <div className="actions">
          <Button type="submit">{busy ? '저장 중…' : '배정 저장'}</Button>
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
