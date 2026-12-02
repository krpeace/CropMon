"use client";

import {
  type ChangeEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  areaText,
  type AreaUnit,
  bowlKey,
  bowlState,
  buildUpdates,
  DEFAULT_FARM_NAME,
  distanceText,
  type FarmInput,
  FURROW_HINT,
  formatAreaDraft,
  IRRIGATION_FOOTNOTE,
  missingFarmItems,
  nearestFarmStations,
  parseArea,
  pyeongToM2,
  stationFarWarning,
  validateFarmInput,
} from "@/domain/farm-settings";
import type { HelpKey } from "@/domain/help-copy";
import { cardDirty, farmItems, seasonChanged } from "@/domain/my-farm-settings";
import { FARM_STATIONS, type FarmSettingsView } from "@/services/farm-view";

import { refreshFarmContext } from "../../shell/farm-context-store";
import { InfoTip } from "../../ui/InfoTip";
import { CardHead } from "../CardHead";
import { GuestCard } from "../GuestCard";
import { Chooser } from "../inline-open";
import { AddressField } from "./AddressField";
import {
  cropChoices,
  efficiencyText,
  irrigationChoices,
  patchOf,
} from "./choices";
import { StationSheet } from "./sheets";
import { SoilRootCard } from "./SoilRootCard";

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

/** 저장 바가 아는 밭 · 흙의 상태 (이슈 #235). */
export type FieldReport = {
  items: string[];
  seasonChanged: boolean;
  /** 저장할 수 있다(잠기지 않음 · 칸이 다 참 · 바뀐 것이 있음). */
  ready: boolean;
};

export type PanelHandle = {
  submit: () => Promise<"ok" | "failed">;
  /** 저장 전 값으로 되돌린다 (PC 저장 바의 [되돌리기], #236). */
  revert: () => void;
};

/**
 * 「내 농장 설정」의 **밭 · 흙** 칸 (이슈 #218 · #235, 결정 0078 · 0083). 휴대폰 먼저. 값은 저장만 하고 계산은 DB · croplib-dp 가 한다.
 * 저장 단추는 화면 아래 저장 바 하나다 — 바뀐 곳은 `onReport` 로 알리고, 저장 바가 `handleRef.submit()` 을 부른다.
 */
