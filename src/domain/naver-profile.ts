/**
 * 네이버 `/v1/nid/me` 응답을 Supabase 가 읽는 평평한 모양으로 편다 (이슈 #276, 결정 0092). 순수 함수 — 바깥을 모른다(결정 0033).
 *
 * 네이버는 `{ resultcode, message, response: { id, email, name, … } }` 처럼 한 겹 감싸 준다. Supabase 의 직접 만든 로그인 공급자는
 * 겹 안의 값을 못 읽어 "Error getting user email from external provider" 로 멈춘다. 그래서 중계(`/api/naver-userinfo`)가 이 함수로 펴 준다.
 * - `sub` ← `response.id`, `name` ← 이름(없으면 별명), `preferred_username` ← 별명, `picture` ← 그림(https 만).
 * - **이메일**: `@naver.com` 주소만 `email` + `email_verified:true` 로 준다(네이버가 주인을 확인한 주소 — 다른 사람이 가질 수 없다).
 *   그 밖의 주소(연락처 이메일로 넣은 외부 주소)는 **이메일을 아예 뺀다** — 네이버가 인증 여부를 알려 주지 않기 때문이다.
 *   인증됨(true)으로 주면 Supabase 가 같은 메일의 다른 로그인 계정(카카오 · 구글)에 저절로 합쳐 남의 메일을 넣은 사람이 그 계정에 들어올 수 있고,
 *   인증 안 됨(false)으로 주면 `provider_email_needs_verification` 으로 로그인이 막힌다. 빼면 「이메일 없는 사용자 허용」을 켠 Supabase 공급자가 메일 없는 회원으로 만든다(결정 0092).
 * - 모양이 틀린 응답(실패 코드 · `response` 없음 · `id` 없음)은 `null`.
 */
export type NaverFlatProfile = {
  sub: string;
  email?: string;
  email_verified?: true;
  name?: string;
  preferred_username?: string;
  picture?: string;
};

const text = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;

const isEmail = (v: string) => v.includes("@") && !/\s/.test(v);
const isNaverMail = (v: string) => /@naver\.com$/i.test(v);

/** 서버 기록용 분류 — 주소 자체는 남기지 않고 종류만. `naver`(@naver.com) · `external`(그 밖의 주소) · `none`(없음 · 모양 이상). */
export type NaverEmailKind = "naver" | "external" | "none";

export function naverEmailKind(raw: unknown): NaverEmailKind {
  if (typeof raw !== "object" || raw === null) return "none";
  const r = (raw as Record<string, unknown>).response;
  if (typeof r !== "object" || r === null) return "none";
  const email = text((r as Record<string, unknown>).email);
  if (email === undefined || !isEmail(email)) return "none";
  return isNaverMail(email) ? "naver" : "external";
}

export function flattenNaverProfile(raw: unknown): NaverFlatProfile | null {
  if (typeof raw !== "object" || raw === null) return null;
  const top = raw as Record<string, unknown>;
  if (top.resultcode !== "00") return null;
  const r = top.response;
  if (typeof r !== "object" || r === null) return null;
  const res = r as Record<string, unknown>;
  const sub = text(res.id);
  if (sub === undefined) return null;

  const email = text(res.email);
  const nickname = text(res.nickname);
  const name = text(res.name) ?? nickname;
  const picture = text(res.profile_image);

  const out: NaverFlatProfile = { sub };
  if (email !== undefined && isEmail(email) && isNaverMail(email)) {
    out.email = email;
    out.email_verified = true;
  }
  if (name !== undefined) out.name = name;
  if (nickname !== undefined) out.preferred_username = nickname;
  if (picture !== undefined && picture.startsWith("https://")) {
    out.picture = picture;
  }
  return out;
}
