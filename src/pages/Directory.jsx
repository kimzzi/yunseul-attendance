import { useState } from 'react';
import { getCenters, getInstructorDirectory, registerCenter, registerInstructor } from '../lib/directory';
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
    description: '수업을 진행하는 기관을 등록하면 수업 배정에서 바로 선택할 수 있어요.',
    load: getCenters,
    save: registerCenter,
  },
  instructors: {
    name: '강사',
    description: '강사의 출강 앱 로그인 계정을 만들고 수업 배정에 연결하세요.',
    load: getInstructorDirectory,
    save: registerInstructor,
  },
};

function DirectoryForm({ settings, instructors, onSuccess, onCancel }) {
  const [draft, setDraft] = useState({ name: '', location_note: '', email: '', password: '' });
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
    if (instructors) {
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = '이메일 주소를 확인해 주세요.';
      if (draft.password.trim().length < 12 || new TextEncoder().encode(draft.password).length > 72) {
        next.password = '비밀번호는 12자 이상, 최대 72바이트로 입력해 주세요.';
      }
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
        ? { name, email, password: draft.password }
        : { name, location_note: draft.location_note.trim() };
      await settings.save(payload);
      onSuccess(name);
    } catch (problem) {
      setMessage(problem.message);
    } finally {
      setBusy(false);
    }
  }

  function field(name) {
    return { name, value: draft[name], onChange: change, error: errors[name] };
  }

  const title = settings.name + ' 등록';
  return <form className="panel directory-form" noValidate onSubmit={submit} aria-busy={busy} aria-label={title}>
    <h2>{title}</h2>
    <Flash message={message} error />
    <fieldset disabled={busy}>
      <Field {...field('name')} label={instructors ? '강사 이름' : '기관명'}
        maxLength={maxName} autoComplete="off" required />
      {instructors ? <>
        <Field {...field('email')} label="로그인 이메일" type="email" maxLength={254} autoComplete="off" required />
        <Field {...field('password')} label="초기 비밀번호" type="password" maxLength={72}
          hint="영문·숫자·기호를 섞어 12자 이상을 권장해요. 생성 후 강사 본인에게 직접 전달하세요."
          autoComplete="new-password" required />
      </> : <Field {...field('location_note')} label="기본 장소 안내" maxLength={300}
        placeholder="예: 2층 프로그램실"
        hint="이 기관을 선택하면 수업 배정의 장소 안내에 자동으로 입력돼요." />}
      <div className="actions">
        <Button type="submit">{busy ? '등록 중…' : title + ' 저장'}</Button>
        <Button variant="secondary" onClick={onCancel}>닫기</Button>
      </div>
    </fieldset>
  </form>;
}

function DirectoryList({ entries, instructors }) {
  if (!entries.length) return <StatusPanel title={instructors ? '등록된 강사가 없어요' : '등록된 기관이 없어요'} />;
  return <ul className="directory-list">
    {entries.map((item) => <li className="panel directory-entry" key={item.id}>
      <strong>{instructors ? item.display_name : item.name}</strong>
      {(instructors ? item.contact_email : item.location_note) &&
        <span className="subtext">{instructors ? item.contact_email : item.location_note}</span>}
    </li>)}
  </ul>;
}

export default function Directory({ kind }) {
  const settings = directoryKinds[kind];
  const instructors = kind === 'instructors';
  const result = useResource(settings.load);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');

  function complete(name) {
    setNotice(name + (instructors ? ' 강사 계정을 등록했어요.' : ' 기관을 등록했어요.'));
    setEditing(false);
    result.reload();
  }

  return <>
    <PageHeader title={settings.name + ' 관리'} description={settings.description}
      action={!editing && <Button onClick={() => { setNotice(''); setEditing(true); }}>
        + {settings.name} 등록
      </Button>} />
    <Flash message={notice} />
    {editing && <DirectoryForm settings={settings} instructors={instructors}
      onSuccess={complete} onCancel={() => setEditing(false)} />}
    <ResourcePanel result={result} item={settings.name}>
      {(entries) => <DirectoryList entries={entries} instructors={instructors} />}
    </ResourcePanel>
  </>;
}
