"use client";

import type { ReactNode } from "react";

import { farmTotalTons, formatNumber } from "@/domain/display";
import type { HelpKey } from "@/domain/help-copy";
import {
  type AreaUnit,
  areaLabel,
  type Bowl,
  type BowlBasis,
  bowlUnit,
  calcDateText,
  compareToSavedText,
  type FarmInput,
  SOIL_SHEET_GUIDE,
  zrText,
} from "@/domain/farm-settings";
import type { FarmDictionary } from "@/services/farm-view";

import { useTween } from "../../ui/use-tween";
import { InfoTip } from "../../ui/InfoTip";
import { CardHead } from "../CardHead";
import { setBowlBasis, useBowlBasis } from "./bowl-basis-store";
import { Chooser } from "../inline-open";
import { patchOf, rootChoices, soilChoices } from "./choices";

/** 흙을 고른 적이 없으면 칸 오른쪽에 붙는 말. */
const SOIL_UNKNOWN_SHORT = "잘 모르겠어요";

const tawKey = (v: { taw: number; raw: number } | null) =>
  v ? `${v.taw}|${v.raw}` : "none";
const mixTaw = (
  a: { taw: number; raw: number } | null,
  b: { taw: number; raw: number } | null,
  t: number,
) =>
  a && b
    ? { taw: a.taw + (b.taw - a.taw) * t, raw: a.raw + (b.raw - a.raw) * t }
    : b;

/** 그릇 높이(px): 최대 저장량에 비례해 보여 주기만 한다(130 mm 가 137px, 시안 v0.4.9 LiveBowl). */
const BOWL_MAX = 150;
const bowlHeight = (taw: number) =>
  Math.max(56, Math.min(BOWL_MAX, taw * 1.05));

/**
 * 흙과 뿌리 (이슈 #218 · #252): 늘 펼친 카드 — 물그릇 · 흙의 종류 · 뿌리 깊이 · 값 세 칸 · [모두 기본값으로].
 * **흙의 종류는 이 카드에서만** 고른다. **숫자는 DB 값 그대로**다. 무엇을 흐리게 할지는 `bowlState`(domain)가 정한다.
 */
