"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import {
  areaText,
  type AreaUnit,
  bowlState,
  buildUpdates,
  DEFAULT_FARM_NAME,
  distanceText,
  type FarmInput,
  FURROW_HINT,
  nearestFarmStations,
  parseArea,
  pyeongToM2,
  SOIL_UNKNOWN_LABEL,
  validateFarmInput,
} from "@/domain/farm-settings";
import { consentHref } from "@/domain/consent";
import {
  FARM_STATIONS,
  type FarmSettingsView,
  monthDayText,
} from "@/services/farm-view";

import { useSheet } from "../../shell/sheet-context";
import { Icon } from "../../ui/Icon";
import { showToast } from "../../ui/Toast";
import { AddressField } from "./AddressField";
import {
  IrrigationSheet,
  RootDepthSheet,
  SeasonSheet,
  SoilSheet,
  StationSheet,
} from "./sheets";
import { SoilRootCard } from "./SoilRootCard";

type SheetName = "station" | "season" | "soil" | "irrigation" | "root";

const SAVE_ERROR: Record<number, string> = {
  401: "로그인이 풀렸어요. 다시 로그인해 주세요.",
  403: "약관에 동의해야 저장할 수 있어요.",
  409: "다른 곳에서 먼저 저장했어요. 새로 고침해 주세요.",
  422: "저장할 수 없는 값이 있어요. 고른 값을 확인해 주세요.",
  400: "저장할 수 없는 값이 있어요. 고른 값을 확인해 주세요.",
};
const SAVE_FAILED = "저장하지 못했어요. 잠시 뒤 다시 해 주세요.";

/** 비교 · 저장에 쓰는 모양: 농장 이름이 비면 "내 농장". */
const named = (i: FarmInput): FarmInput => ({
  ...i,
  name: i.name.trim() || DEFAULT_FARM_NAME,
});

