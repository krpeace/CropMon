import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { membersEnabledNow } from "@/app/_lib/members";
import { createSupabaseServerClient } from "@/app/_lib/supabase/server-client";
import { needsConsent } from "@/domain/legal";
import { FARM_SETTINGS_NAME } from "@/domain/my-menu";
import { parseTab } from "@/domain/my-farm-settings";
import { parseSelection } from "@/domain/selection";
import { koreanDate } from "@/domain/water-outlook";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readMyConsent } from "@/infra/supabase/member-consent";
import { getCropSettingsView } from "@/services/crop-settings";
import { getFarmSettingsView } from "@/services/farm-settings";
import { STATION_ENTRIES } from "@/services/shell";

import { MyFarmSettingsScreen } from "../../_components/farm/MyFarmSettingsScreen";

export const metadata: Metadata = {
  title: FARM_SETTINGS_NAME,
  robots: { index: false, follow: false },
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * 「내 농장 설정」 `/farm/settings` — 농장 설정(#218) · 작물 설정(#219)을 **한 화면**으로 (이슈 #235, 결정 0083).
 * 탭은 `?tab=season`(올해 작기), 없거나 모르는 값은 밭 · 흙. 옛 `/farm/crop` 은 `?tab=season` 으로 넘어온다.
 * **관문 밖이다** — 동의한 회원은 등록 · 고치기, 비회원 · 동의 전은 같은 화면의 **잠긴 미리보기**. 쓰기는 `/auth/farm` ·
 * `/auth/farm/crop` 과 DB 정책이 막는다. 스위치를 끄면 프록시가 없는 주소로 다시 써서 404 다(`MEMBERS_ONLY_PATHS`).
 * 저장 뒤에도 이 화면에 머문다(돌아갈 곳 `from` 은 받아도 쓰지 않는다). 요청 때 그려서 `<Suspense>` 안에 둔다.
 */
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={null}>
      <Settings searchParams={searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }: { searchParams: Search }) {
  if (!(await membersEnabledNow())) notFound();
  const params = await searchParams;
  const selection = parseSelection(params, STATION_ENTRIES);

  const client = await createSupabaseServerClient();
  const user = await readUserFromClaims(client);
  let member: "member" | "consent" | "anon" = "anon";
  if (user) {
    const consent = await readMyConsent(client);
    member = consent.ok && !needsConsent(consent) ? "member" : "consent";
  }
  const today = koreanDate(new Date().toISOString());
  const [farm, crop] = await Promise.all([
    getFarmSettingsView(client, member, selection, today),
    getCropSettingsView(client, member, selection, today),
  ]);
  if (!farm || !crop) {
    return (
      <p role="alert" className="rounded-card bg-card text-17 m-0 p-5">
        농장 정보를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.
      </p>
    );
  }
  return (
    <MyFarmSettingsScreen farm={farm} crop={crop} tab={parseTab(params.tab)} />
  );
}
