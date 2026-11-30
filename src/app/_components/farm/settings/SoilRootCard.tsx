"use client";

import { PROGRESS_RUNNING } from "@/domain/calc-progress";
import {
  farmTotalTons,
  formatNumber,
  WATER_BASIS,
  waterTons,
} from "@/domain/display";
import {
  type Bowl,
  calcDateText,
  type FarmInput,
  zrText,
} from "@/domain/farm-settings";
import type { FarmDictionary } from "@/services/farm-view";

import { Icon } from "../../ui/Icon";
import { useTween } from "../../ui/use-tween";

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

/** 그릇 높이(px): 최대 저장량에 비례해 보여 주기만 한다(130 mm 가 234px). */
const bowlHeight = (taw: number) => Math.max(72, Math.min(236, taw * 1.8));

/**
 * 흙과 뿌리 (이슈 #218): 접힌 줄 → 펼치면 물그릇 + 값 다섯 줄 + [모두 기본값으로].
 * **숫자는 DB 값 그대로**다. 무엇을 흐리게 할지는 `bowlState`(domain)가 정한다.
 */
export function SoilRootCard({
  open,
  onToggle,
  bowl,
  input,
  basisInput,
  calculated,
  dictionary,
  farmAreaM2,
  locked,
  pending,
  onPickSoil,
  onPickRoot,
  onReset,
}: {
  open: boolean;
  onToggle: () => void;
  bowl: Bowl;
  /** 지금 화면에서 고른 값. */
  input: FarmInput;
  /** 보이는 그릇 숫자의 기준 설정. 그릇 아래 설명에 쓴다. 알 수 없으면 null. */
  basisInput: FarmInput | null;
  /** 보이는 숫자의 계산 날짜. 흐리게 보일 때는 쓰지 않는다. */
  calculated: string | null;
  dictionary: FarmDictionary;
  /** "내 밭 전체" 줄의 면적. 등록 전 · 비회원은 null. */
  farmAreaM2: number | null;
  locked: boolean;
  /** 계산 반영 중. 접혀 있으면 알약이 안 보이므로 제목 아래 줄에서 알린다 (이슈 #230). */
  pending: boolean;
  onPickSoil: () => void;
  onPickRoot: () => void;
  onReset: () => void;
}) {
  const common = input.cropId === "common";
  const crop = common ? null : dictionary.crops[input.cropId];
  const soil = dictionary.soils.find((s) => s.code === input.soilCode);
  const isDefault = input.soilSource === "default" && input.zrM === null;
  const value = bowl.value;
  // 그릇 높이 · 관수 시작점 선만 옮겨 그린다(0.56초, 움직임 줄이기는 바로). 숫자 글자는 처음부터 끝 값 (#238 · #245)
  const drawn = useTween(value, tawKey, mixTaw, 560) ?? value;
  const saved = bowl.preview?.saved ?? null;
  const diff = saved && value ? value.taw - saved.taw : 0;

  return (
    <section
      aria-label="흙과 뿌리"
      className="rounded-card bg-card px-5 py-1.5"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-15 w-full cursor-pointer items-center gap-2.5 py-2 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-17 font-bold">흙과 뿌리</span>
          <span data-testid="bowl-subtitle" className="text-14 text-ink-2/80">
            {pending && !open
              ? PROGRESS_RUNNING
              : "토양수분 최대 저장량 (1,000㎡당)"}
          </span>
        </span>
        {!open && (
          <span
            data-testid="bowl-summary"
            className={`text-17 flex-none tabular-nums ${bowl.faded ? "opacity-45" : ""}`}
          >
            {value ? waterTons(value.taw) : "—"}
          </span>
        )}
        <Icon
          name="chevronDown"
          size={18}
          className={`flex-none ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="flex flex-col gap-1 pb-3">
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
              <div className="flex min-h-59 items-end gap-4">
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
                    style={{ height: drawn ? bowlHeight(drawn.taw) : 236 }}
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
                      토양수분 최대 저장량
                    </span>
                    <b data-testid="bowl-taw" className="text-24 tabular-nums">
                      {waterTons(value.taw)}
                    </b>
                    {saved && (
                      <span
                        data-testid="bowl-saved"
                        className="text-14 text-ink-2/85"
                      >
                        저장된 값 {waterTons(saved.taw)}
                        {diff !== 0 &&
                          ` · ${diff > 0 ? "+" : "−"}${waterTons(Math.abs(diff))}`}
                      </span>
                    )}
                    <FarmTotal mm={value.taw} area={farmAreaM2} />
                    <b className="text-17 text-warn mt-3">
                      관수 시작점 {waterTons(value.raw)}
                    </b>
                    <FarmTotal mm={value.raw} area={farmAreaM2} />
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
                        calculated={bowl.faded ? undefined : calculated}
                      />
                    )}{" "}
                {WATER_BASIS}
              </p>
            </div>
            {bowl.pill && (
              <span className="bg-card shadow-panel text-16 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[22px] px-4 py-2.5 text-center font-bold whitespace-pre">
                {bowl.pill}
              </span>
            )}
          </div>

          <dl className="m-0 flex flex-col">
            <Line
              label="흙의 종류"
              changed={input.soilSource !== "default"}
              onClick={locked ? undefined : onPickSoil}
              value={soil?.name ?? input.soilCode}
            />
            {crop && (
              <Line
                label="뿌리 깊이"
                changed={input.zrM !== null}
                onClick={locked ? undefined : onPickRoot}
                value={zrText(input.zrM ?? crop.zrM)}
              />
            )}
            <Line
              label="최대 수분 보유량 (포장용수량)"
              readOnly
              value={
                soil ? `${formatNumber(Math.round(soil.fc * 1000) / 10)}%` : "—"
              }
            />
            <Line
              label="건조 한계선 (위조점)"
              readOnly
              value={
                soil ? `${formatNumber(Math.round(soil.wp * 1000) / 10)}%` : "—"
              }
            />
            {crop && (
              <Line
                label="건조 허용 비율"
                note="유효 수분 중 관수 시작 기준 비율"
                readOnly
                value={crop.p.toFixed(2)}
              />
            )}
          </dl>
          {common && (
            <p className="text-14 text-ink-2/85 m-0 pt-2">
              작물 공통은 뿌리 깊이 0.5 m 로 계산해요
            </p>
          )}
          <button
            type="button"
            onClick={onReset}
            disabled={locked || isDefault}
            className="text-16 text-brand-ink fh-44 cursor-pointer self-start font-bold disabled:cursor-default disabled:opacity-45"
          >
            모두 기본값으로
          </button>
        </div>
      )}
    </section>
  );
}

function FarmTotal({ mm, area }: { mm: number; area: number | null }) {
  const total = farmTotalTons(mm, area);
  if (!total || area === null) return null;
  return (
    <span className="text-14 text-ink-2/80">
      내 밭 전체 ({formatNumber(Math.round(area * 100) / 100)}㎡) {total}
    </span>
  );
}

function BasisLine({
  input,
  dictionary,
  base,
  calculated,
}: {
  input: FarmInput;
  dictionary: FarmDictionary;
  base: boolean;
  /** `undefined` = 날짜를 붙이지 않는다(흐림), `null` = 날짜를 모른다. */
  calculated: string | null | undefined;
}) {
  const soil = dictionary.soils.find((s) => s.code === input.soilCode)?.name;
  const crop =
    input.cropId === "common" ? null : dictionary.crops[input.cropId];
  const parts = [
    soil,
    crop && `뿌리 깊이 ${zrText(input.zrM ?? crop.zrM)}`,
    base && crop && `${crop.name} 기본값`,
  ].filter(Boolean);
  const basis = `${parts.join(" · ")} 기준`;
  return (
    <>
      {calculated === undefined
        ? `${basis}이에요.`
        : `${basis} · ${calcDateText(calculated)}.`}
    </>
  );
}

function Line({
  label,
  note,
  value,
  changed = false,
  readOnly = false,
  onClick,
}: {
  label: string;
  note?: string;
  value: string;
  changed?: boolean;
  readOnly?: boolean;
  onClick?: () => void;
}) {
  return (
    <div className="border-ink-2/15 flex min-h-13 flex-wrap items-center gap-x-2 border-b-(length:--hairline) py-2">
      <dt className="flex min-w-0 flex-1 flex-col">
        <span className="text-16">{label}</span>
        {note && <span className="text-13 text-ink-2/80">{note}</span>}
      </dt>
      <dd className="m-0 flex items-center gap-2">
        {onClick ? (
          <button
            type="button"
            aria-label={`${label} 고르기: ${value}`}
            onClick={onClick}
            className="text-17 fh-44 flex cursor-pointer items-center gap-1 font-bold"
          >
            {value}
            <Icon name="chevronDown" size={16} />
          </button>
        ) : (
          <span
            className={`text-17 tabular-nums ${readOnly ? "text-gray-ink" : "font-bold"}`}
          >
            {value}
          </span>
        )}
        <span
          className={`fz-cap text-12 rounded-full px-2 py-0.5 font-bold whitespace-nowrap ${
            changed ? "bg-lime/30 text-brand-ink" : "bg-fill/14 text-gray-ink"
          }`}
        >
          {changed ? "바꿈" : "기본"}
        </span>
      </dd>
    </div>
  );
}
