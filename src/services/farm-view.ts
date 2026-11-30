/**
 * 농장 설정 화면의 값 모양과, 화면(브라우저)도 쓰는 작은 것들 (이슈 #218, 결정 0078).
 * DB 를 읽는 코드는 `farm-settings.ts` 에 있다 — 이 파일은 서버 코드를 끌어오지 않는다.
 */
import type { CalcPhase, CalcTimes } from "@/domain/calc-progress";
import type { FarmInput, TawRaw } from "@/domain/farm-settings";
import type { FarmDictionary } from "@/infra/supabase/farm-dictionary";
import { STATIONS } from "@/infra/stations";

export type { FarmDictionary };

/** `register` 등록 전 · `edit` 등록 뒤 · `preview` 비회원 · `consent` 동의 전(둘은 잠긴 미리보기). */
export type FarmSettingsMode = "register" | "edit" | "preview" | "consent";

export type FarmSettingsView = {
  mode: FarmSettingsMode;
  dictionary: FarmDictionary;
  /** 물그릇 미리보기 값 표 (`farm_bowl_lookup`, 열쇠는 `bowlKey`, #238). 못 읽으면 빈 사전. */
  bowlLookup: Record<string, TawRaw>;
  /** 화면이 처음 보여 줄 값. 등록 뒤에는 저장된 값. */
  draft: FarmInput;
  saved: FarmInput | null;
  /** 저장된 매년 작기 시작일 "MM-DD". */
  startMmdd: string | null;
  /** 내 농장 계산 결과의 최근 최대 저장량 · 관수 시작점 (등록 뒤). */
  farmValue: TawRaw | null;
  /** 그 값의 계산 날짜(한국 날짜). 값이 없으면 null. */
  farmCalculated: string | null;
  calcPending: boolean;
  /** 계산 상태. 끝남 알림 · 자동 갱신이 쓴다 (이슈 #230). */
  calcPhase: CalcPhase;
  /** 다시 계산 요청 · 끝난 시각 (진행 부품, #239). 미리보기 · 줄 없음은 null. */
  calcTimes: CalcTimes | null;
  /** 마지막 계산이 성공했다(`result = 'ok'`). 물그릇이 "작기가 시작되면 계산해요"를 고르는 데 쓴다. */
  calcOk: boolean;
  guestNote: string | null;
};

export type FarmStation = {
  id: number;
  name: string;
  lat: number;
  lon: number;
  isActive: boolean;
};

/** 농장에서 고를 수 있는 지점 = 공개 화면에서 고르는 운영 지점. */
export const FARM_STATIONS: readonly FarmStation[] = STATIONS.filter(
  (s) => s.isActive,
).map(({ id, name, lat, lon, isActive }) => ({
  id,
  name,
  lat,
  lon,
  isActive,
}));

/** "04-01" → "4월 1일". 비었거나 모양이 틀리면 null. */
export function monthDayText(mmdd: string | null): string | null {
  const m = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(mmdd ?? "");
  return m ? `${Number(m[1])}월 ${Number(m[2])}일` : null;
}
