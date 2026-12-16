# SNS 로그인 설정 · 코드 흐름 (카카오 · 네이버 · 구글)

2027-01-01 회원제의 로그인을 붙일 때 읽는 문서입니다. 이슈 #182(결정 0061)에서 **코드 배관**을, 이슈 #189(결정 0064)에서 **화면(로그인 시트 · 버튼 · 알림 · 헤더 · 내 계정 시트)** 를 깔았고, **실제 공급자 연결 · 확인은 사용자가 아래 순서로 합니다**(8장 확인 목록). 공개 가입 서비스에 맞춰 새로 썼으며, 사내 프로젝트에서 먼저 다듬은 방식(참고: 사내 프로젝트)을 바탕으로 했습니다.

- **읽는 사람**: 사용자(설정 순서 2장 · 6장)와 개발 도구(코드 흐름 4장 · 함정 5장).
- 각 공급자 · Supabase 화면 이름과 설정은 바뀔 수 있습니다. 2026-11 기준이며, 막히면 공식 문서를 먼저 확인합니다.
- **비밀값(클라이언트 ID · 비밀값 · 키)은 Supabase 대시보드와 공급자 콘솔에만 넣습니다.** 대화창 · 파일 · 이슈 · PR에 적지 않습니다.

## 1. 정한 것

| 정한 것       | 내용                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 가입 방식     | **공개 가입** — 누구나 SNS로 로그인하면 계정이 생긴다(Supabase "Allow new users to sign up" **켬**). 아이디 · 비밀번호 · 이메일 · 전화 가입은 없다.                                              |
| 로그인 = 가입 | 처음 로그인하면 `auth.users` 줄이 생기고, 가입 트리거가 `members` 줄을 만든다(결정 0059). 트리거가 오류를 삼켜 줄이 빠지면 로그인 직후 `ensure_my_member()`가 만든다(`/auth/callback`이 부름).   |
| 공급자        | `kakao` · `google` · `custom:naver`(네이버는 Supabase 기본 공급자가 아니라 **사용자 지정 OIDC**).                                                                                                |
| 돌아가는 곳   | 로그인 직후 **누르기 전에 보던 화면**(`?st=&crop=` 포함).                                                                                                                                        |
| 공개가 기본   | 로그인이 필요한 주소만 목록(`LOGIN_REQUIRED_PATHS`)으로 막는다.                                                                                                                                  |
| 기능 스위치   | 환경변수 `MEMBERS_ENABLED=true`일 때만 켠다. 끄면 알파와 똑같다(`/auth/*` 404).                                                                                                                  |
| 네이버 스위치 | 환경변수 `NAVER_LOGIN_ENABLED=true`일 때만 네이버를 켠다(결정 0064). 꺼져 있으면 시트의 네이버 버튼은 "준비 중"이고 서버도 `custom:naver` 시작을 400으로 막는다. 대시보드 설정을 마친 뒤에 켠다. |
| 표시 쿠키     | 켬일 때 프록시가 `cm_m`(`a` · `i`, 네이버 켬이면 `n`)을 심는다. 헤더 모양만 고르는 값이고 개인 값이 없다. 끔이면 쿠키가 있을 때만 지운다(결정 0064 1절).                                         |

## 2. 설정 순서 (사용자)

### 2-1. 구글 클라우드

1. Google Cloud Console에서 프로젝트를 만든다.
2. **OAuth 동의 화면**: 사용자 유형 "외부", 범위는 `openid` · `email` · `profile`만(민감 범위를 쓰지 않으면 심사가 가볍다). 개인정보 처리방침 · 서비스 약관 주소는 `/privacy` · `/terms`(L1).
3. **게시 상태**: "테스트"인 동안은 **테스트 사용자로 등록한 구글 계정만** 로그인된다. 운영 전에 "프로덕션"으로 게시한다(앱 이름 · 로고를 보이게 하려면 구글 브랜드 확인이 필요하고 며칠 걸릴 수 있다).
4. **사용자 인증 정보 → OAuth 클라이언트 ID → 웹 애플리케이션**. 승인된 리디렉션 URI에는 **우리 사이트가 아니라 Supabase 주소**를 넣는다: `https://<프로젝트 ref>.supabase.co/auth/v1/callback`(Supabase 대시보드의 Google 설정 화면에 나온다).

### 2-2. 카카오 · 네이버

> 각 회사 화면 이름은 바뀔 수 있습니다(2026-11 기준 작성). 막히면 공식 문서를 먼저 봅니다. 비밀값은 어디에도 적지 않습니다.

**카카오** (Supabase 기본 공급자 `kakao`)