export function FieldPanel({
  view,
  onReport,
  handleRef,
}: {
  view: FarmSettingsView;
  onReport: (report: FieldReport) => void;
  handleRef: Ref<PanelHandle>;
}) {
  const { mode, dictionary, saved } = view;
  const locked = mode === "preview" || mode === "consent";
  const [input, setInput] = useState<FarmInput>(view.draft);
  const [areaDraft, setAreaDraft] = useState(
    view.draft.areaM2 > 0
      ? areaText(view.draft.areaM2, view.draft.areaUnit)
      : "",
  );
  const [stationOpen, setStationOpen] = useState(false);
  const areaRef = useRef<HTMLInputElement>(null);
  const caretAt = useRef<number | null>(null);
  const [, setCaretTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const patch = (p: Partial<FarmInput>) => {
    setError(null);
    setInput((i) => ({ ...i, ...p }));
  };
  const pick = (p: Partial<FarmInput>) => {
    // 작물 공통은 뿌리 깊이를 고르지 않는다 — 빈칸으로 저장 (DB 검사 · 물그릇 표는 0.5 m 줄만, #238)
    patch(p.cropId === "common" ? { ...p, zrM: null } : p);
    setStationOpen(false);
  };

  const typeArea = (text: string, unit: AreaUnit = input.areaUnit) => {
    setAreaDraft(text);
    const n = parseArea(text);
    patch({
      areaM2: n === null ? 0 : unit === "m2" ? n : pyeongToM2(n),
    });
  };
  // 입력하는 동안 천 단위 쉼표 (#271). 커서는 쉼표를 뺀 숫자 위치로 되돌려 놓는다
  const onAreaChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = formatAreaDraft(
      e.target.value,
      e.target.selectionStart ?? e.target.value.length,
      areaDraft,
    );
    typeArea(next.text);
    caretAt.current = next.caret;
    setCaretTick((n) => n + 1); // 글자가 그대로여도 다시 그려 커서를 되돌린다
  };
  // 그린 직후 · 그리기 전에 커서를 제자리로 (빨리 눌러도 어긋나지 않게 동기로)
  useLayoutEffect(() => {
    const at = caretAt.current;
    if (at === null) return;
    caretAt.current = null;
    areaRef.current?.setSelectionRange(at, at);
  });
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
  const farWarning = stationFarWarning(km);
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
  const method = dictionary.methods.find(
    (m) => m.code === input.irrigationMethod,
  );

  // 물그릇 값 표 (#238): 작물 · 흙 · 뿌리 깊이(빈칸이면 작물 기본, 작물 공통은 0.5 m)의 줄 — 값은 DB 그대로
  const lookupOf = (i: FarmInput | null) => {
    if (!i || i.cropId === "") return null;
    const zr =
      i.cropId === "common"
        ? 0.5
        : (i.zrM ?? dictionary.crops[i.cropId]?.zrM ?? null);
    return zr === null
      ? null
      : (view.bowlLookup[bowlKey(i.cropId, i.soilCode, zr)] ?? null);
  };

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
    calcOk: view.calcOk,
    farmValue: view.farmValue,
    baseValue: dictionary.base[`${input.stnId}|${input.seasonTypeId}`] ?? null,
    lookup: lookupOf(input),
    savedLookup: lookupOf(saved),
  });

  // 그릇 아래 설명은 **보이는 숫자의 기준**을 말한다: 기본 조건 값이면 양토 · 작물 기본, 저장 전이면 저장된 값,
  // 계산 반영 중이면(어느 설정의 숫자인지 알 수 없어) 말하지 않는다
  const basisInput: FarmInput | null =
    bowl.basis === "preview"
      ? input
      : bowl.basis === "table"
        ? input
        : bowl.basis === "base"
          ? { ...input, soilCode: "loam", zrM: null }
          : view.calcPending
            ? null
            : soilOrRootDirty
              ? saved
              : input;

  const crops = cropChoices(input, dictionary);
  const methods = irrigationChoices(input, dictionary);

  const complete = validateFarmInput(named(input)).ok;
  const missing = missingFarmItems(input);
  const changed =
    saved === null ||
    buildUpdates(saved, named(input), { startMmdd: null }).length > 0;
  const ready = !locked && complete && changed;
  const itemsKey = farmItems(saved, named(input)).join("|");
  const switched = seasonChanged(saved, input);
  useEffect(() => {
    onReport({
      items: itemsKey ? itemsKey.split("|") : [],
      seasonChanged: switched,
      ready,
    });
  }, [itemsKey, switched, ready, onReport]);

  // 저장 바가 부른다. 화면은 옮기지 않는다 — 저장 뒤 이 화면에 머문다 (11/30 시연 버그 1, 이슈 #235)
  useImperativeHandle(
    handleRef,
    () => ({
      submit: async () => {
        setError(null);
        try {
          const res = await fetch("/auth/farm", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(named(input)),
          });
          if (res.status === 204) {
            refreshFarmContext(); // 화면 위 "내 농장" 값을 다시 읽는다 (이슈 #220)
            return "ok";
          }
          setError(SAVE_ERROR[res.status] ?? SAVE_FAILED);
        } catch {
          setError(SAVE_FAILED);
        }
        return "failed";
      },
      revert: () => {
        setInput(view.draft);
        setAreaDraft(
          view.draft.areaM2 > 0
            ? areaText(view.draft.areaM2, view.draft.areaUnit)
            : "",
        );
        setStationOpen(false);
        setError(null);
      },
    }),
    [input, view.draft],
  );

  const required = mode === "register";
  const unsaved = cardDirty(itemsKey ? itemsKey.split("|") : [], []);

  return (
    // PC 2단에서는 이 칸이 격자의 윗줄이다: 농장 정보 | 흙과 뿌리, 위 · 아래 끝을 맞춘다 (#252)
    <div className="two-col:grid two-col:grid-cols-[500px_minmax(0,1fr)] two-col:gap-x-7 two-col:gap-y-3 flex w-full flex-col gap-3">
      {locked && (
        <div className="two-col:col-span-2">
          <GuestCard
            consent={mode === "consent"}
            note={view.guestNote}
            next="/farm/settings"
          />
        </div>
      )}
      {mode === "register" && (
        <p className="text-16 text-ink-2/88 two-col:col-span-2 m-0">
          내 농장을 등록하면 내 밭에 맞춰 물 판정을 해요.
        </p>
      )}

      {/* 잠긴 미리보기: fieldset disabled 로 안의 칸 · 버튼을 모두 누를 수 없게 한다 */}
      <fieldset
        disabled={locked}
        className={`two-col:col-start-1 m-0 flex min-w-0 flex-col border-0 p-0 ${locked ? "opacity-55" : ""}`}
      >
        <section
          aria-label="농장 정보"
          className="rounded-card bg-card flex flex-1 flex-col gap-5 p-5"
        >
          <CardHead title="농장 정보" unsaved={unsaved.farm} />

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
              <span
                data-testid="farm-station"
                className={station ? "" : "text-warn font-bold"}
              >
                {station
                  ? `${km === undefined ? "관측 지점" : "가까운 관측 지점"} · ${station.name} ${station.id}${km === undefined ? "" : ` (${distanceText(km)})`}`
                  : "관측 지점을 골라 주세요"}
              </span>
              <InfoTip k="station" />
              {!locked && (
                <button
                  type="button"
                  onClick={() => setStationOpen(true)}
                  className="text-brand-ink fh-44 cursor-pointer font-bold"
                >
                  {station ? "지점 바꾸기" : "지점 고르기"}
                </button>
              )}
            </div>
            {farWarning && (
              <p
                data-testid="farm-station-far"
                className="text-14 text-warn m-0 leading-snug font-bold"
              >
                {farWarning}
              </p>
            )}
          </Field>

          <Field label="작목 · 작형" required={required}>
            <Chooser
              name="작목 · 작형"
              value={cropLabel}
              options={crops}
              onPick={(key) => pick(patchOf(crops, key))}
            />
            {mode === "register" && (
              <Hint>
                작기 시작일은 작형 기본값으로 시작해요. 등록한 뒤 「올해
                작기」에서 바꿀 수 있어요.
              </Hint>
            )}
          </Field>

          <Field label="관수 면적" tip="irrigatedArea" required={required}>
            <div className="flex gap-2">
              <input
                aria-label="관수 면적"
                inputMode="decimal"
                value={areaDraft}
                ref={areaRef}
                onChange={onAreaChange}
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

          <Field label="관수 방법" tip="irrigationEfficiency">
            <Chooser
              name="관수 방법"
              value={method?.name ?? input.irrigationMethod}
              right={method && efficiencyText(method.efficiency)}
              foot={IRRIGATION_FOOTNOTE}
              options={methods}
              onPick={(key) => pick(patchOf(methods, key))}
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

          {!locked && (
            <>
              {mode === "register" && !complete && (
                <div
                  data-testid="farm-missing"
                  role="status"
                  className="text-14 m-0 flex flex-col gap-0.5"
                >
                  <span className="text-ink-2/90 font-bold">
                    아직 빠진 것이 있어서 「농장 등록」을 누를 수 없어요
                  </span>
                  <ul className="text-warn m-0 list-none p-0">
                    {missing.map((m) => (
                      <li key={m.key}>
                        · {m.label} — {m.hint}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p role="alert" className="text-15 text-warn m-0 empty:hidden">
                {error}
              </p>
            </>
          )}
        </section>
      </fieldset>

      {/* 흙과 뿌리는 늘 펼쳐 두고, 흙의 종류는 여기에서만 고른다 (#252). 잠긴 미리보기는 값은 보이고 고르기만 잠근다 */}
      <div
        className={`two-col:col-start-2 flex min-w-0 flex-col ${locked ? "opacity-55" : ""}`}
      >
        <SoilRootCard
          unsaved={unsaved.soil}
          bowl={bowl}
          input={input}
          savedInput={saved}
          basisInput={basisInput}
          calculated={
            bowl.basis === "base"
              ? (dictionary.baseCalculated[input.stnId] ?? null)
              : view.farmCalculated
          }
          dictionary={dictionary}
          farmAreaM2={saved && input.areaM2 > 0 ? input.areaM2 : null}
          locked={locked}
          onPick={pick}
          onReset={() =>
            patch({ soilCode: "loam", soilSource: "default", zrM: null })
          }
        />
      </div>

      {stationOpen && (
        <StationSheet
          input={input}
          stations={FARM_STATIONS}
          onPick={pick}
          onClose={() => setStationOpen(false)}
        />
      )}
    </div>
  );
}

function Field({
  label,
  tip,
  required = false,
  children,
}: {
  label: string;
  /** 용어 옆 ⓘ (문구 파일이 비면 그려지지 않는다, #274). */
  tip?: HelpKey;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span className="text-16 font-bold">{label}</span>
        {tip && <InfoTip k={tip} />}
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
