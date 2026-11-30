import { redirect } from "next/navigation";
import { Suspense } from "react";

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * 옛 작물 설정 주소 `/farm/crop` (이슈 #219) — 「내 농장 설정」의 「올해 작기」 탭으로 넘긴다 (이슈 #235, 결정 0083).
 * 북마크가 깨지지 않게 받은 글자(돌아갈 곳 `from` · 지역 고르기)는 그대로 붙인다. 스위치를 끄면 프록시가 404 다.
 */
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={null}>
      <Move searchParams={searchParams} />
    </Suspense>
  );
}

async function Move({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "tab") continue;
    for (const v of Array.isArray(value) ? value : [value]) {
      if (typeof v === "string") next.append(key, v);
    }
  }
  next.set("tab", "season");
  redirect(`/farm/settings?${next.toString()}`);
  return null;
}
