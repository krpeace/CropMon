import { waterNumber } from "@/domain/display";
import type { HelpKey } from "@/domain/help-copy";
import {
  crossesYear,
  emptyDaysUntil,
  futureNote,
  seasonYearLabel,
  yearMarks,
  type SeasonSpan,
} from "@/domain/season-axis";
import type { Crop } from "@/domain/selection";
import { addDays, dayLabel, FILLED_COPY } from "@/domain/water-outlook";
import type { MonthRow } from "@/domain/water-verdict";
import type { SeasonDay } from "@/services/water";

import { InfoTip } from "../ui/InfoTip";
import { MonthLabel } from "../ui/MonthLabel";
import { ChartHover } from "./ChartHover";
import { seasonChart } from "./season-chart";

const LINE = "[vector-effect:non-scaling-stroke] [stroke-linejoin:round]";

/** ③ 작기 돌아보기 (시안 그대로): 위 ETo·ETc·비, 아래 부족한 물·관수 시작점, 월별 요약. */
export function SeasonCard({
  season,
  months,
  raw,
  taw,
  selected,
  crop,
  base,
  today,
  soil,
  span,
}: {
  season: SeasonDay[];
  months: MonthRow[];
  raw: number;
  taw: number;
  selected: string;
  crop: Crop;
  base: string;
  today: string;
  /** 작물 공통일 때 고른 토양 (추정 토성이면 "추정값"을 붙인다). */
  soil?: { name: string; isEstimated: boolean };
  /** 작기 시작 · 끝. 해를 넘는 작기면 가로축이 작기 전체가 된다 (이슈 #221). */
  span?: SeasonSpan;
}) {
  if (season.length === 0) return null;
  const common = crop === "common";
  const first = season[0].date;
  const last = season.at(-1)!.date;
  const cross = crossesYear(span);
  // 가로축 = 작기의 모든 날. 자료가 없는 날(아직 오지 않은 날 · 빠진 날)은 값 없이 칸만 둔다
  const byDate = new Map(season.map((d) => [d.date, d]));
  const days: SeasonDay[] = cross
    ? emptyDaysUntil(addDays(span!.start, -1), span!.end).map(
        (date) =>
          byDate.get(date) ?? {
            date,
            etoMm: null,
            etcMm: null,
            rainMm: null,
            drMm: null,
            status: null,
          },
      )
    : season;
  const ch = seasonChart(days, raw, taw, selected, common);
  const years = cross ? yearMarks(ch.months.map((m) => m.date)) : [];
  const year = seasonYearLabel(span, first);
  const off = crop === "apple" ? "휴면기" : common ? "겨울철" : "작기 아님";
  const sel = season.find((d) => d.date === selected) ?? season.at(-1)!;
  const view = `0 0 ${ch.n} 100`;

  return (
    <section
      aria-label={`${year} 작기 돌아보기`}
      className="rounded-card bg-card flex flex-col gap-3.5 p-5"
    >
      <div className="flex flex-wrap items-baseline gap-2.5">
        <span className="text-15 text-ink-2/85 font-bold">
          ③ {year} 작기 돌아보기
        </span>
        <span className="text-14 text-ink-2/80">
          {dayLabel(first).replace(/ \(.\)$/, "")} ~{" "}
          {dayLabel(last).replace(/ \(.\)$/, "")} ·{" "}
          <span className="[@media(pointer:coarse)]:hidden">
            그래프에 마우스를 올리면 그날 값이 보이고, 누르면 그날로 가요
          </span>
          <span className="hidden [@media(pointer:coarse)]:inline">
            그래프를 누르면 그날 값이 보여요
          </span>
        </span>
      </div>
      <div className="text-13 text-ink-2/88 flex flex-wrap gap-x-3.5 gap-y-1.5">
        {common ? (
          <>
            <Legend swatch="h-0.5 w-4 bg-ink-2/55">증발 수요 ETo</Legend>
            <Legend swatch="h-3 w-2 bg-[rgb(0_170_220/0.6)]">비</Legend>
            <Legend swatch="h-0.75 w-4 bg-brand-ink">부족한 물 Dr</Legend>
            <Legend swatch="h-0 w-4 border-t-2 border-dashed border-need-dot">
              건조 시작 (남은 물 60%)
            </Legend>
            <Legend swatch="h-0 w-4 border-t-2 border-dotted border-very-dry-dot">
              매우 건조 시작 (남은 물 30%)
            </Legend>
          </>
        ) : (
          <>
            <Legend swatch="h-0.5 w-4 bg-ink-2/55">기준 증발산 ETo</Legend>
            <Legend swatch="h-0.75 w-4 bg-emerald">작물이 쓴 물 ETc</Legend>
            <Legend swatch="h-3 w-2 bg-[rgb(0_170_220/0.6)]">비</Legend>
            <Legend swatch="h-0.75 w-4 bg-brand-ink">부족한 물 Dr</Legend>
            <Legend swatch="h-0 w-4 border-t-2 border-dashed border-warn">
              관수 시작점 RAW
            </Legend>
          </>
        )}
        <Legend swatch="size-3 bg-fill/16">{off}</Legend>
        {ch.filledBand && (
          <Legend swatch="size-3 bg-ink-2/12 border border-dashed border-ink-2/35">
            {FILLED_COPY.badge}
          </Legend>
        )}
      </div>

      <ChartHover
        base={base}
        today={today}
        crop={crop}
        raw={raw}
        taw={taw}
        days={days}
        lastDate={last}
      >
        <div className="text-12 text-ink-2/75 -mx-6.5 flex justify-between">
          <span>톤/일</span>
          <span>비 mm</span>
        </div>
        <div data-plot="top" className="relative h-37.5">
          <svg
            viewBox={view}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            <path
              d={ch.off}
              fill="color-mix(in oklab, var(--color-fill) 12%, transparent)"
            />
            {ch.filledBand && (
              <path
                d={ch.filledBand}
                fill="color-mix(in oklab, var(--color-ink-2) 10%, transparent)"
              />
            )}
            <path
              d={ch.grid}
              fill="none"
              stroke="color-mix(in oklab, var(--color-ink-2) 12%, transparent)"
              className={LINE}
            />
            <path d={ch.rain} fill="rgb(0 170 220 / 0.55)" />
            <path
              d={ch.eto}
              fill="none"
              stroke="color-mix(in oklab, var(--color-ink-2) 50%, transparent)"
              strokeWidth={1.4}
              className={LINE}
            />
            {!common && (
              <path
                d={ch.etc}
                fill="none"
                stroke="#37b77c"
                strokeWidth={2}
                className={LINE}
              />
            )}
          </svg>
          {ch.etoTicks.map((t) => (
            <Tick key={t.t} side="left" top={t.top}>
              {t.t}
            </Tick>
          ))}
          {ch.rainTicks.map((t) => (
            <Tick
              key={t.t}
              side="right"
              top={t.top}
              className="text-[rgb(0_120_170/0.9)]"
            >
              {t.t}
            </Tick>
          ))}
          <Marker left={ch.sel} />
        </div>
        <div
          data-testid="season-axis-name"
          className="text-12 text-ink-2/75 -mx-6.5 mt-1"
        >
          부족한 물 톤
        </div>
        {/* 고른 날 꼬리표는 축 이름 아래 자기 줄에 둔다 (v0.4.6 3-3) */}
        <div data-plot="bottom" className="relative mt-5 h-32.5">
          <svg
            viewBox={view}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            <path
              d={ch.off}
              fill="color-mix(in oklab, var(--color-fill) 12%, transparent)"
            />
            {ch.filledBand && (
              <path
                d={ch.filledBand}
                fill="color-mix(in oklab, var(--color-ink-2) 10%, transparent)"
              />
            )}
            {common ? (
              <>
                <path
                  d={ch.dryBand}
                  fill="color-mix(in oklab, var(--color-need-dot) 12%, transparent)"
                />
                <path
                  d={ch.veryDryBand}
                  fill="color-mix(in oklab, var(--color-very-dry-dot) 12%, transparent)"
                />
              </>
            ) : (
              <path d={ch.overRaw} fill="rgb(255 141 40 / 0.10)" />
            )}
            <path
              d={ch.drArea}
              fill="color-mix(in oklab, var(--color-brand-ink) 12%, transparent)"
            />
            <path
              d={ch.dr}
              fill="none"
              stroke="var(--color-brand-ink)"
              strokeWidth={2}
              className={LINE}
            />
            <path
              d={ch.rawLine}
              fill="none"
              stroke={common ? "var(--color-need-dot)" : "var(--color-warn)"}
              strokeWidth={1.6}
              strokeDasharray="5 4"
              className={LINE}
            />
            {common && (
              <path
                d={ch.veryDryLine}
                fill="none"
                stroke="var(--color-very-dry-dot)"
                strokeWidth={1.6}
                strokeDasharray="2 3"
                className={LINE}
              />
            )}
            <path
              d={ch.base}
              fill="none"
              stroke="color-mix(in oklab, var(--color-ink-2) 25%, transparent)"
              className={LINE}
            />
          </svg>
          {ch.drTicks.map((t) => (
            <Tick
              key={t.t + t.top}
              side="left"
              top={t.top}
              className={
                t.very
                  ? "text-very-dry-fg font-bold"
                  : t.raw
                    ? common
                      ? "text-need-fg font-bold"
                      : "text-warn font-bold"
                    : ""
              }
            >
              {t.t}
            </Tick>
          ))}
          {ch.pctTicks.map((t) => (
            <Tick key={t.t} side="right" top={t.top}>
              {t.t}
            </Tick>
          ))}
          {common && (
            <>
              <LineLabel top={ch.rawTop} className="text-need-fg">
                건조 시작
              </LineLabel>
              <LineLabel top={ch.veryTop} className="text-very-dry-fg">
                매우 건조 시작
              </LineLabel>
            </>
          )}
          <Marker left={ch.sel} />
          <span
            data-testid="season-selected"
            className="text-12 bg-ink text-bg absolute -top-6 rounded-full px-1.75 py-0.5 font-bold whitespace-nowrap"
            style={{ left: ch.sel, transform: `translateX(${ch.selShift})` }}
          >
            {dayLabel(sel.date).replace(/ \(.\)$/, "")}
          </span>
        </div>
        <div className={`relative ${cross ? "h-9" : "h-4.5"}`}>
          {ch.months.map((m, i) => (
            <span
              key={m.label}
              data-testid="season-month"
              className="text-12 text-ink-2/80 border-ink-2/20 absolute top-0 border-l pl-0.5 whitespace-nowrap"
              style={{ left: m.left }}
            >
              <MonthLabel label={m.label} first={i === 0} />
              {years[i] && (
                <span data-testid="season-year" className="block font-bold">
                  {years[i]}
                </span>
              )}
            </span>
          ))}
        </div>
      </ChartHover>

      {cross && today < span!.end && (
        <p className="text-13 text-ink-2/80 m-0 leading-snug">
          {futureNote(today, span!.end)}
        </p>
      )}

      {ch.filledBand && (
        <p className="text-13 text-ink-2/80 m-0 leading-snug">
          {FILLED_COPY.seasonLegendNotice}
        </p>
      )}

      {common && (
        <p className="text-13 text-ink-2/75 -mt-1">
          ※ 작물과 관계없이 겉토양 50 cm만 본 값이에요.
          {soil?.isEstimated && ` 토양: ${soil.name} (추정값)`}
        </p>
      )}

      <div className="border-ink-2/18 flex flex-col border-t-(length:--hairline) pt-2">
        <div className="text-16 pt-1 pb-2 font-bold">
          월별 요약{" "}
          <span className="text-13 text-ink-2/75 font-normal">
            단위 톤(1,000㎡당) · 비는 mm
          </span>
        </div>
        <table className="text-16 w-full table-fixed border-collapse tabular-nums">
          <thead>
            <tr className="text-13 text-ink-2/80 border-ink-2/18 border-b-(length:--hairline) font-semibold">
              <th className="w-[24%] py-2 text-left font-semibold">월</th>
              <Th
                label={common ? "증발 수요" : "기준 증발산"}
                abbr="ETo"
                tip="evapDemand"
              />
              {!common && <Th label="작물이 쓴 물" abbr="ETc" />}
              <Th label="비" />
              {!common && <Th label="관수 필요" abbr="일수" />}
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr
                key={m.month}
                className="border-ink-2/10 border-b-(length:--hairline)"
              >
                <td className="py-2.5 font-semibold">{m.month}</td>
                <td className="pl-2 text-right">{waterNumber(m.eto)}</td>
                {!common && (
                  <td
                    className={`pl-2 text-right ${m.etc == null ? "text-14 text-gray-ink whitespace-nowrap" : ""}`}
                  >
                    {m.etc == null ? off : waterNumber(m.etc)}
                  </td>
                )}
                <td className="pl-2 text-right">{m.rain}</td>
                {!common && (
                  <td
                    className={`pl-2 text-right font-bold ${
                      m.needDays ? "text-warn" : "text-ink-2/85"
                    }`}
                  >
                    {m.needDays == null ? "—" : `${m.needDays}일`}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Legend({
  swatch,
  children,
}: {
  swatch: string;
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`flex-none ${swatch}`} />
      {children}
    </span>
  );
}

function Tick({
  side,
  top,
  className = "",
  children,
}: {
  side: "left" | "right";
  top: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`text-12 text-ink-2/75 absolute -translate-y-1/2 ${
        side === "left" ? "-left-6.5" : "-right-6.5"
      } ${className}`}
      style={{ top }}
    >
      {children}
    </span>
  );
}

/** 아래 칸 기준선 위 글자 (왼쪽 끝, 선 바로 위). 겨울철 음영 쪽이라 선과 겹치지 않는다. */
function LineLabel({
  top,
  className,
  children,
}: {
  top: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`text-12 bg-card/70 pointer-events-none absolute left-1 -translate-y-full rounded-sm px-0.5 font-bold whitespace-nowrap ${className}`}
      style={{ top }}
    >
      {children}
    </span>
  );
}

function Marker({ left }: { left: string }) {
  return (
    <div
      aria-hidden="true"
      className="bg-ink absolute -top-1 -bottom-1 -ml-px w-0.5 rounded-full"
      style={{ left }}
    />
  );
}

function Th({
  label,
  abbr,
  tip,
}: {
  label: string;
  abbr?: string;
  /** 용어 옆 ⓘ (문구 파일이 비면 그려지지 않는다). */
  tip?: HelpKey;
}) {
  return (
    <th className="py-2 pl-2 text-right align-bottom font-semibold">
      {label}
      {tip && <InfoTip k={tip} className="ml-0.5" />}
      {abbr && (
        <>
          <br />
          <span className="text-ink-2/60 font-normal">{abbr}</span>
        </>
      )}
    </th>
  );
}