/** 농장 등록 · 농장 설정 화면 (이슈 #218, 결정 0078). 휴대폰 먼저. 값은 저장만 하고 계산은 DB · croplib-dp 가 한다. */
export function FarmSettingsScreen({
  view,
  from,
}: {
  view: FarmSettingsView;
  /** 저장하면 돌아갈 곳(농장 설정을 연 화면, 이 사이트 안 주소). */
  from: string;
}) {
  const { mode, dictionary, saved } = view;
  const locked = mode === "preview" || mode === "consent";
  const router = useRouter();
  const [input, setInput] = useState<FarmInput>(view.draft);
  const [areaDraft, setAreaDraft] = useState(
    view.draft.areaM2 > 0
      ? areaText(view.draft.areaM2, view.draft.areaUnit)
      : "",
  );
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patch = (p: Partial<FarmInput>) => {
    setError(null);
    setInput((i) => ({ ...i, ...p }));
  };
  const pick = (p: Partial<FarmInput>) => {
    patch(p);
    setSheet(null);
  };
  const sheetProps = { input, onPick: pick, onClose: () => setSheet(null) };

  const typeArea = (text: string, unit: AreaUnit = input.areaUnit) => {
    setAreaDraft(text);
    const n = parseArea(text);
    patch({
      areaM2: n === null ? 0 : unit === "m2" ? n : pyeongToM2(n),
    });
  };
  // 단위만 바꾸면 저장할 m² 는 그대로, 보이는 글자만 바뀐다
  const changeUnit = (unit: AreaUnit) => {
    patch({ areaUnit: unit });
    if (input.areaM2 > 0) setAreaDraft(areaText(input.areaM2, unit));
  };

  const station = FARM_STATIONS.find((s) => String(s.id) === input.stnId);
  const km =
    station && input.lat !== null && input.lon !== null
      ? nearestFarmStations(input.lat, input.lon, [station])[0]?.km
      : undefined;
  const season = dictionary.seasons.find(
    (s) => s.seasonTypeId === input.seasonTypeId,
  );
  const cropLabel =
    input.cropId === ""
      ? "골라 주세요"
      : input.cropId === "common"
        ? "그 밖의 작물 (작물 공통)"
        : (season?.name ??
          dictionary.crops[input.cropId]?.name ??
          input.cropId);
  const soilName = dictionary.soils.find(
    (s) => s.code === input.soilCode,
  )?.name;
  const method = dictionary.methods.find(
    (m) => m.code === input.irrigationMethod,
  );
  const cropZr = dictionary.crops[input.cropId]?.zrM;

  const cropSame =
    saved?.cropId === input.cropId &&
    saved?.seasonTypeId === input.seasonTypeId;
  const soilOrRootDirty =
    saved !== null &&
    (!cropSame || saved.soilCode !== input.soilCode || saved.zrM !== input.zrM);
  const bowl = bowlState({
    registered: saved !== null,
    isCommon: input.cropId === "common",
    soilCode: input.soilCode,
    zrM: input.zrM,
    soilOrRootDirty,
    calcPending: view.calcPending,
    farmValue: view.farmValue,
    baseValue: dictionary.base[`${input.stnId}|${input.seasonTypeId}`] ?? null,
  });

  // 그릇 아래 설명은 **보이는 숫자의 기준**을 말한다: 기본 조건 값이면 양토 · 작물 기본, 저장 전이면 저장된 값,
  // 계산 반영 중이면(어느 설정의 숫자인지 알 수 없어) 말하지 않는다
  const basisInput: FarmInput | null =
    bowl.basis === "base"
      ? { ...input, soilCode: "loam", zrM: null }
      : view.calcPending
        ? null
        : soilOrRootDirty
          ? saved
          : input;

  const complete = validateFarmInput(named(input)).ok;
  const changed =
    saved === null ||
    buildUpdates(saved, named(input), { startMmdd: null }).length > 0;
  const canSave = !locked && complete && changed && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/auth/farm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(named(input)),
      });
      if (res.status === 204) {
        showToast(saved ? "저장했어요" : "농장을 등록했어요");
        router.push(from);
        router.refresh();
        return;
      }
      setError(SAVE_ERROR[res.status] ?? SAVE_FAILED);
    } catch {
      setError(SAVE_FAILED);
    }
    setSaving(false);
  };

  const startText = cropSame ? monthDayText(view.startMmdd) : null;
  const required = mode === "register";

  return (
    <div className="desktop:max-w-150 mx-auto flex w-full flex-col gap-3">
      <h1 className="text-24 m-0 pt-1 font-bold">
        {mode === "register" ? "농장 등록" : "농장 설정"}
      </h1>
      {locked && <GuestCard view={view} />}
      {mode === "register" && (
        <p className="text-16 text-ink-2/88 m-0">
          내 농장을 등록하면 내 밭에 맞춰 물 판정을 해요.
        </p>
      )}

      {/* 잠긴 미리보기: fieldset disabled 로 안의 칸 · 버튼을 모두 누를 수 없게 한다 */}
      <fieldset
        disabled={locked}
        className={`m-0 flex min-w-0 flex-col gap-3 border-0 p-0 ${locked ? "opacity-55" : ""}`}
      >
        <div className="rounded-card bg-card flex flex-col gap-5 p-5">
          <Field label="주소" required={required}>
            {locked ? (
              <Box>주소를 찾으면 가까운 지점이 연결돼요</Box>
            ) : (
              <AddressField
                address={input.address}
                stations={FARM_STATIONS}
                onChange={patch}
              />
            )}
            <div className="text-14 text-ink-2/85 flex flex-wrap items-center gap-x-2">
              <span data-testid="farm-station">
                {station
                  ? `${km === undefined ? "관측 지점" : "가까운 관측 지점"} · ${station.name} ${station.id}${km === undefined ? "" : ` (${distanceText(km)})`}`
                  : "관측 지점을 골라 주세요"}
              </span>
              {!locked && (
                <button
                  type="button"
                  onClick={() => setSheet("station")}
                  className="text-brand-ink fh-44 cursor-pointer font-bold"
                >
                  {station ? "지점 바꾸기" : "지점 고르기"}
                </button>
              )}
            </div>
          </Field>

          <Field label="작목 · 작형" required={required}>
            <PickButton
              name="작목 · 작형"
              value={cropLabel}
              onClick={() => setSheet("season")}
            />
            {mode === "register" ? (
              <Hint>
                작기 시작일은 작형 기본값으로 시작해요. 등록한 뒤 작물 설정에서
                바꿀 수 있어요.
              </Hint>
            ) : (
              startText && (
                <Hint>
                  작기 시작일 {startText} · 작물 설정에서 바꿔요 (준비 중)
                </Hint>
              )
            )}
          </Field>

          <Field label="관수 면적" required={required}>
            <div className="flex gap-2">
              <input
                aria-label="관수 면적"
                inputMode="decimal"
                value={areaDraft}
                onChange={(e) => typeArea(e.target.value)}
                placeholder="1,000"
                className="rounded-row bg-tile text-17 fh-52 min-w-0 flex-1 px-3.5"
              />
              <div
                role="group"
                aria-label="면적 단위"
                className="bg-fill/14 fh-52 flex flex-none gap-0.5 rounded-[14px] p-0.75"
              >
                {(["m2", "pyeong"] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={input.areaUnit === unit}
                    onClick={() => changeUnit(unit)}
                    className={`text-16 min-w-13 cursor-pointer rounded-[11px] px-3 font-bold ${
                      input.areaUnit === unit
                        ? "bg-seg text-ink shadow-segment"
                        : "text-ink-2/80"
                    }`}
                  >
                    {unit === "m2" ? "m²" : "평"}
                  </button>
                ))}
              </div>
            </div>
          </Field>

          <hr className="border-ink-2/15 m-0 border-0 border-t-(length:--hairline)" />

          <Field label="흙의 종류">
            <PickButton
              name="흙의 종류"
              value={
                input.soilSource === "default"
                  ? SOIL_UNKNOWN_LABEL
                  : (soilName ?? input.soilCode)
              }
              onClick={() => setSheet("soil")}
            />
          </Field>

          <Field label="관수 방법">
            <PickButton
              name="관수 방법"
              value={method?.name ?? input.irrigationMethod}
              onClick={() => setSheet("irrigation")}
            />
            {input.irrigationMethod === "furrow" && <Hint>{FURROW_HINT}</Hint>}
          </Field>

          <label className="flex flex-col gap-1.5">
            <span className="text-15 text-ink-2/85 font-bold">
              농장 이름 (안 써도 돼요)
            </span>
            <input
              value={input.name === DEFAULT_FARM_NAME ? "" : input.name}
              maxLength={100}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="예: 윗밭 사과"
              className="rounded-row bg-tile text-16 fh-44 px-3.5"
            />
          </label>
        </div>
      </fieldset>

      {/* 흙과 뿌리는 잠긴 미리보기에서도 펼쳐 볼 수 있다. 값 고르기만 잠근다 */}
      <div className={locked ? "opacity-55" : ""}>
        <SoilRootCard
          open={open}
          onToggle={() => setOpen((o) => !o)}
          bowl={bowl}
          input={input}
          basisInput={basisInput}
          calculated={
            bowl.basis === "base"
              ? (dictionary.baseCalculated[input.stnId] ?? null)
              : view.farmCalculated
          }
          dictionary={dictionary}
          farmAreaM2={saved && input.areaM2 > 0 ? input.areaM2 : null}
          locked={locked}
          onPickSoil={() => setSheet("soil")}
          onPickRoot={() => setSheet("root")}
          onReset={() =>
            patch({ soilCode: "loam", soilSource: "default", zrM: null })
          }
        />
      </div>

      {!locked && (
        <>
          {mode === "register" && !complete && (
            <p className="text-14 text-ink-2/80 m-0 px-1">
              주소 · 작목·작형 · 관수 면적과 관측 지점을 채우면 등록할 수
              있어요.
            </p>
          )}
          <p role="alert" className="text-15 text-warn m-0 px-1 empty:hidden">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canSave}
            className="bg-brand-ink text-card text-18 fh-56 w-full cursor-pointer rounded-full font-bold disabled:cursor-default disabled:opacity-45"
          >
            {mode === "register" ? "농장 등록" : "저장"}
          </button>
        </>
      )}

      {sheet === "station" && (
        <StationSheet {...sheetProps} stations={FARM_STATIONS} />
      )}
      {sheet === "season" && (
        <SeasonSheet {...sheetProps} dictionary={dictionary} />
      )}
      {sheet === "soil" && (
        <SoilSheet {...sheetProps} dictionary={dictionary} />
      )}
      {sheet === "irrigation" && (
        <IrrigationSheet {...sheetProps} dictionary={dictionary} />
      )}
      {sheet === "root" && cropZr !== undefined && (
        <RootDepthSheet {...sheetProps} cropZr={cropZr} />
      )}
    </div>
  );
}

