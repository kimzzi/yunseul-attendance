# 윤슬교육시스템

윤슬교육개발원의 미션 1-2 프로젝트입니다. 대표가 기관·강사·수업 시각을 배정하면 강사는 본인 일정에서 수업 시작을 기록합니다. 월별 기관 청구액과 강사료는 수업 기록을 기준으로 자동 합산합니다.

## 사용 기술과 구조

React 19, React Router, Vite, Supabase Auth·PostgreSQL, CSS, GitHub Actions·Pages를 사용합니다.

| 위치 | 역할 |
| --- | --- |
| `src/pages` | 라우트별 화면과 조회·저장 결과 처리 |
| `src/components` | Button, Field, Flash, PageHeader, StatusPanel, ResourcePanel, MonthControl, SessionBadge, CheckInButton, SessionRow, SessionForm 등 props 기반 공통 UI |
| `src/hooks` | 로그인 상태 Context, 서버 시각, 요청 수명주기와 재시도 |
| `src/lib` | Supabase 연결, 조회·갱신 함수, 날짜·단가·입력값 검증 |
| `supabase/attendance.sql` | 테이블, 행 수준 권한(RLS), 서버 시각을 검증하는 수업 등록과 정산 함수 |

### 주요 경로

GitHub Pages에서 공유한 상세 주소를 직접 열거나 새로고침해도 SPA에서 라우팅하도록 해시 라우터를 사용합니다.

| 해시 뒤 경로 | 화면 | 접근 |
| --- | --- | --- |
| `/` | 홈 | 모두 |
| `/login` | 로그인 | 모두 |
| `/account/password` | 비밀번호 설정 및 변경 | 로그인 사용자 |
| `/guide` | 사용 안내 | 모두 |
| `/schedule` | 수업 일정 | 대표는 전체, 강사는 본인 |
| `/sessions/:id` | 수업 상세·시작 기록 | 대표 또는 배정된 강사 |
| `/centers` | 기관 관리와 등록 | 대표 |
| `/instructors` | 강사 관리와 로그인 계정 등록 | 대표 |
| `/sessions/new` | 수업 배정 | 대표 |
| `/sessions/:id/edit` | 미등록 배정 수정 | 대표 |
| `/settlement/centers` | 월별 기관 정산 | 대표 |
| `/settlement/instructors` | 월별 강사 정산 | 대표는 전체, 강사는 본인 |
| 기타 주소 | 페이지를 찾을 수 없어요 | 모두 |

## 로컬 실행

Node.js 22.12 이상이 필요합니다.

```bash
npm ci
cp .env.example .env
```

Supabase 프로젝트의 **Connect** 또는 **Settings → API Keys**에서 프로젝트 URL과 **Publishable key**를 확인해 `.env`에 채웁니다. 사용 키는 `sb_publishable_`로 시작합니다. `.env`는 Git에서 제외됩니다. 비밀 키와 서비스 역할 키는 서버 전용입니다.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

```bash
npm run dev
```

터미널에 표시되는 로컬 주소를 엽니다. 배포용 설정을 확인하려면 `npm run build -- --mode deployment`를 실행합니다.

### Supabase 및 계정 설정

