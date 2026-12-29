import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAccount';
import Button from '../components/Button';
import Field from '../components/Field';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

export function Home() {
  const { session } = useAuth();
  return <>
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow">윤슬교육개발원 · 강사 출강 관리</p>
        <h1>오늘의 출강이<br />월말 정산으로.</h1>
        <p>강사는 본인에게 배정된 수업에서 출강을 등록하고, 대표는 그 기록을 기관별 청구와 강사별 정산에 활용해요.</p>
        <div className="actions">
          <Button variant="light" to={session ? '/schedule' : '/login'}>출강 일정 열기</Button>
          <Button variant="hero-outline" to="/guide">사용 안내</Button>
        </div>
      </div>
      <div className="sample">
        <p className="eyebrow">화면 예시</p>
        <div className="sample-heading"><span>월요일 오전 10:30</span><span className="badge badge--available">등록 가능</span></div>
        <h2>가 주간보호센터</h2>
        <p>신체레크리에이션 · A 강사</p>
        <div className="sample-note">오전 10:20 ~ 11:00 등록 가능</div>
      </div>
    </section>
    <section className="overview" aria-label="업무 흐름">
      <article><h2>대표가 배정</h2><p>강사, 기관, 수업일과 등록 가능 시간을 지정해요.</p></article>
      <article><h2>강사가 등록</h2><p>본인 일정에서 시간이 열리면 버튼을 눌러 출강을 기록해요.</p></article>
      <article><h2>월별로 정산</h2><p>등록된 수업을 기관별·강사별로 모아 금액을 확인해요.</p></article>
    </section>
  </>;
}

export function Login() {
  const { session, configured } = useAuth();
  const { state } = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const returnTo = state?.returnTo;
  const target = typeof returnTo === 'string' && /^\/(schedule|sessions|settlement|centers|instructors)(?:\/|$)/.test(returnTo)
    ? returnTo : '/schedule';

  if (session) return <Navigate to={target} replace />;
  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setErrorMessage('');
    try {
      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
    } catch {
      setErrorMessage('로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.');
    } finally {
      setPending(false);
    }
  }

  return <section className="narrow">
    <PageHeader title="로그인" description="대표 또는 강사 계정으로 출강 일정을 확인하세요." />
    {!configured ? <StatusPanel title="Supabase 연결이 필요해요" action={<Button to="/guide">연결 안내 보기</Button>} />
      : session === undefined ? <StatusPanel kind="loading" title="로그인 상태 확인 중" />
        : <form className="panel" onSubmit={submit} aria-busy={pending}>
          <Flash message={errorMessage} error />
          <fieldset disabled={pending}>
            <Field name="email" label="이메일" type="email" autoComplete="username" required
              value={email} onChange={(event) => setEmail(event.target.value)} />
            <Field name="password" label="비밀번호" type="password" autoComplete="current-password" required
              value={password} onChange={(event) => setPassword(event.target.value)} />
            <Button type="submit">{pending ? '로그인 중…' : '로그인'}</Button>
          </fieldset>
        </form>}
  </section>;
}

export function Guide() {
  return <>
    <PageHeader title="사용 안내" description="출강 등록 시간과 정산 기준을 확인하세요." />
    <div className="guide-grid">
      <section className="panel"><h2>강사</h2>
        <ol>
          <li>대표가 등록한 계정으로 로그인해 내 일정을 엽니다.</li>
          <li>내 일정은 오늘부터 열립니다. 요일이나 날짜를 누르고 기관·상태 필터로 필요한 수업을 찾아요.</li>
          <li>수업일에 대표가 정한 시간 동안 출강 등록 버튼을 누릅니다.</li>
          <li>내 정산에서 월별 등록 내역, 확정 내역과 금액을 확인합니다.</li>
        </ol>
      </section>
      <section className="panel"><h2>대표</h2>
        <ol>
          <li><strong>기관 관리 → 기관 등록</strong>과 <strong>강사 관리 → 강사 등록</strong>에서 배정할 기관과 강사를 추가합니다.</li>
          <li>전체 일정에서 수업을 배정하고 시각, 출강 등록 시간과 단가를 지정합니다.</li>
          <li>일정에서 누락·취소 건을 처리하고, 등록된 수업을 확인해 확정합니다.</li>
          <li>기관 정산과 강사 정산에서 월별 예정액과 확정액을 확인합니다.</li>
        </ol>

      </section>
    </div>
  </>;
}

export function NotFound() {
  return <StatusPanel title="페이지를 찾을 수 없어요" action={<Button to="/">홈으로</Button>}>
    주소를 확인하거나 홈에서 다시 이동하세요.
  </StatusPanel>;
}
