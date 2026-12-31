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

function GuideEntry({ label, children }) {
  return <div className="guide-entry"><dt>{label}</dt><dd>{children}</dd></div>;
}

export function Guide() {
  return <div className="guide-view">
    <PageHeader compact title="사용 안내" />
    <div className="guide-grid">
      <section className="panel guide-common" aria-labelledby="guide-schedule">
        <h2 id="guide-schedule">일정 보기</h2>
        <p>
          <strong>일별</strong>은 선택한 날짜, <strong>월간</strong>은 수업이 있는 날짜를 모아 보여줘요.
          {' '}<strong>월간 캘린더</strong>는 빈 날짜까지 한눈에 볼 수 있어요. <strong>다음 달</strong>로 넘기거나 필터로 수업을 좁힐 수 있어요.
          공휴일과 대체공휴일은 빨간색, 절기는 별도 색으로 표시돼요.
        </p>
      </section>
      <section className="panel guide-role" aria-labelledby="guide-instructor">
        <h2 id="guide-instructor">강사</h2>
        <dl className="guide-entries">
          <GuideEntry label="첫 로그인">안내받은 이메일과 초기 비밀번호로 로그인한 뒤 개인 비밀번호를 설정하세요.</GuideEntry>
          <GuideEntry label="수업 시작"><strong>내 일정</strong>에서 해당 날짜를 열고 시작 가능 시간에 <strong>수업 시작</strong>을 누르세요.</GuideEntry>
          <GuideEntry label="휴무일 변경">
            월 4회 정기 수업에서 협의한 날짜의 수업 상세를 열고 <strong>이 날짜를 휴무일로 변경</strong>을 누르면 기존 휴무일과 바뀌어요.
          </GuideEntry>
          <GuideEntry label="수업 후기">
            시작을 기록한 뒤 <strong>수업 후기</strong>에서 언제든 메모를 작성할 수 있어요. 사진은 한 장까지 첨부할 수 있어요.
          </GuideEntry>
          <GuideEntry label="강사료 확인"><strong>내 정산</strong>에서 월별 수업 내역과 확정 강사료를 확인하세요.</GuideEntry>
        </dl>
      </section>
      <section className="panel guide-role" aria-labelledby="guide-admin">
        <h2 id="guide-admin">대표</h2>
        <dl className="guide-entries">
          <GuideEntry label="기관·강사 관리">
            <strong>기관 관리</strong>에서 이름·정산금·지급일·5주차 기준을 수정하세요.
            {' '}<strong>강사 관리</strong>에서 계정을 등록하거나 이름을 바꿔요.
          </GuideEntry>
          <GuideEntry label="수업 배정">
            <strong>수업 배정</strong>에서 계약 기간만큼 반복하거나 1회 수업을 등록하세요.
            기관 기본값은 조정할 수 있어요. 월 4회 기준이면 5회가 있는 달에 휴무일을 고르세요.
          </GuideEntry>
          <GuideEntry label="수정·삭제">
            일정 상세의 <strong>수업 수정</strong>과 <strong>배정 삭제</strong>에서 이번 회차 또는 이후 일정을 선택하세요.
            삭제 전 대상 기간과 건수가 표시돼요.
          </GuideEntry>
          <GuideEntry label="수업 기록">
            일정 상세에서 강사의 후기를 확인하세요. 시작 기록이 빠졌다면 <strong>미등록 수업 보정</strong>에 사유를 남겨요.
          </GuideEntry>
          <GuideEntry label="월별 정산">
            <strong>기관 정산</strong>에서 청구액·지급 예정일, <strong>강사 정산</strong>에서 강사료를 확인하세요.
            대기 건 확정과 CSV 내려받기가 가능해요.
          </GuideEntry>
        </dl>
      </section>
      <details className="panel guide-install">
        <summary>휴대폰 홈 화면에 추가</summary>
        <p><strong>아이폰</strong>은 Safari에서 <Link to="/schedule">수업 일정</Link>을 열고
          <strong> 공유 → 홈 화면에 추가 → 추가</strong>를 누르세요. <strong>웹 앱으로 열기</strong>가 있으면 켜세요.</p>
        <p><strong>안드로이드</strong>는 Chrome에서 <Link to="/schedule">수업 일정</Link>을 열고
          <strong> ⋮ → 홈 화면에 추가 → 설치</strong>를 누르세요. 메뉴에 따라 <strong>설치 및 바로가기 만들기</strong>로 표시돼요.</p>
      </details>
    </div>
  </div>;
}

export function NotFound() {
  return <StatusPanel title="페이지를 찾을 수 없어요" action={<Button to="/">홈으로</Button>}>
    주소를 확인하거나 홈에서 다시 이동하세요.
  </StatusPanel>;
}