1. 카카오 개발자(developers.kakao.com) → 내 애플리케이션 → 앱 만들기.
2. 제품 설정 → **카카오 로그인**을 켠다. **Redirect URI**에는 우리 사이트가 아니라 **Supabase 주소**를 넣는다: `https://<프로젝트 ref>.supabase.co/auth/v1/callback`(Supabase 대시보드의 Kakao 설정 화면에 나온다).
3. **동의 항목**: 닉네임 · 프로필 사진만 받아도 된다. **이메일은 비즈 앱 등록이 있어야 받을 수 있다** — 이메일 없이 오는 계정이 생겨도 가입이 막히지 않아야 한다(`members`의 이름 · 공급자 채우기는 모르면 비워 둔다, 결정 0059). Supabase Kakao 설정에 **"이메일 없는 사용자 허용"(Allow users without an email)** 이 켜져 있어야 이메일이 없는 계정이 로그인된다 — 켠다.
4. 앱 키 → **REST API 키**가 클라이언트 ID, 보안 → **Client Secret**이 비밀값이다. 둘 다 **Supabase 대시보드에만** 넣는다.
5. 카카오 로그인 **심사**(비즈 앱 · 로고 · 약관 주소)는 서비스를 공개하기 전에 필요하다. 개발 중에는 앱 **팀원**으로 등록한 계정만 로그인된다. **카카오 로그인 버튼은 공식 심볼이 있어야 한다**.
6. **이메일은 "선택 동의"** — Supabase 카카오 공급자는 이메일 범위(`account_email`)를 늘 요청한다(코드 고정). 이메일 동의 항목이 잠겨 있으면 로그인이 `KOE205`로 막히므로, **비즈 앱으로 전환한 뒤 카카오계정(이메일)을 "선택 동의"로 설정**한다(2026-11-29 시연에서 확인). 선택 동의라 사용자가 이메일을 거절해도 로그인되려면 위 3번의 "이메일 없는 사용자 허용"이 켜져 있어야 한다.

**네이버** (Supabase 기본 공급자가 아니라 **사용자 지정(Custom) 공급자 `custom:naver`** — 시험 과제, 12/15까지 안 되면 1월)