export function SoilRootCard({
  unsaved,
  bowl,
  input,
  savedInput,
  basisInput,
  calculated,
  dictionary,
  farmAreaM2,
  locked,
  onPick,
  onReset,
}: {
  /** 흙의 종류 · 뿌리 깊이를 바꾸고 저장 전. */
  unsaved: boolean;
  bowl: Bowl;
  /** 지금 화면에서 고른 값. */
  input: FarmInput;
  /** 저장된 값(등록 전은 null) — 「지금 저장된 양토(65톤)보다 …」의 이름. */
  savedInput: FarmInput | null;
  /** 보이는 그릇 숫자의 기준 설정. 그릇 아래 설명에 쓴다. 알 수 없으면 null. */
  basisInput: FarmInput | null;
  /** 보이는 숫자의 계산 날짜. 흐리게 보일 때는 쓰지 않는다. */
  calculated: string | null;
  dictionary: FarmDictionary;
  /** "내 밭 전체" 줄의 면적. 등록 전 · 비회원은 null. */
  farmAreaM2: number | null;
  locked: boolean;
  onPick: (patch: Partial<FarmInput>) => void;
  onReset: () => void;
}) {
  const common = input.cropId === "common";
  const crop = common ? null : dictionary.crops[input.cropId];
  const soil = dictionary.soils.find((s) => s.code === input.soilCode);
  const soils = soilChoices(input, dictionary);
  const roots = crop ? rootChoices(input, crop.zrM) : [];
  const isDefault = input.soilSource === "default" && input.zrM === null;
  const value = bowl.value;
  // 그릇 높이 · 관수 시작점 선만 옮겨 그린다(0.56초, 움직임 줄이기는 바로). 숫자 글자는 처음부터 끝 값 (#238 · #245)
  const drawn = useTween(value, tawKey, mixTaw, 560) ?? value;
  const saved = bowl.preview?.saved ?? null;
  // 큰 숫자의 기준: 면적이 있는 회원은 관수 면적 기준이 기본, 비회원 · 등록 전은 1,000㎡당 (#271)
  const choice = useBowlBasis();
  const unit = bowlUnit({
    areaM2: farmAreaM2,
    areaUnit: input.areaUnit,
    choice,
  });
  // 견주는 글의 이름: 저장된 흙(뿌리 깊이도 바꿨으면 저장된 뿌리 깊이를 덧붙임). 등록 전은 「기본 조건 양토」
  const nameOfSoil = (code: string) =>
    dictionary.soils.find((s) => s.code === code)?.name ?? code;
  const savedZr = savedInput
    ? savedInput.cropId === "common"
      ? 0.5
      : (savedInput.zrM ?? dictionary.crops[savedInput.cropId]?.zrM ?? null)
    : null;
  const savedSoilName = nameOfSoil(savedInput?.soilCode ?? "loam");
  const comparedName =
    savedInput && savedInput.zrM !== input.zrM && savedZr !== null
      ? `${savedSoilName} · 뿌리 깊이 ${zrText(savedZr)}`
      : savedSoilName;

  return (
    <section
      aria-label="흙과 뿌리"
      className="rounded-card bg-card flex flex-1 flex-col gap-3.5 p-5"
    >
      <CardHead
        title="흙과 뿌리"
        unsaved={unsaved}
        aside={
          farmAreaM2 !== null && (
            <BasisToggle choice={choice} onChange={setBowlBasis} />
          )
        }
      />

      <div className="rounded-box bg-tile relative flex flex-col gap-3 p-4">
        <div
          data-testid="bowl"
          data-faded={bowl.faded ? "true" : "false"}
          className={`flex flex-col gap-3 ${bowl.faded ? "opacity-22" : ""}`}
        >
          {bowl.preview && (
            <span
              data-testid="bowl-preview-chip"
              className="bg-lime/30 text-brand-ink text-12 fz-cap flex items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 font-bold"
            >
              <span
                aria-hidden="true"
                className="bg-brand-ink motion-safe:animate-kc-blink size-1.75 rounded-full"
              />
              저장 전 미리보기
            </span>
          )}
          <div className="flex min-h-38 items-end gap-4">
            <div className="relative flex-none">
              {saved && (
                // 바꾸기 전(저장된) 그릇 — 회색 점선
                <div
                  aria-hidden="true"
                  data-testid="bowl-ghost"
                  className="border-ink-2/50 absolute bottom-0 left-0 w-21 rounded-b-[18px] border-2 border-t-0 border-dashed"
                  style={{ height: bowlHeight(saved.taw) }}
                />
              )}
              <div
                aria-hidden="true"
                className="border-ink-2/45 relative w-21 overflow-hidden rounded-b-[18px] border-2 border-t-0 bg-[linear-gradient(to_bottom,rgb(0_122_255/0.18),rgb(0_122_255/0.42))]"
                style={{
                  height: drawn ? bowlHeight(drawn.taw) : BOWL_MAX,
                }}
              >
                {drawn && drawn.taw > 0 && (
                  <span
                    className="border-warn absolute inset-x-0 border-t-3 border-dashed"
                    style={{ top: `${(drawn.raw / drawn.taw) * 100}%` }}
                  />
                )}
              </div>
            </div>
            {value && (
              <div className="flex min-w-0 flex-1 flex-col gap-1 self-center">
                <span className="text-14 text-ink-2/85">
                  토양수분 최대 저장량 ({unit.label})
                </span>
                <b data-testid="bowl-taw" className="text-24 tabular-nums">
                  {unit.tons(value.taw)}
                </b>
                {saved && (
                  <span
                    data-testid="bowl-saved"
                    className="text-14 text-ink-2/85"
                  >
                    {compareToSavedText(
                      comparedName,
                      saved.taw,
                      value.taw,
                      savedInput ? undefined : "기본 조건",
                      unit.tons,
                    )}
                  </span>
                )}
                {!unit.farm && (
                  <FarmTotal
                    mm={value.taw}
                    area={farmAreaM2}
                    unit={input.areaUnit}
                  />
                )}
                <b className="text-17 text-warn mt-1.5">
                  관수 시작점
                  <span className="text-13 font-normal">
                    {" "}
                    ({unit.label})
                  </span>{" "}
                  {unit.tons(value.raw)}
                </b>
                {!unit.farm && (
                  <FarmTotal
                    mm={value.raw}
                    area={farmAreaM2}
                    unit={input.areaUnit}
                  />
                )}
                <span className="text-14 text-ink-2/85">
                  여기까지 마르면 물을 주세요
                </span>
              </div>
            )}
          </div>
          <p className="text-14 text-ink-2/85 m-0 leading-snug">
            {bowl.preview
              ? // 미리보기 숫자를 그날 계산한 값처럼 보이지 않게 (프로젝트 규칙 6)
                "저장하면 이 흙 · 뿌리 깊이로 다시 계산해요."
              : value &&
                basisInput && (
                  <BasisLine
                    input={basisInput}
                    dictionary={dictionary}
                    base={bowl.basis === "base"}
                    table={bowl.basis === "table"}
                    calculated={bowl.faded ? undefined : calculated}
                  />
                )}
          </p>
        </div>
        {bowl.pill && (
          <span className="bg-card shadow-panel text-16 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[22px] px-4 py-2.5 text-center font-bold whitespace-pre">
            {bowl.pill}
          </span>
        )}
      </div>

      <Choice
        label="흙의 종류"
        tip="soilType"
        changed={input.soilSource !== "default"}
      >
        <Chooser
          name="흙의 종류"
          value={soil?.name ?? input.soilCode}
          right={
            input.soilSource === "default" ? SOIL_UNKNOWN_SHORT : undefined
          }
          guide={SOIL_SHEET_GUIDE}
          disabled={locked}
          options={soils}
          onPick={(key) => onPick(patchOf(soils, key))}
        />
      </Choice>
      {crop && (
        <Choice label="뿌리 깊이" tip="rootDepth" changed={input.zrM !== null}>
          <Chooser
            name="뿌리 깊이"
            value={zrText(input.zrM ?? crop.zrM)}
            right={input.zrM === null ? "작물 기본" : undefined}
            guide="작물이 수분을 흡수하는 뿌리 깊이"
            disabled={locked}
            options={roots}
            onPick={(key) => onPick(patchOf(roots, key))}
          />
        </Choice>
      )}
      <dl className="m-0 flex flex-wrap gap-2">
        <Value
          label="최대 수분 보유량 (포장용수량)"
          tip="fieldCapacity"
          value={
            soil ? `${formatNumber(Math.round(soil.fc * 1000) / 10)}%` : "—"
          }
        />
        <Value
          label="건조 한계선 (위조점)"
          tip="wiltingPoint"
          value={
            soil ? `${formatNumber(Math.round(soil.wp * 1000) / 10)}%` : "—"
          }
        />
        {crop && (
          <Value
            label="건조 허용 비율"
            note="유효 수분 중 관수 시작 기준 비율"
            value={crop.p.toFixed(2)}
          />
        )}
      </dl>
      {common && (
        <p className="text-14 text-ink-2/85 m-0">
          작물 공통은 뿌리 깊이 0.5 m 로 계산해요
        </p>
      )}
      <button
        type="button"
        onClick={onReset}
        disabled={locked || isDefault}
        className="text-16 text-brand-ink fh-44 mt-auto cursor-pointer self-start font-bold disabled:cursor-default disabled:opacity-45"
      >
        모두 기본값으로
      </button>
    </section>
  );
}