1. 새로운 Supabase 프로젝트에는 SQL Editor에서 [기본 스키마](supabase/attendance.sql), [기관·강사 관리](supabase/migrations/20261229130132_attendance_directories.sql), [초기 비밀번호 설정](supabase/migrations/20261229141701_attendance_initial_password.sql), [정기 수업](supabase/migrations/20261229153057_attendance_weekly_contract.sql), [기관 정산 조건](supabase/migrations/20261230000512_attendance_center_terms.sql), [월별 휴무일](supabase/migrations/20261230002333_attendance_weekly_rest_dates.sql), [강사 휴무 변경과 수업 후기](supabase/migrations/20261231125028_attendance_instructor_tools.sql), [기관·강사 이름 수정](supabase/migrations/20261231132838_attendance_directory_name_edits.sql), [이후 일정 수정](supabase/migrations/20261231141721_attendance_future_sessions.sql), [이후 배정 삭제](supabase/migrations/20261231143408_attendance_future_delete.sql), [기존 배정의 일괄 삭제](supabase/migrations/20261231145219_attendance_delete_legacy_series.sql)을 순서대로 한 번씩 적용합니다. 강사 등록을 사용하려면 [Edge Function](supabase/functions/attendance-register-instructor/index.ts)도 배포합니다. `supabase/config.toml` 설정으로 플랫폼 JWT 검사를 끄고 함수 안에서 사용자 세션과 대표 권한을 검증합니다. 이미 마이그레이션을 적용한 윤슬교육 Supabase 프로젝트에서는 계정 설정부터 진행합니다.
2. **Authentication → Users → Add user → Create new user**에서 첫 대표 로그인 계정을 만듭니다. 계정 이메일에 접근할 수 있는지 확인하고 비밀번호를 설정합니다.
3. SQL Editor에서 대표 이메일과 이름을 실제 계정에 맞춰 바꾼 뒤 실행합니다. 강사 계정은 대표 화면의 강사 관리에서 만듭니다.

```sql
insert into public.work_profiles (id, display_name, role)
select id, '대표 이름', 'admin'
from auth.users where lower(email) = lower('owner@example.invalid');

```

Supabase Auth 계정만으로는 업무 데이터에 접근할 수 없습니다. 대표가 연결한 역할과 수업 배정 정보를 바탕으로 데이터베이스에서도 접근 범위를 제한합니다. 과제 평가에서는 가상 기관명과 업무 전용 테스트 계정을 사용하고 로그인 정보는 평가자에게 비공개로 전달합니다.

## 업무 흐름

1. 대표 로그인 후 **기관 관리 → 기관 등록**에서 기관명과 기본 장소를 저장합니다. **강사 관리 → 강사 등록**에서 강사 이름과 이메일을 입력합니다. 계정과 초기 비밀번호가 자동으로 생성됩니다. 초기 비밀번호는 등록 직후 표시되며 강사가 첫 로그인에서 직접 변경합니다. 기관명이나 강사 이름을 검색하고 누르면 해당 배정 내역을 확인할 수 있습니다. 기관의 **설정 수정**과 강사의 **이름 수정**에서 이름을 바로잡으면 기존 일정과 정산에도 표시됩니다. **전체 일정 → 수업 배정**에서 등록한 기관과 강사를 선택합니다. 정기 수업은 배정 시작일부터 계약 종료일까지 같은 요일과 시간의 수업을 한 번에 등록합니다. 기본 기간은 1년이며 종료일을 조정할 수 있습니다. 정기 수업이 겹치면 기존 회차를 유지하며, 다른 수업이 같은 강사의 같은 시각에 배정되어 있으면 충돌 날짜를 알려줍니다. 보강이나 대타는 수업 상세의 **수업 수정 → 이번 회차만**으로 처리하고, 별도 보강 수업은 **1회 수업**으로 등록합니다. 등록 가능 시간의 기본값은 수업 시작 10분 전부터 30분 후까지이며 배정별로 설정합니다.
2. 강사는 **내 일정**에서 오늘 일정부터 확인합니다. 날짜나 기관·상태 필터로 다른 수업을 찾을 수 있습니다. 월간 보기에서 수업이 있는 날짜 탭을 누르면 해당 날짜의 카드가 표시됩니다. 등록 가능 시간에는 수업 카드에서 **수업 시작**을 누릅니다. Supabase의 시각으로 한국 기준 날짜와 등록 가능 시간을 확인합니다. 등록 확인에는 누른 날짜와 시간이 표시됩니다. 같은 수업을 다시 등록하면 최초 기록 시각을 반환합니다.
3. 대표는 **기관 정산**에서 청구 예정액·확정액, **강사 정산**에서 강사료 예정액·확정액을 봅니다. 강사는 본인 정산을 볼 수 있습니다. 금액은 수업일이 속한 월에 집계되고, 기관 청구액과 강사료는 배정 시 각각 입력합니다. 기관명은 동일한 표기를 사용해야 같은 기관으로 묶입니다.
4. 수업 등록 건은 즉시 확정 대기로 집계됩니다. 대표가 상세 또는 월별 정산에서 확정하면 두 정산표에 함께 반영됩니다. 누락된 수업 기록은 수업 시작 후 대표가 사유를 입력해 보정할 수 있습니다. 확정 전에는 사유를 남겨 취소할 수 있습니다.
5. 정산 화면의 조회 결과는 CSV로 내려받을 수 있습니다. 표시액은 수업별 합계이며 실제 송금과 입금 확인은 별도 업무입니다.

