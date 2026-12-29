import { useCallback, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth, useWorkspace, WorkspaceProvider } from '../hooks/useAccount';
import { useResource } from '../hooks/useResource';
import { useServerClock } from '../hooks/useServerClock';
import { supabase } from '../lib/supabase';
import { getProfile } from '../lib/work';
import Button from './Button';
import Flash from './Flash';
import StatusPanel from './StatusPanel';
import logo from '../assets/yunseul-logo.webp';

export function ResourcePanel({ result, item, children }) {
  if (result.status === 'loading') return <StatusPanel kind="loading" title={item + ' 불러오는 중'} />;
  if (result.status === 'error') {
    return <StatusPanel kind="error" title={item + ' 정보를 불러오지 못했어요'}
      action={<Button onClick={result.reload}>다시 시도</Button>}>연결을 확인하고 다시 시도해 주세요.</StatusPanel>;
  }
  return children(result.data);
}

function MemberWorkspace({ profile, reloadProfile }) {
  const { clock, retryClock } = useServerClock();
  const { pathname } = useLocation();
  if (profile.must_change_password && pathname !== '/account/password') {
    return <Navigate to="/account/password" replace />;
  }
  return <WorkspaceProvider profile={profile} clock={clock} retryClock={retryClock} reloadProfile={reloadProfile}>
    <SignedInShell profile={profile}><Outlet /></SignedInShell>
  </WorkspaceProvider>;
}

function ProfileGate({ userId }) {
  const request = useCallback((signal) => getProfile(userId, signal), [userId]);
  const result = useResource(request);
  return <ResourcePanel result={result} item="계정">
    {(profile) => profile ? <MemberWorkspace key={profile.id} profile={profile} reloadProfile={result.reload} /> : (
      <SignedInShell><StatusPanel title="대표에게 계정 연결을 요청해 주세요">
        로그인 계정의 대표·강사 권한이 아직 등록되지 않았어요.
      </StatusPanel></SignedInShell>
    )}
  </ResourcePanel>;
}

export function AuthGate() {
  const { session, configured } = useAuth();
  const { pathname, search } = useLocation();
  if (!configured) return <StatusPanel title="Supabase 연결이 필요해요"
    action={<Button to="/guide">연결 안내 보기</Button>}>프로젝트 URL과 공개용 키를 설정해 주세요.</StatusPanel>;
  if (session === undefined) return <StatusPanel kind="loading" title="로그인 상태 확인 중" />;
  if (session === null) return <Navigate to="/login" state={{ returnTo: pathname + search }} replace />;
  return <ProfileGate key={session.user.id} userId={session.user.id} />;
}

export function AdminGate() {
  const { admin } = useWorkspace();
  return admin ? <Outlet /> : <StatusPanel title="대표 전용 화면이에요"
    action={<Button to="/schedule">내 일정으로 이동</Button>} />;
}

export function Layout() {
  const { session } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onGuide = pathname === '/guide';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await supabase.auth.signOut({ scope: 'local' });
      if (response.error) throw response.error;
      navigate('/', { replace: true });
    } catch {
      setError('로그아웃을 완료하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="topbar">
      <div className="shell topbar-inner">
        <Link className="brand" to="/">
          <span className="brand-mark"><img src={logo} alt="" /></span>
          <span>윤슬교육시스템</span>
        </Link>
        <div className="public-nav">
          <nav className="page-shortcut" aria-label="페이지 이동">
            <Button to={onGuide ? '/schedule' : '/guide'} variant="secondary">
              {onGuide ? '출강 일정' : '사용 안내'}
            </Button>
          </nav>
          {!onGuide && session && <Button onClick={signOut} disabled={busy} variant="quiet">
            {busy ? '정리 중…' : '로그아웃'}
          </Button>}
        </div>
      </div>
    </header>
    <main className="shell main">
      <Flash message={error} error />
      <div className="transition" key={pathname}><Outlet /></div>
    </main>
    <footer className="shell footer"><span>윤슬교육개발원</span><span>미션 1-2 · 출강 확인과 월별 정산</span></footer>
  </>;
}

function SignedInShell({ profile, children }) {
  if (!profile) return children;
  const admin = profile.role === 'admin';
  const role = admin ? '대표' : '강사';
  const ready = !profile.must_change_password;
  const className = admin ? 'workspace-bar--admin' : 'workspace-bar--instructor';
  return <>
    <div className={'workspace-bar ' + className}>
      {ready && <nav aria-label="업무 메뉴">
        <NavLink to="/schedule" end>{admin ? '전체 일정' : '내 일정'}</NavLink>
        {admin && <>
          <NavLink to="/centers">기관 관리</NavLink>
          <NavLink to="/instructors">강사 관리</NavLink>
          <NavLink to="/settlement/centers">기관 정산</NavLink>
        </>}
        <NavLink to="/settlement/instructors">{admin ? '강사 정산' : '내 정산'}</NavLink>
      </nav>}
      <div className="account">
        <span className="account-name" title={profile.display_name + ' ' + role}>{profile.display_name} {role}</span>
        {!admin && ready && <Button to="/account/password" variant="quiet">비밀번호 변경</Button>}
      </div>
    </div>
    {children}
  </>;
}
