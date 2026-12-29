import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useWorkspace } from '../hooks/useAccount';
import { supabase } from '../lib/supabase';
import Button from '../components/Button';
import Field from '../components/Field';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';

const blank = { current: '', password: '', confirm: '' };

export default function Password() {
  const { profile, reloadProfile } = useWorkspace();
  const navigate = useNavigate();
  const pendingSetup = profile.must_change_password;
  const [draft, setDraft] = useState(blank);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    if (draft.password.trim().length < 12 || new TextEncoder().encode(draft.password).length > 72) {
      setError('새 비밀번호를 12자 이상, 최대 72바이트로 입력해 주세요.');
      return;
    }
    if (draft.password !== draft.confirm) {
      setError('새 비밀번호와 확인 값이 일치하지 않아요.');
      return;
    }
    if (draft.password === draft.current) {
      setError('현재 비밀번호와 다른 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const { error: problem } = await supabase.auth.updateUser({
        current_password: draft.current,
        password: draft.password,
      });
      if (problem) throw problem;
      setDraft(blank);
      if (pendingSetup) {
        reloadProfile();
        navigate('/schedule', { replace: true, state: { notice: '비밀번호를 변경했어요.' } });
      } else {
        setNotice('비밀번호를 변경했어요.');
      }
    } catch (problem) {
      const messages = {
        current_password_invalid: '현재 비밀번호를 확인해 주세요.',
        invalid_current_password: '현재 비밀번호를 확인해 주세요.',
        invalid_credentials: '현재 비밀번호를 확인해 주세요.',
        reauthentication_needed: '다시 로그인한 뒤 비밀번호를 변경해 주세요.',
        weak_password: '추측하기 어려운 새 비밀번호를 입력해 주세요.',
        same_password: '현재 비밀번호와 다른 비밀번호를 입력해 주세요.',
      };
      setError(messages[problem.code] ?? '비밀번호를 변경하지 못했어요. 입력값을 확인하고 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  function field(name) {
    return {
      name, type: 'password', required: true, value: draft[name],
      onChange: (event) => setDraft((old) => ({ ...old, [name]: event.target.value })),
    };
  }

  return <section className="narrow">
    <PageHeader compact title="비밀번호 변경"
      description={pendingSetup ? '첫 로그인입니다. 개인 비밀번호를 설정하면 수업 일정을 열 수 있어요.' : undefined} />
    <form className="panel" onSubmit={submit} aria-busy={busy}>
      <Flash message={error} error />
      <Flash message={notice} />
      <fieldset disabled={busy}>
        <Field {...field('current')} label={pendingSetup ? '초기 비밀번호' : '현재 비밀번호'} autoComplete="current-password" />
        <Field {...field('password')} label="새 비밀번호" autoComplete="new-password" hint="12자 이상 입력해 주세요." />
        <Field {...field('confirm')} label="새 비밀번호 확인" autoComplete="new-password" />
        <div className="actions"><Button type="submit">{busy ? '변경 중…' : '비밀번호 저장'}</Button></div>
      </fieldset>
    </form>
  </section>;
}
