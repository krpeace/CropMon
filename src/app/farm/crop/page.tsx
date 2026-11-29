import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { membersEnabledNow } from "@/app/_lib/members";
import { createSupabaseServerClient } from "@/app/_lib/supabase/server-client";
import { validateRedirectPath } from "@/domain/auth";
import { needsConsent } from "@/domain/legal";
import { parseSelection } from "@/domain/selection";
import { koreanDate } from "@/domain/water-outlook";
import { readUserFromClaims } from "@/infra/supabase/current-user";
import { readMyConsent } from "@/infra/supabase/member-consent";
import { getCropSettingsView } from "@/services/crop-settings";
import { STATION_ENTRIES } from "@/services/shell";

import { CropSettingsScreen } from "../../_components/farm/crop/CropSettingsScreen";

export const metadata: Metadata = {
  title: "작물 설정",
  robots: { index: false, follow: false },
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * 작물 설정 `/farm/crop` (이슈 #219, 결정 0079). 농장 설정(`/farm/settings`)과 같은 규칙: **관문 밖**이라 비회원 · 동의 전은
 * 잠긴 미리보기, 스위치를 끄면 프록시가 404. 쓰기는 `/auth/farm/crop` 과 DB 정책이 막는다.
 */
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={null}>
      <Crop searchParams={searchParams} />
    </Suspense>
  );
}

async function Crop({ searchParams }: { searchParams: Search }) {
  if (!(await membersEnabledNow())) notFound();
  const params = await searchParams;
  const selection = parseSelection(params, STATION_ENTRIES);
  const from = validateRedirectPath(
    typeof params.from === "string" ? params.from : null,
  );

  const client = await createSupabaseServerClient();
  const user = await readUserFromClaims(client);
  let member: "member" | "consent" | "anon" = "anon";
  if (user) {
    const consent = await readMyConsent(client);
    member = consent.ok && !needsConsent(consent) ? "member" : "consent";
  }
  const view = await getCropSettingsView(
    client,
    member,
    selection,
    koreanDate(new Date().toISOString()),
  );
  if (!view) {
    return (
      <p role="alert" className="rounded-card bg-card text-17 m-0 p-5">
        작물 설정을 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.
      </p>
    );
  }
  return <CropSettingsScreen view={view} from={from} />;
}