/** 「관수 면적 기준 / 1,000㎡ 기준」 — 카드 제목 줄의 작은 두 칸 (이슈 #271). 고른 값은 이 기기에만 남는다. */
function BasisToggle({
  choice,
  onChange,
}: {
  choice: BowlBasis;
  onChange: (basis: BowlBasis) => void;
}) {
  return (
    <div
      role="group"
      aria-label="물 양 기준"
      className="bg-fill/14 flex gap-0.5 rounded-[12px] p-0.5"
    >
      {(
        [
          ["farm", "관수 면적 기준"],
          ["unit", "1,000㎡ 기준"],
        ] as const
      ).map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={choice === id}
          onClick={() => onChange(id)}
          className={`hit-44 text-13 fz-cap min-h-8 cursor-pointer rounded-[10px] px-2.5 font-bold whitespace-nowrap ${
            choice === id ? "bg-seg text-ink shadow-segment" : "text-ink-2/80"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** 「내 밭 전체 (10,000평) 3,438톤」 — 면적은 고른 단위의 정수 · 쉼표 (#271), 톤은 저장된 ㎡ 로 곱한 그대로. */
function FarmTotal({
  mm,
  area,
  unit,
}: {
  mm: number;
  area: number | null;
  unit: AreaUnit;
}) {
  const total = farmTotalTons(mm, area);
  if (!total || area === null) return null;
  return (
    <span className="text-14 text-ink-2/80">
      내 밭 전체 ({areaLabel(area, unit)}) {total}
    </span>
  );
}

function BasisLine({
  input,
  dictionary,
  base,
  table,
  calculated,
}: {
  input: FarmInput;
  dictionary: FarmDictionary;
  base: boolean;
  /** 내 농장 값이 없어 저장된 조합의 값 표 값을 보이는 중 (#271). */
  table: boolean;
  /** `undefined` = 날짜를 붙이지 않는다(흐림), `null` = 날짜를 모른다. */
  calculated: string | null | undefined;
}) {
  const soil = dictionary.soils.find((s) => s.code === input.soilCode)?.name;
  const crop =
    input.cropId === "common" ? null : dictionary.crops[input.cropId];
  const parts = [
    soil,
    crop && `뿌리 깊이 ${zrText(input.zrM ?? crop.zrM)}`,
    input.cropId === "common" && `뿌리 깊이 ${zrText(0.5)}`,
    base && crop && `${crop.name} 기본값`,
  ].filter(Boolean);
  const basis = `${parts.join(" · ")} 기준`;
  if (table) {
    // 작물 공통은 내 농장 계산을 하지 않아 영영 바뀌지 않는다 — 뒷문장은 작물이 있는 농장만
    return (
      <>
        {`${basis} · 물그릇 값 표예요.`}
        {input.cropId !== "common" &&
          " 내 농장 계산이 끝나면 그 값으로 바뀌어요."}
      </>
    );
  }
  return (
    <>
      {calculated === undefined
        ? `${basis}이에요.`
        : `${basis} · ${calcDateText(calculated)}.`}
    </>
  );
}

/** 고르는 칸 하나: 이름 + 「바꿈 · 기본」(작물 · 흙 기본값에서 바꿨는지) + 칸. */
function Choice({
  label,
  tip,
  changed,
  children,
}: {
  label: string;
  /** 용어 옆 ⓘ (문구 파일이 비면 그려지지 않는다, #274). */
  tip?: HelpKey;
  changed: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span className="text-16 font-bold">{label}</span>
        {tip && <InfoTip k={tip} />}
        <span
          className={`fz-cap text-12 rounded-full px-2 py-0.5 font-bold whitespace-nowrap ${
            changed ? "bg-lime/30 text-brand-ink" : "bg-fill/14 text-gray-ink"
          }`}
        >
          {changed ? "바꿈" : "기본"}
        </span>
      </div>
      {children}
    </div>
  );
}

/** 읽기만 하는 값 한 칸 — DB 값 그대로. */
function Value({
  label,
  note,
  value,
  tip,
}: {
  label: string;
  note?: string;
  value: string;
  /** 용어 옆 ⓘ (문구 파일이 비면 그려지지 않는다, #274). */
  tip?: HelpKey;
}) {
  return (
    <div className="rounded-row bg-tile flex min-w-26 flex-1 basis-0 flex-col gap-0.5 px-3 py-2.5">
      <dt className="flex flex-col gap-0.5">
        <span className="text-13 text-ink-2/85 leading-snug">
          {label}
          {tip && <InfoTip k={tip} className="ml-0.5" />}
        </span>
        {note && (
          <span className="text-12 text-ink-2/75 leading-snug">{note}</span>
        )}
      </dt>
      <dd className="text-17 text-gray-ink m-0 mt-auto tabular-nums">
        {value}
      </dd>
    </div>
  );
}
