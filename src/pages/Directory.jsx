import { useState } from 'react';
import { Link } from 'react-router';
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
  const [draft, setDraft] = useState({ name: '', location_note: '', email: '' });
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
    if (instructors && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      next.email = '이메일 주소를 확인해 주세요.';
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
        : { name, location_note: draft.location_note.trim() };
      const temporaryPassword = await settings.save(payload);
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

  const title = settings.name + ' 등록';
  return <form className="panel directory-form" noValidate onSubmit={submit} aria-busy={busy} aria-label={title}>
    <h2>{title}</h2>
    <Flash message={message} error />
    <fieldset disabled={busy}>
      <Field {...field('name')} label={instructors ? '강사 이름' : '기관명'}
        maxLength={maxName} autoComplete="off" required />
      {instructors ? <>
        <Field {...field('email')} label="로그인 이메일" type="email" maxLength={254} autoComplete="off" required />
        <p className="subtext">등록하면 초기 비밀번호가 자동으로 생성돼요.</p>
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

function DirectoryList({ entries, instructors, query }) {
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
      return <li key={item.id}>
        <Link className="panel directory-entry" to={'/schedule?' + search}>
          <div><strong>{name}</strong>{note && <span className="subtext">{note}</span>}</div>
          <span className="directory-arrow" aria-hidden="true">›</span>
        </Link>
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
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');

  const [query, setQuery] = useState('');
  const [credential, setCredential] = useState(null);

  function complete(entry) {
    setNotice(entry.name + (instructors ? ' 강사 계정을 등록했어요.' : ' 기관을 등록했어요.'));
    if (entry.temporaryPassword) setCredential(entry);
    setEditing(false);
    result.reload();
  }

  return <>
    <PageHeader title={settings.name + ' 관리'} description={settings.description}
      action={!editing && !credential && <Button onClick={() => { setNotice(''); setEditing(true); }}>
        + {settings.name} 등록
      </Button>} />
    <Flash message={notice} />
    {editing && <DirectoryForm settings={settings} instructors={instructors}
      onSuccess={complete} onCancel={() => setEditing(false)} />}
    {credential && <InitialCredential entry={credential} onClose={() => setCredential(null)} />}
    <div className="directory-search">
      <Field name={instructors ? 'instructor-search' : 'center-search'}
        label={settings.name + ' 검색'} type="search" value={query}
        placeholder={instructors ? '강사 이름 또는 이메일' : '기관명 또는 장소'}
        onChange={(event) => setQuery(event.target.value)} />
    </div>
    <ResourcePanel result={result} item={settings.name}>
      {(entries) => <DirectoryList entries={entries} instructors={instructors} query={query} />}
    </ResourcePanel>
  </>;
}
