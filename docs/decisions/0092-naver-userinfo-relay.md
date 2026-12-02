# 결정 0092: 네이버 로그인 — 사용자 정보 중계 `/api/naver-userinfo` (이슈 #276)

- 날짜: 2026-12-02
- 상태: 확정 (DB 변경 없음)
- 기준: 운영 시험에서 네이버 로그인이 `error_code=unexpected_failure` · "Error getting user email from external provider"로 멈춤. 네이버 `/v1/nid/me`는 `{ resultcode, message, response: { id, email, … } }`로 한 겹 감싸 주는데 Supabase 사용자 지정 공급자는 겹 안의 값을 읽지 못한다.

## 정한 것

- **중계 한 개**: `GET /api/naver-userinfo`. `Authorization: Bearer <네이버 토큰>`을 받아 `https://openapi.naver.com/v1/nid/me`를 부르고, 평평한 `{ sub, email, email_verified, name, preferred_username, picture }`로 돌려준다. Supabase 대시보드의 Userinfo URL만 이 주소로 바꾸면 된다(코드의 로그인 시작 · 콜백은 그대로).
- **이메일은 `@naver.com` 주소만 전달한다**(`email` + `email_verified:true`). 그 밖의 주소는 **이메일을 아예 뺀다.**
  - 까닭: 네이버 `email`은 연락처 이메일이라 외부 주소(gmail 등)일 수 있고, 네이버는 인증 여부를 알려 주지 않는다. `email_verified:false`로 주면 Supabase가 `provider_email_needs_verification`으로 로그인을 막는다(2026-12-02 운영 시험에서 확인, 처음 PR #277이 이 값을 줬다). 모두 true로 주면 네이버 연락처에 남의 메일을 넣은 사람이 Supabase의 "같은 이메일이면 계정 합치기"로 그 사람의 카카오 · 구글 계정에 들어올 수 있다.
  - 뺀 경우는 Supabase 공급자의 **「이메일 없는 사용자 허용」(email_optional)** 을 켜 두면 메일 없는 회원으로 만들어진다(Supabase 소스에서 확인: 메일이 없고 이 설정이 켜져 있으면 로그인된다). 화면은 메일이 없어도 되도록 이미 만들어져 있다(계정 화면의 「메일」 줄은 있을 때만 보인다).
  - 한계: 외부 주소를 쓰는 네이버 회원은 메일 없이 가입된다. 나중에 메일이 필요하면 가입 뒤 따로 받는다.
  - **먼저 실패한 시도가 남긴 '인증 안 된' 시험 회원**이 Supabase에 남아 있으면 다시 로그인해도 막힌다(같은 네이버 계정이 그 회원으로 이어지기 때문). Authentication → Users에서 네이버로 만들어진 그 시험 회원을 지우고 다시 시도한다.
- **서버 기록**: 성공해도 이메일 **종류만** `[auth] naver-userinfo { code: ok_naver | ok_external | ok_none }` 로 남긴다(주소 · 이름 · ID · 토큰 없음). 로그인이 막히면 Vercel 기록의 이 줄로 원인을 가른다(줄이 없으면 Supabase가 중계를 안 부른 것).
- **안전**: 회원제 스위치 끔 → 404(네이버를 부르지 않음). 머리글이 없거나 모양이 틀리면 · 네이버가 거절하면 401 빈 본문. 토큰은 머리글로만 받고 주소 · 기록에 남기지 않는다(기록은 `naver-userinfo` + 상태 코드뿐). 응답은 `no-store`. `GET`만 만든다. 네이버 호출은 5초 시간 제한. `NAVER_API_BASE`는 시험 전용이며 이 컴퓨터 주소만 받는다.
- **중계 자체는 로그인 확인을 하지 않는다**: 네이버 토큰이 곧 인증이다(네이버가 거절하면 401). 쓸모는 "토큰 주인의 프로필 펴 주기"뿐이라 저장하는 것이 없다.

## 켜는 순서 (사용자)

1. Supabase 대시보드 → Authentication → Sign In / Providers → 네이버(사용자 지정): **Userinfo URL** = `https://cropmon.kr/api/naver-userinfo`, **「이메일 없는 사용자 허용」 켜기**. (Issuer 비움 · JWKS URI는 그대로 둬도 된다. 속성 매핑(Attribute mapping) 칸은 비워 둔다.)
2. Authentication → Users에서 네이버로 만들어진 '인증 안 된' 시험 회원이 있으면 지운다.
3. 네이버로 로그인해 본다. 그래도 막히면 Vercel 기록의 `[auth] naver-userinfo` 줄을 본다.

## 미리보기에서만 알 수 있는 것

작업 환경에서는 네이버 · Supabase에 닿지 못해 **실제 네이버 응답 모양**은 확인하지 못했다(모양은 네이버 문서를 옮긴 글들이 일치하는 것을 따랐다). 첫 실로그인으로 확인한다.