1. 네이버 개발자(developers.naver.com) → Application 등록 → 사용 API **네이버 로그인**. **Callback URL**에는 Supabase 주소(`https://<프로젝트 ref>.supabase.co/auth/v1/callback`).
2. 네이버는 표준 OIDC와 응답 모양이 다르다(사용자 정보가 `response` 안에 한 겹 더 들어 있음). **바로 붙으면 "Error getting user email from external provider"로 멈춘다**(2026-12-02 운영 시험, 이슈 #276) — Supabase가 겹 안의 이메일을 못 읽는다. 그래서 **작은 중계 `GET /api/naver-userinfo`**(결정 0092)를 두었다. Supabase 대시보드의 네이버 공급자 **Userinfo URL(사용자 정보 주소)을 `https://cropmon.kr/api/naver-userinfo`로** 넣는다(네이버 원래 주소 `https://openapi.naver.com/v1/nid/me`를 쓰지 않는다). 중계는 받은 네이버 토큰으로 네이버를 불러 `{ sub, email, email_verified, name, preferred_username, picture }` 로 펴서 돌려준다. **이메일은 `@naver.com` 주소만** `email` + `email_verified:true`로 주고, 외부 주소(연락처 이메일)는 뺀다 — `false`로 주면 Supabase가 `provider_email_needs_verification`으로 막고, 외부 주소까지 `true`로 주면 같은 메일의 다른 로그인 계정과 저절로 합쳐질 위험이 있다. 뺀 경우를 위해 Supabase 공급자의 **「이메일 없는 사용자 허용」을 켠다**. 공급자 종류는 **OAuth2**(Issuer 비움), JWKS URI는 네이버가 ID 토큰을 안 주므로 쓰이지 않아 남겨 둬도 된다. 로그인이 막히면 Vercel 기록의 `[auth] naver-userinfo { code: ok_naver | ok_external | ok_none }` 줄로 이메일 종류를 본다(결정 0092). 토큰은 머리글로만 받고 저장 · 기록하지 않는다. 회원제 스위치가 꺼져 있으면 404.
3. 대시보드(Authentication → Sign In / Providers → 사용자 지정 공급자 추가)에서 만든 공급자의 **식별자가 코드의 `custom:naver`와 일치해야** 한다. 화면이 `custom:` 접두를 알아서 붙이면 `naver`만 입력한다 — 만든 뒤 로그인 주소(`/auth/v1/authorize?provider=custom:naver`)가 열리는지로 확인한다.
4. 개발 중(검수 전)에는 네이버 개발자 **멤버 관리**에 넣은 계정만 로그인된다.
5. **다 되면** 서버 변수 `NAVER_LOGIN_ENABLED=true`를 넣고 다시 배포한다 → 로그인 시트의 네이버 버튼이 켜진다(다시 빌드 안 함). 그 전에는 버튼이 "준비 중"이고 서버도 막는다.

### 2-3. Supabase 대시보드

1. Authentication → Sign In / Providers에서 공급자를 켜고 클라이언트 ID · 비밀값을 넣는다.
2. Authentication → **URL Configuration**
   - **Site URL**: 운영 도메인(개발 중에는 `http://localhost:3000`).
   - **Redirect URLs**(허락 목록): 아래를 **모두** 넣는다.
     - `http://localhost:3000/**`
     - Vercel 가지별 미리보기: `https://*-<팀 이름>.vercel.app/**`(실제 미리보기 주소 꼴을 보고 맞춘다)
     - 운영 도메인: `https://<도메인>/**`
   - ⚠ **허락 목록에 없는 주소로 돌아오려 하면 Supabase가 오류 없이 Site URL로 보낸다.** 휴대폰(미리보기)에서 로그인했는데 `localhost`로 가서 끝나는 증상이 이것이다.
3. "Allow new users to sign up"은 **켬**(공개 가입).

### 2-4. 환경변수

- `.env.local` · Vercel에는 `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY`가 있어야 한다(이미 있음). 공급자의 클라이언트 비밀값은 Supabase가 가지고 있으므로 우리 앱에는 넣지 않는다.
- **`NAVER_LOGIN_ENABLED`**: 네이버 로그인 스위치(결정 0064). `true`일 때만 켠다. 서버 변수이고 요청 때 읽으므로 값을 바꾸고 다시 배포하면 된다(다시 빌드 안 함). 네이버 설정(2-2)을 마치기 전에는 비워 둔다.
- **`KAKAO_ADMIN_KEY`**: 카카오 연결 끊기용 서비스 앱 어드민 키(이슈 #195, 결정 0067 — 10장). **비밀값**이라 Vercel **Production · Preview**에 사용자가 직접 넣고 대화창 · 파일 · 이슈에 적지 않는다. 없어도 탈퇴는 되고 끊기만 건너뛴다.
- **`KAKAO_API_BASE`**: 시험 전용. **운영에 넣지 않는다.** 이 컴퓨터(고리) 주소만 받고 그 밖의 값은 무시한다(10장).
- **`NAVER_CLIENT_ID` · `NAVER_CLIENT_SECRET`**: 네이버 연결 끊기(토큰 삭제)용(이슈 #197, 결정 0068 — 11장). Supabase 대시보드의 네이버 공급자에 넣은 값과 같은 값이고 **비밀값**이라 Vercel **Production · Preview**에 사용자가 직접 넣는다(네이버를 켤 때). 없으면 끊기만 건너뛴다.
- **`GOOGLE_API_BASE` · `NAVER_API_BASE`**: 시험 전용. **운영에 넣지 않는다.** 이 컴퓨터(고리) 주소만 받고 그 밖의 값은 무시한다(10 · 11장).
- **`MEMBERS_ENABLED`**: 회원제를 켜는 스위치. `true`일 때만 켠다. 서버 변수이고 요청 때 읽으므로 **값을 바꾸면 빌드를 다시 하지 않아도 된다**(서버 재배포 · 재시작은 필요). 켜기 전에는 비워 두거나 `false`.

## 3. 시험 방식 (코드보다 먼저)

진짜 Supabase 동작에 기대는 설계는 **대시보드에서 작은 시험**으로 먼저 확인한다.

- 커밋하지 않는 임시 화면이나 SQL로 시험하고, 끝나면 지운다.
- **통과 기준은 화면 문구가 아니라 DB 상태**로 정한다: Authentication → Users에 그 사람이 생겼는가, `public.members`에 줄이 생겼는가(없으면 `ensure_my_member()`가 만들었는가).
- 시험할 구글 계정은 2-1의 테스트 사용자에 먼저 넣는다.
- **자동 시험(e2e)의 가짜 서버는 HS256 흉내다.** 실제 프로젝트의 서명 방식(비대칭 열쇠면 공개 열쇠로 직접 확인)과 길이 다르므로, **실제 서명 방식 확인은 L3의 실제 로그인 때** 한다(결정 0061).

## 4. 코드 흐름 (PKCE)

```
[버튼]  <a href="/auth/login?provider=kakao&next=%2Fwater%3Fst%3D105%26crop%3Dapple">   ← <Link> 말고 <a>
  → GET /auth/login            서버가 PKCE 시작: 코드 검증값 쿠키를 심고 공급자 화면으로 302
  → 공급자 화면 → Supabase(/auth/v1/callback)
  → GET /auth/callback?code=…&next=…      (취소 · 실패면 ?error=…&error_code=…)
       · 코드를 세션으로 교환 (세션 쿠키가 생김)
       · public.ensure_my_member() 한 번 (실패해도 로그인은 계속)
       · 검사한 next 로 302          (성공: next 에 login=ok, 실패 · 취소: login=failed | login=cancelled 를 붙여 302)
  → 화면이 login 표시를 읽어 알림("로그인했어요" 등)을 띄우고 주소에서 login 만 지운다 (취소는 말없이)
  → 누르기 전에 보던 화면
로그아웃:  <form method="post" action="/auth/signout?next=/…">  → 세션 쿠키 삭제 → 303
```

지킬 것:

1. **`next`는 우리 사이트 안 경로만.** 로그인을 시작할 때와 콜백에서 **두 번** 검사한다(`validateRedirectPath`). 인코딩으로 숨긴 것 · 제어 문자 · `/auth/*` 자신은 `/`로 바꾼다. 검색어는 그대로 살린다.
2. **로그인 버튼은 `<a>`로 걸고 `<Link>`는 쓰지 않는다.** 로그인 시작은 쿠키를 심는 요청이라 미리 불러오기가 먼저 보내면 안 된다. 로그아웃은 `POST`만(링크 미리 불러오기로 로그아웃되지 않게).
3. **성공 · 취소 · 실패를 가른다**: 성공은 `login=ok`, `access_denied`(공급자 화면에서 취소)는 `login=cancelled`, 그 밖은 `login=failed`. 화면의 알림(`LoginNotice`)이 이 표시를 읽어 한 번 띄우고 지운다. 로그인 시트는 `login=1`(로그인 필요 주소를 비로그인으로 열었을 때, `next`와 함께)을 읽어 열린다. 원문 오류는 화면 · 주소 · 서버 기록에 싣지 않는다.
4. **오류가 주소의 `#` 뒤로 오는 경우가 있다.** 서버는 `#` 뒤를 볼 수 없다. 코드도 오류도 없이 돌아오면 "실패"로 본다.
5. **세션 갱신은 로그인 쿠키가 있는 요청에서만** 한다(`src/proxy.ts`). 쿠키가 없는 방문자는 Supabase를 부르지 않는다. 쿠키 이름은 `sb-<프로젝트>-auth-token`(길면 `.0 .1`)이고 `…-code-verifier`는 로그인 도중에만 있는 것이라 로그인 쿠키로 세지 않는다.
6. **Next.js 16 `cacheComponents`**: 서버에서 쿠키 클라이언트를 만들기 전에 `await connection()`을 부른다(안 그러면 개발 서버에 "Blocking Route" 오류). 요청 정보를 안 쓰는 `GET` 경로 처리기는 **빌드 때 미리 만들어지므로**(정적) 스위치처럼 요청 때 읽어야 하는 값은 `await connection()` 뒤에 읽는다(`membersEnabledNow()`). 빌드 결과에서 `/auth/*`가 `ƒ`(요청 때)인지 확인한다.
7. **공개 자료 읽기는 세션 없는 `getSupabaseClient()`**를 그대로 쓴다. 쿠키 클라이언트로 바꾸면 `use cache`가 사람마다 달라진다.
8. 프록시의 "로그인 창으로 보내기"는 편의이고 **진짜 막이는 DB의 RLS**다. 화면도 자기 쪽에서 한 번 더 확인한다.

## 5. 함정 목록

| 증상                                             | 원인                                                                                                                       | 대응                                                                               |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 휴대폰 · 미리보기에서 로그인 뒤 `localhost`로 감 | Redirect URLs 허락 목록에 그 주소가 없음 → Site URL로 떨어짐                                                               | 2-3의 세 주소를 넣는다                                                             |
| 등록 안 한 구글 계정이 로그인 못 함              | 구글 앱이 "테스트" 상태                                                                                                    | 테스트 사용자에 넣거나 "프로덕션"으로 게시                                         |
| 카카오로 로그인했는데 이메일이 비어 있음         | 카카오 동의 항목에서 이메일을 안 받음                                                                                      | 이메일 없이도 가입이 되어야 한다(`members` 이름 · 공급자는 모르면 비움)            |
| 같은 이메일로 다른 공급자 로그인                 | Supabase는 **확인된(verified) 같은 이메일**의 기존 계정에 OAuth 로그인을 이어 붙이고, 확인되지 않은 이메일에는 잇지 않는다 | 계정 합치기는 이번 범위 밖. 같은 사람이 다른 계정이 될 수 있음을 안내문에 고려(L6) |
| 로그인 기록의 기기 정보가 `node`                 | 코드 교환을 브라우저가 아닌 우리 서버(콜백)가 함                                                                           | 콜백이 그 요청의 User-Agent를 넘긴다(적용됨)                                       |
| 개발 서버 "Blocking Route"                       | 서버 클라이언트를 요청 전에 만듦                                                                                           | 4장 6번                                                                            |
| 스위치를 켰는데 `/auth/*`가 계속 404             | 경로 처리기가 빌드 때 정적으로 만들어짐                                                                                    | 4장 6번, 빌드 결과 `ƒ` 확인                                                        |
| 로그인했는데 곧바로 로그인 창이 뜸               | 로그인 쿠키가 다른 도메인에만 있음(미리보기 ↔ 운영)                                                                        | 도메인마다 따로 로그인한다. 쿠키는 도메인별                                        |
| 로그아웃이 안 됨(403)                            | 다른 사이트에서 `POST`한 요청(`Origin`이 이 사이트가 아님)                                                                 | 같은 사이트의 화면에서 보낸다. `Origin`이 없는 요청은 통과한다                     |

## 6. 운영에서 켜는 순서 (L3 · O3에서)

1. Supabase 대시보드에서 공급자 설정과 Redirect URLs(2-3)를 운영 Supabase에 한다. 직접 설치(Docker)면 `auth` 서비스의 `environment:`에 `GOTRUE_SITE_URL` · `GOTRUE_URI_ALLOW_LIST` · 공급자별 `GOTRUE_EXTERNAL_<공급자>_*`를 넣는다(`.env`에만 넣으면 컨테이너에 들어가지 않는다).
2. 먼저 **미리보기(Preview) 환경에만** `MEMBERS_ENABLED=true`로 켜서 실제 공급자로 로그인 → 돌아옴 → 로그아웃을 해 본다. 미리보기는 자동으로 만들어지지 않는다(결정 0095, `main` 만 자동 배포) — 시험할 때만 그 가지를 `vercel.json` 의 `deploymentEnabled` 에 잠깐 더하거나 Vercel 에서 직접 배포한다.
3. 문제가 없으면 운영(Production)에 `MEMBERS_ENABLED=true`를 넣고 서버를 다시 배포한다. 되돌리려면 값을 비우거나 `false`로 하고 다시 배포한다(알파와 똑같이 돌아간다).

## 7. 이 저장소의 파일

| 무엇                                                                                     | 파일                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 스위치 판단                                                                              | `src/domain/members-switch.ts` · 요청 때 읽기 `src/app/_lib/members.ts`                                                                                                                                                              |
| `next` 검사 · 실패 가르기 · 공급자 허용 · 로그인 필요 목록 · 쿠키 모양 · 돌려보내기 주소 | `src/domain/auth.ts`                                                                                                                                                                                                                 |
| 프록시(폐지 지점 돌려보내기 + 세션 갱신 + 로그인 필요 주소)                              | `src/proxy.ts` · `src/app/_lib/supabase/proxy-client.ts`                                                                                                                                                                             |
| 쿠키 세션 클라이언트                                                                     | `src/infra/supabase/cookie-client.ts`(Next.js를 모름) · `src/app/_lib/supabase/server-client.ts`(경로 처리기용)                                                                                                                      |
| 토큰에서 로그인한 사람(id만) · 서버 기록                                                 | `src/infra/supabase/current-user.ts` · `src/infra/supabase/auth-log.ts`                                                                                                                                                              |
| 로그인 시작 · 콜백 · 로그아웃                                                            | `src/app/auth/login/route.ts` · `src/app/auth/callback/route.ts` · `src/app/auth/signout/route.ts`                                                                                                                                   |
| 로그인 시트 · 내 계정 시트 · 헤더 자리 · 알림                                            | `src/app/_components/shell/Sheets.tsx` · `LoginSlot.tsx` · `LoginNotice.tsx` · `members-state.tsx` · `src/app/_components/ui/Toast.tsx`                                                                                              |
| 표시 쿠키 `cm_m` · 시트 주소 · 알림 문구 (순수 함수)                                     | `src/domain/members-state.ts` · `src/domain/login-sheet.ts` · `src/domain/toast.ts`                                                                                                                                                  |
| 공식 심볼                                                                                | `public/brand/login/` (9장)                                                                                                                                                                                                          |
| 가짜 Supabase로 하는 화면 시험                                                           | `e2e/fake-supabase.mjs`(로그인 흉내) · `e2e/members-off.spec.ts`(끔, 서버 3100) · `e2e/members-auth.spec.ts`(켬, 서버 3101)                                                                                                          |
| 회원 정보 · 탈퇴 · 카카오 연결 끊기 (이슈 #195)                                          | `src/app/auth/withdraw/route.ts` · `src/infra/kakao/unlink.ts` · `src/infra/supabase/member-profile.ts` · `src/domain/account-info.ts` · `src/app/_components/account/` · `src/app/account/`                                         |
| 네이버 사용자 정보 중계 (이슈 #276)                                                      | `src/app/api/naver-userinfo/route.ts` · `src/infra/naver/userinfo.ts` · `src/domain/naver-profile.ts`                                                                                                                                |
| 구글 · 네이버 끊기 · 탈퇴 재인증 (이슈 #197)                                             | `src/app/auth/callback/withdraw-flow.ts` · `src/app/auth/withdraw/route.ts` · `src/infra/google/revoke.ts` · `src/infra/naver/revoke.ts` · `src/infra/post-form.ts` · `src/infra/loopback-base.ts` · `src/domain/withdraw-intent.ts` |
| 동의하지 않고 나가기 = 첫 동의 전이면 계정 바로 지우기 (이슈 #199)                       | `src/app/auth/consent/decline/route.ts` · `src/domain/consent.ts`(`declineAction`)                                                                                                                                                   |
| 결정 기록                                                                                | `docs/decisions/0061-login-plumbing.md` · `docs/decisions/0064-login-sheet.md` · `docs/decisions/0067-account-withdraw.md` · `docs/decisions/0068-withdraw-reauth.md`                                                                |

## 8. 미리보기에서 확인할 것 (사용자 · 병합 뒤)

1. Vercel **Preview** 환경에만 `MEMBERS_ENABLED=true`를 넣고 다시 배포한다(운영에는 넣지 않는다 — O3에서). 카카오 · 구글 앱과 Supabase 공급자 · Redirect URLs(2장)를 먼저 마친다. 미리보기도 운영 DB를 쓰므로 시험 계정은 O3에서 지운다.
2. 브라우저(휴대폰도) 개발자 도구 → Application(저장소) → Cookies에서 `cm_m`을 본다:
   - ① 미리보기 주소를 **쿠키 없이 처음 열면** 첫 응답에 `cm_m=a`가 붙는다(정적인 화면에도 붙는지 — 로컬에서는 못 보는 부분).
   - ② **로그인 뒤** `i`로 바뀌고 헤더가 프로필로 바뀐다("로그인했어요" 알림, 주소에서 `login`이 사라짐).
   - ③ **로그아웃 뒤** `a`로 바뀌고 헤더가 "로그인"으로 돌아온다.
   - ④ Preview의 `MEMBERS_ENABLED`를 **지우고 다시 배포**한 뒤 새로고침하면 첫 요청에서 `cm_m`이 지워지고 헤더가 지금 알파("로그인 곧 열려요")로 돌아온다.
3. 취소(공급자 화면에서 뒤로/취소)는 아무 말 없이 돌아오고, 일부러 실패시키면(예: 잘못된 Redirect URL) "로그인을 마치지 못했어요" 알림이 뜬다.
4. 이 확인 결과(특히 ①이 안 되면 설계를 고쳐야 한다)를 이슈 #189 또는 다음 이슈에 남긴다.
5. 쿠키 안내: 켬일 때 방문자 모두가 기능 쿠키(`cm_m`) 1개를 받는다. 방침 문구는 약관 채팅이 정리한다(이번 PR은 `/privacy`를 안 건드림).

## 9. 공식 심볼 · 가이드 (2026-11-20 받음)

심볼은 각 회사 **공식 배포 파일 그대로**이며 직접 그리거나 바꾸지 않는다. 문구 · 색 · 모서리 · 글자 크기는 공식 가이드와 대조했다(카카오 · 네이버 · 구글 심사에서 본다).

| 회사   | 받은 곳                                                                                                                                         | 이 저장소의 파일                                                  | 원본 파일                                                                                                                     | sha256 앞 12자                                 |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 구글   | `https://developers.google.com/static/identity/images/signin-assets.zip` (가이드: `https://developers.google.com/identity/branding-guidelines`) | `public/brand/login/google-neutral.png`                           | `ThemeNeutral, Show text=No, Shape=Square, Platform=Android+Web` 4x (160×160, G만 · 테두리 없음, 2026-12-01 사용자가 받아 줌) | `b03f752dce9e`                                 |
| 네이버 | `https://developers.naver.com/inc/devcenter/downloads/bi/NAVER_login_KR.zip` (가이드: `https://developers.naver.com/docs/login/bi/bi.md`)       | `public/brand/login/naver-icon-light.png` · `naver-icon-dark.png` | `NAVER_login_Light_KR_green_icon_H56.png` · `NAVER_login_Dark_KR_green_icon_H56.png` (224×224, 2026-12-01 사용자가 받아 줌)   | `83eeef830bee` (light) · `24c798d869bf` (dark) |
| 카카오 | 가이드: `https://developers.kakao.com/docs/latest/ko/kakaologin/design-guide` · 리소스: `https://developers.kakao.com/tool/resource/login`      | `public/brand/login/kakao-icon.png`                               | `kakao_login_light.png` (192×192 원형 심볼, 사용자가 받아 줌 2026-12-01)                                                      | `52530053de4b`                                 |

- **카카오 심볼은 2026-12-01에 넣었다**(이슈 #265, 결정 0089). 카카오 가이드는 "심볼 없이 카카오 로그인 버튼을 구성할 수 없다"고 한다. 사용자가 받은 `kakao_login_light.png`(192×192 원형 심볼)를 그대로 `PROVIDER_STYLE.kakao.symbol`에 넣었다(구글 · 네이버와 같은 방식, 44px). 완성형 버튼 이미지(`kakao_login_kr_*`)는 높이 52 · 가변 너비와 안 맞아 쓰지 않고 문구는 "카카오 로그인" 그대로다. 심사에서 지적되면 완성형 이미지로 바꾼다.
- **가이드와 시안이 다른 곳은 가이드를 따랐다**: 카카오 컨테이너 `#FEE500` · 레이블 `#000` 85% · 모서리 12 · 레이블 "카카오 로그인"(완성형)은 시안과 같다. 구글은 라이트 `#FFFFFF`/`#747775`/`#1F1F1F`, 다크 `#131314`/`#8E918F`/`#E3E3E3`이고 문구 현지화("Google 계정으로 로그인")가 허용된다. 구글 자산은 G가 든 40×40 칸(자체 테두리 포함)이라 시안의 "20px G"와 달리 단추 왼쪽에 이 칸을 그대로 놓았다. 네이버는 공식 "녹색 배경 완성형 버튼"(높이 48/56 고정 이미지)을 권하지만 시안(52)과 맞지 않아 공식 N 동그라미 아이콘을 초록 칸에 넣었다 — 심사에서 지적되면 공식 완성형 버튼 이미지로 바꾼다.
- **2026-12-02 로그인 시트 다듬기(이슈 #267, 결정 0090)**: 구글은 **Neutral 테마**(채움 `#F2F2F2` · 테두리 없음 · 글자 `#1F1F1F`)로 바꾸고 테두리 없는 G 아이콘을 쓴다. 네이버는 공식 `green_icon`(라이트 · 다크)을 쓰고 버튼 색을 아이콘 동그라미 색(라이트 `#03A94D` · 다크 `#05AC4F`)에 맞췄다. 세 문구는 「카카오 로그인」 · 「네이버 로그인」 · 「구글 로그인」. 구글 가이드의 글자체(Google Sans Medium 14px)는 쓰지 않고 사이트 글꼴이다. 네이버 규정 페이지는 작업 환경에서 열리지 않아 사용자가 올린 공식 파일 이름을 근거로 했다 — 검수에서 지적되면 완성형 버튼 이미지로 바꾼다.

## 10. 카카오 연결 끊기 · 회원 탈퇴 (이슈 #195, 결정 0067)

회원이 탈퇴하면(`POST /auth/withdraw`) 자료를 지운 **뒤에** 카카오의 "연결된 서비스"에서 CropMon을 빼 준다. 구글 · 네이버는 그 회원의 공급자 토큰이 있어야 해서 한 번 더 로그인(재인증)이 필요하고, 그 흐름은 다음 이슈(L6-2)다 — 이번에는 안내 줄로 갈음한다.

**공식 문서로 확인한 요청 모양** (2026-11-20 받아 읽음, 근거: `https://developers.kakao.com/docs/latest/ko/kakaologin/rest-api` 의 "연결 끊기"):

| 항목       | 값                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------- |
| 요청       | `POST https://kapi.kakao.com/v1/user/unlink`                                                                      |
| 머리       | `Authorization: KakaoAK ${서비스 앱 어드민 키}` · `Content-Type: application/x-www-form-urlencoded;charset=utf-8` |
| 본문(form) | `target_id_type=user_id` · `target_id=<카카오 회원번호>`                                                          |
| 응답       | `{ "id": <회원번호> }` (어드민 키 방식 — 그 회원의 토큰이 필요 없음)                                              |

**순서 (지키는 이유가 있다)**: 지우기 전에 로그인 정보 읽기(지운 뒤엔 못 읽음) → `delete_my_account()` → 카카오 끊기 → 이 기기 로그인 쿠키 지우기 → 종합으로 + 알림. **탈퇴 함수가 실패하면 아무것도 끊지 않는다.** 카카오 끊기가 실패해도 탈퇴는 끝난 것이다(알림에 안내 한 줄이 더 뜬다).

**카카오 회원번호**: `auth.getUser()`의 `identities`에서 카카오 줄의 `identity_data.provider_id`(없으면 `sub`, 없으면 `id`) 가운데 **숫자 1~20자리**인 첫 값. ⚠ 이 필드 이름은 Supabase 문서와 가짜 서버로만 확인했다. 실제 확인은 아래 순서 4번.

**어드민 키를 다루는 약속**: 서버 환경변수 `KAKAO_ADMIN_KEY`로만, 화면 코드 · 기록 · 이슈 · PR에 값을 쓰지 않는다. 서버 기록에는 단계와 상태 코드(`withdraw/kakao-unlink` + `timeout` · `network` · `401`)만 남는다. `KAKAO_API_BASE`는 **시험 전용**이며 `http://127.0.0.1:포트` · `http://localhost:포트`일 때만 받는다(그 밖의 값은 무시하고 공식 주소를 씀) — 어드민 키를 실어 보낼 곳이 바뀌지 않게.

**사용자가 할 일 (병합 뒤)**:

1. 카카오 개발자 콘솔 → 내 애플리케이션 → 앱 키에서 **어드민 키**를 확인한다(값은 어디에도 적지 않는다).
2. Vercel → Settings → Environment Variables에 **`KAKAO_ADMIN_KEY`**를 **Production · Preview** 둘 다 넣는다. `KAKAO_API_BASE`는 넣지 않는다.
3. 다시 배포한다(키가 없어도 탈퇴는 되고 끊기만 건너뛴다).
4. 미리보기에서 카카오 시험 계정으로 로그인 → 회원 정보 → 회원탈퇴. **카카오 계정의 "연결된 서비스"에서 CropMon이 사라졌는지**, 알림이 한 줄("탈퇴했어요")인지 확인한다. 끊기 실패 알림("탈퇴했어요." + "… 각 계정 설정에서 해제할 수 있어요.", 결정 0071)이 같이 뜨거나 연결이 남아 있으면 회원번호 필드 이름이 다른 것이니 이슈에 알린다.

## 11. 구글 · 네이버 연결 끊기 — 탈퇴 때 한 번 더 로그인 (이슈 #197, 결정 0068)

구글 · 네이버는 그 회원의 **공급자 토큰**이 있어야 끊을 수 있다. Supabase는 공급자 토큰을 DB에 저장하지 않고 로그인 직후 한 번만 주므로, **탈퇴할 때 그 공급자로 한 번 더 로그인(재인증)**해 새 토큰을 받고 그 자리에서 탈퇴 + 끊기를 한다(토큰을 쌓지 않는 방식). 카카오는 10장 그대로(어드민 키).

**흐름**: [탈퇴하기] → `POST /auth/withdraw`가 **아직 아무것도 지우지 않고** 탈퇴 의도 쿠키(`cm_wd`: 회원 번호의 해시 · 공급자 · 5분 만료, `HttpOnly` · `Path=/auth/callback`)를 심고 공급자 로그인을 다시 시작 → 공급자에서 돌아오는 `/auth/callback?flow=withdraw` → **새로 로그인한 계정의 회원 번호 해시가 의도와 같을 때만** 탈퇴 + 끊기. **다른 계정을 골랐으면 아무것도 지우지 않고** 이 기기만 로그아웃하고 알림. 의도 쿠키가 없거나 만료면 코드 교환도 하지 않는다. 자세한 표는 결정 0068.

**동의하지 않고 나가기**(이슈 #199, 결정 0069): 동의 화면의 [동의하지 않고 나가기]는 `POST /auth/consent/decline`이 **첫 동의 전인 회원만** 그 자리에서 지운다(`delete_my_account()` → 카카오 끊기 · 구글/네이버는 세션에 공급자 토큰이 있을 때만 끊기, 재인증 없음 → 이 기기 로그아웃). 예전 판에 동의했던 회원 · 읽기 실패는 로그아웃만 하고, 탭을 그냥 닫고 떠난 사람은 O2가 24시간 뒤 정리한다. 알림은 없다.

| 공급자 | 재인증 시작 옵션                                                                                                                                | 끊기 요청                                                         | 근거 · 상태                                                                                                                   |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 구글   | `https://developers.google.com/static/identity/images/signin-assets.zip` (가이드: `https://developers.google.com/identity/branding-guidelines`) | `public/brand/login/google-neutral.png`                           | `ThemeNeutral, Show text=No, Shape=Square, Platform=Android+Web` 4x (160×160, G만 · 테두리 없음, 2026-12-01 사용자가 받아 줌) | `b03f752dce9e`                                 |
| 네이버 | `https://developers.naver.com/inc/devcenter/downloads/bi/NAVER_login_KR.zip` (가이드: `https://developers.naver.com/docs/login/bi/bi.md`)       | `public/brand/login/naver-icon-light.png` · `naver-icon-dark.png` | `NAVER_login_Light_KR_green_icon_H56.png` · `NAVER_login_Dark_KR_green_icon_H56.png` (224×224, 2026-12-01 사용자가 받아 줌)   | `83eeef830bee` (light) · `24c798d869bf` (dark) |

**미리보기에서만 알 수 있는 것**(가짜 서버로는 우리가 보낸 모양만 본다): ① Supabase가 `queryParams`(`prompt` · `auth_type`)를 공급자 주소까지 넘기는지 ② 사용자 지정(OIDC) 공급자 네이버가 `provider_token`을 주는지(안 주면 끊기는 실패로 보고 탈퇴는 진행, 안내 줄이 뜸) ③ 구글 계정의 "타사 앱 및 서비스"에서 CropMon이 실제로 사라지는지.

**토큰 · 비밀을 다루는 약속**: 공급자 토큰은 그 요청 안에서만 쓰고 쿠키 · DB · 기록 · 주소에 남기지 않는다. 네이버 클라이언트 시크릿과 토큰은 요청 **본문**으로만 보낸다. 서버 기록에는 단계와 상태 코드(`withdraw/google-revoke` · `withdraw/naver-revoke` + `timeout` · `network` · `400` …)만 남는다. `GOOGLE_API_BASE` · `NAVER_API_BASE`는 **시험 전용**이고 이 컴퓨터 주소일 때만 받는다(`KAKAO_API_BASE`와 같은 규칙). 참고: `@supabase/ssr`가 세션 전체를 쿠키에 쓰므로 보통 로그인에서도 공급자 토큰이 로그인 쿠키에 실린다 — 바꾸지 않았고 O3 점검 목록에 올린다(결정 0068 7절).

**사용자 할 일 (병합 뒤)**:

1. **구글**: 새 변수 없음. 미리보기에서 구글 시험 계정으로 탈퇴 → 계정 고르기 화면이 뜨는지, 같은 계정이면 지워지고 구글 계정의 "타사 앱 및 서비스"에서 CropMon이 사라지는지, **다른 구글 계정을 고르면 아무것도 지워지지 않고 로그아웃되는지**(원래 계정으로 다시 로그인하면 그대로) 확인.
2. **네이버를 켤 때만**: Vercel(Production · Preview)에 `NAVER_CLIENT_ID` · `NAVER_CLIENT_SECRET`을 넣고(Supabase 대시보드의 네이버 공급자에 넣은 값과 같은 값, 어디에도 적지 않기), `GOOGLE_API_BASE` · `NAVER_API_BASE`는 넣지 않는다. 다시 배포한 뒤 네이버 공식 문서(접근 토큰 삭제 · 재인증 옵션)를 확인하고 네이버 시험 계정으로 실제 탈퇴해 본다.
