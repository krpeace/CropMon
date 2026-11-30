/** 작물 설정 화면의 값 모양 (이슈 #219, 결정 0079). 화면(브라우저)도 쓴다 — 서버 코드를 끌어오지 않는다. */
import type { CalcPhase } from "@/domain/calc-progress";
import type { SavedCrop } from "@/domain/crop-settings";
import type { KcCurve } from "@/domain/kc-curve";
import type { CropSeason, KcSet } from "@/infra/supabase/crop-dictionary";

export type { CropSeason, KcSet };

/** 비회원 · 동의 전의 잠긴 미리보기. */
export type CropLock = "preview" | "consent" | null;

export type CropFarmView = {
  kind: "farm";
  lock: CropLock;
  today: string;
  stationLabel: string;
  season: CropSeason;
  /** 이 작물의 재배 방식들. */
  kcSets: KcSet[];
  saved: SavedCrop;
  /** 지금 작기 줄. 없으면 null. */
  current: {
    start: string;
    end: string;
    source: "default" | "yearly" | "this_year";
  } | null;
  /** 쓸 수 있는 DB 꼭짓점. 없으면 화면이 재배 방식 표값으로 그린다. */
  curve: (KcCurve & { midFinal: boolean; endFinal: boolean }) | null;
  /** 마지막 성공 계산이 끝난 시각 (없으면 null → "자료 없음"). */
  updated: string | null;
  /** 계산 상태. 걸리는 시간 안내 · 끝남 알림 · 자동 갱신이 쓴다 (이슈 #230). 미리보기는 `unknown`. */
  calcPhase: CalcPhase;
  /** 지금 작기 안의 관수 기록 날짜. */
  irrigationDates: string[];
  guestNote: string | null;
};

export type CropSettingsView =
  | CropFarmView
  | { kind: "unregistered" }
  /** 작물 공통 (회원의 농장 또는 미리보기 선택). */
  | { kind: "common"; lock?: CropLock; guestNote?: string | null };
