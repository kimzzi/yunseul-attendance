import { useState } from 'react';
import { Link } from 'react-router';
import { getCenters, getInstructorDirectory, saveCenter, saveInstructorName, registerInstructor } from '../lib/directory';
import { centerDefaults, maxContractNoteLength, paymentLabel } from '../lib/centerTerms';
import { money } from '../lib/work';
import { MonthlyFrequencyField, PaymentFields } from '../components/CenterTermsFields';
import { useResource } from '../hooks/useResource';
import { ResourcePanel } from '../components/Workspace';
import Button from '../components/Button';
import Field from '../components/Field';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

const directoryKinds = {
  centers: {
    name: '기관',
    description: '기관별 정산 조건을 저장하면 수업 배정에 자동으로 입력돼요.',
    load: getCenters,
    save: saveCenter,
    update: saveCenter,
  },
  instructors: {
    name: '강사',
    description: '강사 계정을 만든 뒤 강사 이름을 눌러 일정과 수업 배정을 확인하세요.',
    load: getInstructorDirectory,
    save: registerInstructor,
    update: saveInstructorName,
  },
};

function DirectoryForm({ settings, instructors, original, onSuccess, onCancel }) {
  const [draft, setDraft] = useState(() => ({
    name: original?.display_name ?? original?.name ?? '', location_note: original?.location_note ?? '', email: '',
    ...centerDefaults(original),
  }));
  const registeringInstructor = instructors && !original;
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const maxName = instructors ? 80 : 100;

  function change(event) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const name = draft.name.trim();
    const email = draft.email.trim();
    const next = {};
    if (!name || name.length > maxName) next.name = '이름을 1~' + maxName + '자로 입력해 주세요.';
    if (registeringInstructor && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      next.email = '이메일 주소를 확인해 주세요.';
    }
    if (!instructors && draft.centerFee !== '' &&
        (!/^\d+$/.test(draft.centerFee) || Number(draft.centerFee) > 100_000_000)) {
      next.centerFee = '기관 정산금을 원 단위 정수로 입력해 주세요.';
    }
    if (!instructors && draft.assignmentNote.trim().length > maxContractNoteLength) {
      next.assignmentNote = '특이사항을 1,000자 이내로 입력해 주세요.';
    }
    setErrors(next);
    setMessage('');
    const firstInvalid = Object.keys(next)[0];
    if (firstInvalid) {
      form.elements.namedItem(firstInvalid)?.focus();
      return;
    }

    setBusy(true);
    try {
      const payload = instructors
        ? { name, email }
        : {
          name, location_note: draft.location_note.trim(),
          center_fee: draft.centerFee === '' ? null : Number(draft.centerFee),
          include_fifth_week: draft.includeFifthWeek === 'all',
          payment_rule: draft.paymentRule || null, contract_note: draft.assignmentNote.trim(),
        };
      const temporaryPassword = original
        ? await settings.update(payload, original.id)
        : await settings.save(payload);
      onSuccess({ name, email, temporaryPassword });
    } catch (problem) {
      setMessage(problem.message);
    } finally {
      setBusy(false);
    }
  }

  function field(name) {
    return { name, value: draft[name], onChange: change, error: errors[name] };
  }

  const title = original ? (instructors ? '강사 이름 수정' : '기관 설정 수정') : settings.name + ' 등록';
  return <form className="panel directory-form" noValidate onSubmit={submit} aria-busy={busy} aria-label={title}>
    <h2>{title}</h2>
    <Flash message={message} error />
    <fieldset disabled={busy}>
      <Field {...field('name')} label={instructors ? '강사 이름' : '기관명'}
        maxLength={maxName} autoComplete="off" required
        hint={original ? '기존 수업과 정산 내역에도 수정한 이름이 표시돼요.' : undefined} />
      {registeringInstructor && <>
        <Field {...field('email')} label="로그인 이메일" type="email" maxLength={254} autoComplete="off" required />
        <p className="subtext">등록하면 초기 비밀번호가 자동으로 생성돼요.</p>
      </>}
      {!instructors && <>
        <Field {...field('location_note')} label="기본 장소 안내" maxLength={300}
          placeholder="예: 2층 프로그램실" />
        <div className="form-grid">
          <Field {...field('centerFee')} label="회당 기관 정산금 (원)" type="number" min={0}
            max={100_000_000} step={1} placeholder="예: 60000" />
          <MonthlyFrequencyField {...field('includeFifthWeek')} />
          <PaymentFields rule={draft.paymentRule}
            onChange={(paymentRule) => setDraft((current) => ({ ...current, paymentRule }))} />
        </div>
        <Field {...field('assignmentNote')} label="요구사항·특이사항" as="textarea" rows={3}
          maxLength={maxContractNoteLength} placeholder="예: 공휴일 보강은 기관과 사전 협의"
          hint="수업 배정에 자동으로 채워지는 대표용 메모예요." />
      </>}
      <div className="actions">
        <Button type="submit">{busy ? '저장 중…' : original ? '변경사항 저장' : title + ' 저장'}</Button>
        <Button variant="secondary" onClick={onCancel}>닫기</Button>
      </div>
    </fieldset>
  </form>;
}

