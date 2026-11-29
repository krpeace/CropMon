import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { parseSelection, withSelection } from "@/domain/selection";
import {
  koreanDate,
  parseWaterQuery,
  withWaterQuery,
} from "@/domain/water-outlook";
import { getStation, STATION_ENTRIES } from "@/services/shell";
import type { WaterView } from "@/services/water";

import { loadWater } from "../shell/detail-cache";
import { MetaBox } from "../shell/MetaBox";
import { WaterFarmPromo } from "../home/WaterFarmPromo";
import { PageHead } from "../shell/PageHead";
import { Grid } from "../ui/Grid";
import { DayNav } from "./DayNav";
import { FarmWaterGate } from "./FarmWaterGate";
import { CommonNowCard, NowCard } from "./NowCard";
import { OutlookCard } from "./OutlookCard";
import { SeasonCard } from "./SeasonCard";
import { SoilBubble } from "./SoilBubble";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * 물 화면 (시안 그대로): 기준 날짜 → 재배 방식 → ① 지금 상태 · ② 앞으로 3일 → ③ 작기 돌아보기 → 자료 상자.
 * 값은 DB(데이터 계약 v1.3)에서 읽는다 (결정 0008·0009).
 * 주소창(searchParams)을 읽는 부분은 <Suspense> 안에 둔다 (cacheComponents 규칙).
 * 여기서 그리는 것은 **지역 보기**(공개 값, 로그인 정보를 읽지 않음)다. 회원이 내 농장을 보면 `FarmWaterGate` 가
 * 브라우저에서 내 농장 본문으로 바꿔 그린다 (이슈 #221, 결정 0081).
 */
export function WaterBoard({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageHead page="water" meta={null} />}>
      <ResolvedWaterBoard searchParams={searchParams} />
    </Suspense>
  );
}

async function ResolvedWaterBoard({ searchParams }: Props) {
  const params = await searchParams;
  const selection = parseSelection(params, STATION_ENTRIES);
  const station = getStation(selection.stationId);
  if (!station) return <PageHead page="water" meta={null} />;
  await connection(); // 요청마다 DB를 읽는다 (미리 만들어 두지 않음)
  const today = koreanDate(new Date().toISOString());
  const query = parseWaterQuery(params, today);
  const view = await loadWater(selection, station, query, today);
  const base = withWaterQuery(selection, {});

  return (
    <FarmWaterGate selection={selection} query={query}>
      <PageHead page="water" meta={view.meta} />
      <WaterFarmPromo from={withSelection("/water", selection)} />
      {view.day && <DayNav day={view.day} base={base} selection={selection} />}
      {view.cultivation.length > 1 && (
        <Cultivation view={view} selection={selection} query={query} />
      )}

      {view.problem || !view.day ? (
        <section
          aria-label="지금 토양 상태"
          className="rounded-card bg-card text-17 flex flex-wrap items-center gap-2.5 p-5"
        >
          <span className="fz-cap bg-dormant-bg text-dormant-fg text-15 rounded-full px-3 py-1.25 font-bold">
            자료 없음
          </span>
          <span className="text-ink-2/90">
            {view.problem ?? "이 날의 자료가 아직 없어요."}
          </span>
        </section>
      ) : (
        <Grid min="wide">
          <div className="flex flex-col gap-3">
            {view.commonNow ? (
              <CommonNowCard
                commonNow={view.commonNow}
                dayLabel={view.day.label}
                soils={view.soils}
                selection={selection}
                date={query.date}
              />
            ) : view.now ? (
              <NowCard now={view.now} dayLabel={view.day.label} />
            ) : (
              <section
                aria-label="지금 토양 상태"
                className="rounded-card bg-card text-17 p-5"
              >
                <span className="fz-cap bg-dormant-bg text-dormant-fg text-15 mr-2 rounded-full px-3 py-1.25 font-bold">
                  자료 없음
                </span>
                이 날의 물수지 자료가 없어요.
              </section>
            )}
            <SoilBubble
              selection={selection}
              commonText={view.commonNow?.basisText}
            />
          </div>
          <OutlookCard outlook={view.outlook} selection={selection} />
        </Grid>
      )}

      {view.day && view.rawMm != null && view.tawMm != null && (
        <SeasonCard
          season={view.season}
          months={view.months}
          raw={view.rawMm}
          taw={view.tawMm}
          selected={view.day.date}
          crop={selection.crop}
          base={base}
          today={view.day.today}
          span={view.seasonSpan}
          soil={
            view.commonNow
              ? {
                  name: view.commonNow.soilName,
                  isEstimated: view.commonNow.isEstimated,
                }
              : undefined
          }
        />
      )}

      <MetaBox meta={view.meta} />
    </FarmWaterGate>
  );
}

function Cultivation({
  view,
  selection,
  query,
}: {
  view: WaterView;
  selection: Parameters<typeof withWaterQuery>[0];
  query: { date: string | null };
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id="kc-label" className="text-15 text-ink-2/85 font-semibold">
        재배 방식
      </span>
      <div
        role="group"
        aria-labelledby="kc-label"
        className="flex flex-wrap gap-1.5"
      >
        {view.cultivation.map((c) => (
          <Link
            key={c.setNo}
            href={withWaterQuery(
              { ...selection, kc: c.isDefault ? undefined : c.setNo },
              { date: query.date },
            )}
            scroll={false}
            title={c.note ?? undefined}
            aria-current={c.selected ? "true" : undefined}
            className={`text-15 shadow-hairline hit-44 flex h-9.5 items-center rounded-full px-3.5 font-semibold ${
              c.selected ? "bg-brand text-white" : "bg-card text-ink"
            }`}
          >
            {c.name}
            {c.isDefault && " (기본)"}
          </Link>
        ))}
      </div>
    </div>
  );
}