## 미션에서 설명할 React 흐름

| 이벤트 | 상태 변화 | 렌더링 |
| --- | --- | --- |
| 일정 날짜 변경 | URL의 날짜 상태 변경 | 선택한 날짜의 카드와 일정 건수 표시 |
| 정산 조회 월 변경 | 페이지의 월 상태와 조회 함수 변경 | 로딩 후 해당 월 목록·빈 상태·실패 안내 표시 |
| 기관·강사·상태 필터 변경 | 목록의 필터 상태 변경 | 조건에 맞는 목록과 건수 표시 |
| 배정 입력 변경 | 폼 초안과 필드 오류 상태 갱신 | 입력 필드, 오류, 강사 화면 미리보기 갱신 |
| 유효한 폼 제출 | 저장 진행 상태 설정 후 Supabase 요청 | 버튼 비활성화 후 성공 시 상세로 이동, 실패 시 오류 표시 |
| 수업 시작 클릭 | 서버가 등록 시각 저장, 응답 후 React 상태 갱신 | 등록 시각 표시, 정산 화면에서 금액 집계 |

props는 부모가 자식 컴포넌트에 전달하는 값과 콜백입니다. 예를 들어 `SessionRow`는 일정 하나와 완료 콜백을 받아 표시합니다. state는 컴포넌트가 관리하는 값입니다. 선택 월은 조회 화면, 입력값은 폼, 로그인 세션은 여러 라우트가 쓰는 Context에 둡니다.

`useResource`의 `useEffect`는 화면이 마운트되거나 요청 함수 또는 재시도 값이 바뀔 때 실행합니다. 요청 함수는 조회 월·상세 ID 등 실제 조회 조건에 맞춰 `useCallback`으로 유지합니다. 라우트가 바뀌거나 조건이 바뀌면 이전 요청을 정리해 늦게 도착한 응답이 새 화면을 덮지 않게 합니다. `ResourcePanel`과 `StatusPanel`이 로딩·오류·빈 화면의 패턴을 공유합니다. `useMemo`는 필터와 정산 합계의 입력이 바뀔 때만 다시 계산하도록 사용합니다.

## GitHub Pages 배포

1. 저장소 **Settings → Secrets and variables → Actions → Variables**에서 `YUNSEUL_SUPABASE_URL`을 만들고 프로젝트 URL을 입력합니다. **Secrets** 탭에서 `YUNSEUL_SUPABASE_PUBLISHABLE_KEY`를 만들고 공개용 키를 등록합니다.
2. **Settings → Pages → Build and deployment**의 **Source**에서 **GitHub Actions**를 선택합니다.
3. **Actions → Deploy Yunseul Attendance → Run workflow**에서 `main`을 실행합니다. 이후 `main`에 올리는 커밋마다 같은 구성이 실행됩니다.
4. 배포가 성공하면 **Settings → Pages**에서 공개 URL을 엽니다. 대표·강사 계정으로 목록, 상세, 배정 추가·수정·삭제, 수업 시작 기록과 월별 정산을 확인합니다.

