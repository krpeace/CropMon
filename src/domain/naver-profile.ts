/**
 * 네이버 `/v1/nid/me` 응답을 Supabase 가 읽는 평평한 모양으로 편다 (이슈 #276, 결정 0092). 순수 함수 — 바깥을 모른다(결정 0033).
 *
 * 네이버는 `{ resultcode, message, response: { id, email, name, … } }` 처럼 한 겹 감싸 준다. Supabase 의 직접 만든 로그인 공급자는
 * 겹 안의 값을 못 읽어 "Error getting user email from external provider" 로 멈춘다. 그래서 중계(`/api/naver-userinfo`)가 이 함수로 펴 준다.
 * - `sub` ← `response.id`, `name` ← 이름(없으면 별명), `preferred_username` ← 별명, `picture` ← 그림(https 만).
 * - `email_verified`: **`@naver.com` 주소만 true**(네이버가 주인을 확인해 준 주소 — 다른 사람이 가질 수 없다). 그 밖의 주소(연락처 이메일로 넣은 외부 주소)는
 *   네이버가 인증 여부를 알려 주지 않으므로 false. true 로 주면 Supabase 가 같은 이메일의 다른 로그인 계정(카카오 · 구글)에 저절로 이어 붙여
 *   남의 메일을 연락처로 넣은 사람이 그 계정에 들어올 수 있다. (Supabase 는 false 이면 `provider_email_needs_verification` 으로 막는다 — 결정 0092.)
 * - 이메일이 없거나 모양이 이상하면 `email` · `email_verified` 를 뺀다. 모양이 틀린 응답(실패 코드 · `response` 없음 · `id` 없음)은 `null`.
 */
export type NaverFlatProfile = {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
  picture?: string;
};

const text = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;

const isEmail = (v: string) => v.includes("@") && !/\s/.test(v);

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
  if (email !== undefined && isEmail(email)) {
    out.email = email;
    out.email_verified = /@naver\.com$/i.test(email);
  }
  if (name !== undefined) out.name = name;
  if (nickname !== undefined) out.preferred_username = nickname;
  if (picture !== undefined && picture.startsWith("https://")) {
    out.picture = picture;
  }
  return out;
}
