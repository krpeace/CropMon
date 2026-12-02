# 결정 0092: 네이버 로그인 — 사용자 정보 중계 `/api/naver-userinfo` (이슈 #276)

- 날짜: 2026-12-02
- 상태: 확정 (DB 변경 없음)
- 기준: 운영 시험에서 네이버 로그인이 `error_code=unexpected_failure` · "Error getting user email from external provider"로 멈춤. 네이버 `/v1/nid/me`는 `{ resultcode, message, response: { id, email, … } }`로 한 겹 감싸 주는데 Supabase 사용자 지정 공급자는 겹 안의 값을 읽지 못한다.

## 정한 것

- **중계 한 개**: `GET /api/naver-userinfo`. `Authorization: Bearer <네이버 토큰>`을 받아 `https://openapi.naver.com/v1/nid/me`를 부르고, 평평한 `{ sub, email, email_verified, name, preferred_username, picture }`로 돌려준다. Supabase 대시보드의 Userinfo URL만 이 주소로 바꾸면 된다(코드의 로그인 시작 · 콜백은 그대로).
- **`email_verified`는 항상 false.** 네이버가 이메일 인증 여부를 알려 주지 않으므로 인증된 이메일로 다루지 않는다. 같은 이메일의 다른 로그인 계정에 저절로 이어 붙는 일을 막는다. (이미 같은 이메일 계정이 있어 새로 못 만들어지는 일이 보이면 그때 다시 정한다.)
- **이메일이 없으면** `email`을 뺀다. 이메일이 없는 사용자를 받을지는 Supabase 쪽 설정이다.
- **안전**: 회원제 스위치 끔 → 404(네이버를 부르지 않음). 머리글이 없거나 모양이 틀리면 · 네이버가 거절하면 401 빈 본문. 토큰은 머리글로만 받고 주소 · 기록에 남기지 않는다(기록은 `naver-userinfo` + 상태 코드뿐). 응답은 `no-store`. `GET`만 만든다. 네이버 호출은 5초 시간 제한. `NAVER_API_BASE`는 시험 전용이며 이 컴퓨터 주소만 받는다.
- **중계 자체는 로그인 확인을 하지 않는다**: 네이버 토큰이 곧 인증이다(네이버가 거절하면 401). 쓸모는 "토큰 주인의 프로필 펴 주기"뿐이라 저장하는 것이 없다.

## 켜는 순서 (사용자)

1. 이 PR이 병합 · 배포되면 Supabase 대시보드 → Authentication → Sign In / Providers → 네이버(사용자 지정) → **Userinfo URL**을 `https://cropmon.kr/api/naver-userinfo`로 바꾸고 저장.
2. 네이버로 로그인해 본다. 그래도 같은 오류면 Vercel Firewall이 Supabase 서버(AWS 서울)의 요청을 막는지 본다.

## 미리보기에서만 알 수 있는 것

작업 환경에서는 네이버 · Supabase에 닿지 못해 **실제 네이버 응답 모양**은 확인하지 못했다(모양은 네이버 문서를 옮긴 글들이 일치하는 것을 따랐다). 첫 실로그인으로 확인한다.