function GuestCard({ view }: { view: FarmSettingsView }) {
  const { open } = useSheet();
  const button =
    "bg-brand-ink text-card text-16 fh-44 flex cursor-pointer items-center self-start rounded-full px-5 font-bold";
  return (
    <section
      aria-label="로그인 안내"
      className="rounded-card bg-lime/12 ring-lime/50 flex flex-col gap-2.5 p-4 ring-1 ring-inset"
    >
      <div className="flex gap-2.5">
        <Icon name="lock" size={20} className="mt-0.5 flex-none" />
        <div className="flex flex-col gap-0.5">
          <b className="text-17 leading-snug">
            {view.mode === "consent"
              ? "약관에 동의하면 내 밭에 맞춰 바꿀 수 있어요"
              : "로그인하면 내 밭에 맞춰 바꿀 수 있어요"}
          </b>
          <span className="text-14 text-ink-2/85">{view.guestNote}</span>
        </div>
      </div>
      {view.mode === "consent" ? (
        <Link href={consentHref("/farm/settings")} className={button}>
          동의하러 가기
        </Link>
      ) : (
        <button type="button" onClick={() => open("login")} className={button}>
          로그인
        </button>
      )}
    </section>
  );
}

function Field({
  label,
  required = false,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span className="text-16 font-bold">{label}</span>
        {required && (
          <span className="fz-cap bg-lime/30 text-12 text-brand-ink rounded-full px-2 py-0.5 font-bold">
            필수
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

const Box = ({ children }: { children: ReactNode }) => (
  <div className="rounded-row bg-tile text-16 text-ink-2/70 flex min-h-13 items-center px-3.5">
    {children}
  </div>
);

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-14 text-ink-2/80 m-0 leading-snug">{children}</p>
);

function PickButton({
  name,
  value,
  onClick,
}: {
  name: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${name} 고르기: ${value}`}
      onClick={onClick}
      className="rounded-row bg-tile text-17 flex min-h-13 w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left disabled:cursor-default"
    >
      <span className="min-w-0 flex-1">{value}</span>
      <Icon name="chevronDown" size={18} className="flex-none" />
    </button>
  );
}