예상 사이트 주소는 [윤슬교육시스템](https://kimzzi.github.io/yunseul-attendance/)입니다. GitHub의 **Actions**에서 성공한 배포를 확인한 후 제출합니다.

### 기관별 정산 조건

**기관 관리**에서 신규 기관을 등록하거나 기존 기관의 **설정 수정**을 누릅니다. 회당 기관 정산금, 당월·익월 지급일, 수업이 5회인 달의 운영 기준, 요구사항·특이사항을 설정할 수 있습니다. 배정에서 기관을 선택하면 저장한 조건이 기본으로 채워지며 강사 배정별로 조정할 수 있습니다. 매주 정기 수업에서 5회가 있는 달도 4회를 선택하면 그달의 다섯 날짜 중 협의한 휴무일을 하나 선택합니다. 배정 시작일의 요일을 기준으로 계산하며 마지막 날짜가 기본으로 선택됩니다. 담당 강사는 일정 상세에서 **이 날짜를 휴무일로 변경**을 눌러 같은 달의 기존 휴무일과 예정 수업을 바꿀 수 있습니다. 이미 배정한 미등록 수업의 휴무일을 조정하려면 해당 수업 상세에서 **수업 수정 → 이번 회차만**을 선택해 수업일을 바꿉니다. 별도 보강은 1회 수업으로 배정할 수 있습니다. 기관 조건을 변경하면 다음 신규 배정에 반영되며, 저장된 정산 조건과 기존 일정은 그대로 유지합니다. **기관 정산**과 기관 정산 CSV에서는 수업 월에 맞는 지급 예정일을 확인할 수 있습니다.

수업 시작을 기록하면 강사는 **내 일정**에서 해당 수업일을 열고 **수업 후기**에 메모와 선택 사진 한 장을 저장할 수 있습니다. 시작 등록 시간이 지나거나 정산이 확정된 뒤에도 후기를 작성하고 수정할 수 있습니다. 사진은 브라우저에서 크기를 줄여 후기와 함께 저장하며, 후기 열람은 담당 강사와 대표에게 허용됩니다.

정기 일정의 요일·시간이나 담당 강사를 바꿀 때는 수업 상세에서 **수업 수정 → 이번 회차부터 이후 일정**을 선택합니다. 선택한 회차부터 계약 종료일까지 바꾸며, 앞선 회차와 시작 기록이 있는 수업, 따로 조정한 보강·대타 일정은 유지됩니다. 종료일 이후로 밀리는 회차는 취소되고, 월 4회인 달은 변경 화면에서 휴무일을 선택합니다.

수업 상세의 **배정 삭제**에서 **이번 회차만** 또는 **이번 회차부터 이후 일정 모두 삭제**를 선택합니다. 전체 범위를 선택하면 계약 종료일까지 같은 정기 배정의 미등록 회차만 삭제되며, 확인 화면에서 기간과 건수를 안내합니다.

정기 계약 정보가 없는 기존 배정의 경우 같은 기관·강사·과목, 요일, 시작 시간이 일치하는 연속 회차를 조회합니다. 중간에 두 주 넘게 비거나 별도의 정기 계약이 시작되면 조회 범위를 끝냅니다.

### 월간 캘린더

**전체 일정 → 월간 캘린더**에서 휴일과 수업이 없는 날짜까지 한 달 전체를 표시합니다. 날짜 아래의 건수를 확인하고 날짜를 누르면 해당 날짜의 수업 목록이 열립니다. 공휴일과 대체공휴일은 빨간색으로 표시하며 절기와 민속 명절은 별도 색으로 표시합니다. 휴일 표기는 수업 배정에 영향을 주지 않습니다.

달력 날짜는 [한국천문연구원 2026년 달력자료](https://astro.kasi.re.kr/life/post/calendarData?search_year=2026), [우주항공청 2027년 월력요항](https://www.kasa.go.kr/bbs/BBSMSTR_000000000018/view.do?nttId=B000000003234Li6nD2), [한국천문연구원 2027년 달력자료](https://astro.kasi.re.kr/life/post/calendarData?search_year=2027), [한국천문연구원 2028년 잠정 달력자료](https://astro.kasi.re.kr/life/post/calendarData?search_year=2028)를 기준으로 합니다. 2026년 노동절과 제헌절은 [인사혁신처 공휴일 지정 발표](https://m.korea.kr/briefing/pressReleaseView.do?newsId=156758983)를 반영했습니다.