function DirectoryList({ entries, instructors, query, onEdit }) {
  const term = query.trim().toLocaleLowerCase('ko');
  const filtered = entries.filter((item) => [
    item.name, item.display_name, item.contact_email, item.location_note,
  ].some((value) => value?.toLocaleLowerCase('ko').includes(term)));

  if (!filtered.length) {
    const title = term ? '검색 결과가 없어요' : instructors ? '등록된 강사가 없어요' : '등록된 기관이 없어요';
    return <StatusPanel kind="empty" title={title} />;
  }
  return <ul className="directory-list">
    {filtered.map((item) => {
      const name = instructors ? item.display_name : item.name;
      const note = instructors ? item.contact_email : item.location_note;
      const scope = instructors ? { instructor: item.id, instructorName: name } : { center: name };
      const search = new URLSearchParams({ view: 'month', ...scope }).toString();
      const terms = [
        item.center_fee != null && '회당 ' + money(item.center_fee),
        paymentLabel(item.payment_rule),
        item.include_fifth_week === false && '월 최대 4회',
      ].filter(Boolean).join(' · ');
      return <li key={item.id} className="panel directory-entry">
        <Link className="directory-entry-link" to={'/schedule?' + search}>
          <div><strong>{name}</strong>{note && <span className="subtext">{note}</span>}
            {!instructors && terms && <div className="subtext">{terms}</div>}</div>
          <span className="directory-arrow" aria-hidden="true">›</span>
        </Link>
        <Button variant="secondary" aria-label={name + (instructors ? ' 이름 수정' : ' 설정 수정')}
          onClick={() => onEdit(item)}>{instructors ? '이름 수정' : '설정 수정'}</Button>
      </li>;
    })}
  </ul>;
}

function InitialCredential({ entry, onClose }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(entry.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return <section className="panel credential-panel" aria-labelledby="credential-title">
    <h2 id="credential-title">초기 비밀번호</h2>
    <p>{entry.name} 강사에게 로그인 이메일과 아래 비밀번호를 직접 전달하세요. 첫 로그인에서 강사가 새 비밀번호를 설정합니다.</p>
    <dl className="details">
      <dt>로그인 이메일</dt><dd>{entry.email}</dd>
      <dt>초기 비밀번호</dt><dd><code>{entry.temporaryPassword}</code></dd>
    </dl>
    <p className="subtext">초기 비밀번호는 이 화면에서 한 번만 확인할 수 있어요.</p>
    <div className="actions">
      <Button variant="secondary" onClick={copy}>{copied ? '복사 완료' : '비밀번호 복사'}</Button>
      <Button variant="quiet" onClick={onClose}>확인</Button>
    </div>
  </section>;
}

export default function Directory({ kind }) {
  const settings = directoryKinds[kind];
  const instructors = kind === 'instructors';
  const result = useResource(settings.load);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');

  const [query, setQuery] = useState('');
  const [credential, setCredential] = useState(null);

  function complete(entry) {
    const action = editing?.id ? (instructors ? ' 강사 이름을 수정했어요.' : ' 설정을 수정했어요.')
      : (instructors ? ' 강사 계정을 등록했어요.' : ' 기관을 등록했어요.');
    setNotice(entry.name + action);
    if (entry.temporaryPassword) setCredential(entry);
    if (editing?.id) setQuery('');
    setEditing(null);
    result.reload();
  }

  return <>
    <PageHeader title={settings.name + ' 관리'} description={settings.description}
      action={!editing && !credential && <Button onClick={() => { setNotice(''); setEditing({}); }}>
        + {settings.name} 등록
      </Button>} />
    <Flash message={notice} />
    {editing && <DirectoryForm key={editing.id ?? 'new'} settings={settings} instructors={instructors}
      original={editing.id ? editing : null}
      onSuccess={complete} onCancel={() => setEditing(null)} />}
    {credential && <InitialCredential entry={credential} onClose={() => setCredential(null)} />}
    <div className="directory-search">
      <Field name={instructors ? 'instructor-search' : 'center-search'}
        label={settings.name + ' 검색'} type="search" value={query}
        placeholder={instructors ? '강사 이름 또는 이메일' : '기관명 또는 장소'}
        onChange={(event) => setQuery(event.target.value)} />
    </div>
    <ResourcePanel result={result} item={settings.name}>
      {(entries) => <DirectoryList entries={entries} instructors={instructors} query={query}
        onEdit={(item) => { setNotice(''); setEditing(item); window.scrollTo({ top: 0 }); }} />}
    </ResourcePanel>
  </>;
}
