import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAccount';
import Button from '../components/Button';
import Field from '../components/Field';
import Flash from '../components/Flash';
import PageHeader from '../components/PageHeader';
import StatusPanel from '../components/StatusPanel';

export function Home() {
  return <div className="home">
    <section className="home-intro">
      <h1>오늘의 수업이 월말의 정산으로</h1>
      <p>일정을 확인하고 수업 시작을 기록하세요.</p>
    </section>
    <nav className="home-links" aria-label="주요 업무">
      <Link className="home-link" to="/schedule">
        <span><strong>수업일정</strong><small>수업일정확인 및 등록</small></span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link className="home-link" to="/settlement/instructors">
        <span><strong>월별정산</strong><small>출강 내역, 강사료 확인</small></span>
        <span aria-hidden="true">›</span>
      </Link>
    </nav>
    <section className="home-example" aria-labelledby="home-example-title">
      <h2 id="home-example-title">수업 일정 예시</h2>
      <article className="home-example-card">
        <div className="home-example-meta">
          <span>토요일 오후 2:30</span><span className="badge badge--available">수업시작</span>
        </div>
        <h3>가 주간보호센터</h3>
        <p>신체레크리에이션</p>
      </article>
    </section>
  </div>;
}

export function Login() {
  const { session, configured } = useAuth();
  const { state } = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const returnTo = state?.returnTo;
  const target = typeof returnTo === 'string' && /^\/(schedule|sessions|settlement|centers|instructors|account)(?:[/?]|$)/.test(returnTo)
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
    <PageHeader title="로그인" description="대표 또는 강사 계정으로 수업 일정을 확인하세요." />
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
    <PageHeader compact title="사용 안내" />
    <div className="guide-grid">
      <section className="panel"><h2>강사</h2>
        <ol>
          <li><strong>첫 로그인</strong> · 안내받은 이메일과 초기 비밀번호로 로그인한 뒤 개인 비밀번호를 설정합니다.</li>
          <li><strong>수업 시작</strong> · <strong>내 일정</strong>에서 날짜를 선택합니다. 시작 가능 시간에 <strong>수업 시작</strong>을 누릅니다.</li>
          <li><strong>휴무일 변경</strong> · 월 4회 정기 수업에서 쉴 날짜의 일정 상세를 열어 기존 휴무일과 바꿉니다.</li>
          <li><strong>수업 후기</strong> · 수업 시작을 기록한 뒤, 지난 수업일을 열어 언제든 후기를 작성할 수 있습니다. 사진은 선택입니다.</li>
          <li><strong>정산 확인</strong> · <strong>내 정산</strong>에서 월별 수업 내역과 강사료를 확인합니다.</li>
        </ol>
      </section>
      <section className="panel"><h2>대표</h2>
        <ol>
          <li><strong>기관·강사 관리</strong> · 기관 이름은 설정 수정에서, 강사 이름은 이름 수정에서 고칠 수 있습니다. 기관명이나 강사 이름을 누르면 배정 일정을 볼 수 있습니다.</li>
          <li><strong>수업 배정</strong> · 정기 수업은 계약 기간과 기관 기본 조건을 확인해 등록합니다. 일정 상세의 <strong>수업 수정</strong>에서 이번 회차만 바꾸거나 이후 정기 일정을 함께 바꿀 수 있습니다.</li>
          <li><strong>수업·정산 확인</strong> · 수업 기록을 검토하고 월별 기관 청구액과 강사료를 확인합니다.</li>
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
