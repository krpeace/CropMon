/**
 * 물 화면의 토성 말풍선 글 (이슈 #221, 시안 v0.4.6). 누가 어떤 값을 보는지에 따라 다음 할 일을 다르게 권한다.
 */
import { monthDay } from "./datetime";
import { FARM_SETTINGS_NAME } from "./my-menu";
import { withSelection, type Selection } from "./selection";

export type SoilBubbleInput = {
  member: {
    signedIn: boolean;
    /** 농장을 등록했는가. 아직 모르면 null. */
    registered: boolean | null;
    /** 화면에서 볼 수 있는 내 농장의 선택값. */
    farm: Selection | null;
  };
  selection: Selection;
  /** 내 농장을 보는 중. */
  farmView: boolean;
  /** 작물 공통의 지금 말풍선 글. 작목 화면은 null. */
  commonText: string | null;
  /** 내 농장 작목 화면이 값을 계산한 토성. */
  /** `chosen` = 기본 조건 값일 때 농장에서 고른 흙 이름. */
  /** `seasonStart` = 작기 전(휴면기)일 때 다음 작기 시작일 (YYYY-MM-DD). */
  farmSoil: {
    basis: "farm" | "base";
    name: string;
    chosen?: string;
    seasonStart?: string;
  } | null;
};

export type SoilBubbleText = {
  text: string;
  link: { label: string; href: string } | null;
};

const LOAM = "토양은 양토로 계산했어요";
const SETTINGS = "/farm/settings?from=%2Fwater";
const settingsLink = { label: FARM_SETTINGS_NAME, href: SETTINGS };
const plain = (text: string): SoilBubbleText => ({ text, link: null });

export function soilBubble({
  member,
  selection,
  farmView,
  commonText,
  farmSoil,
}: SoilBubbleInput): SoilBubbleText {
  if (commonText !== null) {
    return farmView
      ? {
          text: `${commonText} ${FARM_SETTINGS_NAME}에서 고른 흙이에요`,
          link: settingsLink,
        }
      : plain(commonText);
  }
  if (!member.signedIn) {
    return {
      text: `${LOAM}. 내 밭 토성은 회원이 되면 12종 중에서 고를 수 있어요`,
      link: { label: "미리보기", href: withSelection("/my-farm", selection) },
    };
  }
  if (farmView && farmSoil) {
    const { basis, name, chosen, seasonStart } = farmSoil;
    // 기본 조건 값인데 흙을 이미 골랐으면 "고를 수 있어요"가 아니라 언제 반영되는지 (11/30 시연 버그)
    const text =
      basis === "farm"
        ? `토양은 ${name}로 계산했어요. ${FARM_SETTINGS_NAME}에서 고른 흙이에요`
        : !chosen
          ? `${LOAM}. 내 밭 흙의 종류를 알면 12종 중에서 고를 수 있어요`
          : chosen === name
            ? `토양은 ${name}로 계산했어요. ${FARM_SETTINGS_NAME}에서 고른 흙과 같아요`
            : seasonStart
              ? `작기 전이라 기본 조건인 ${name} 값으로 보여 드려요. 고른 흙(${chosen})은 ${monthDay(seasonStart)} 작기가 시작되면 반영돼요`
              : `지금은 기본 조건인 ${name}로 계산했어요. 고른 흙(${chosen})은 내 농장 값이 계산되면 반영돼요`;
    return { text, link: settingsLink };
  }
  // 내 농장을 보는데 계산한 토성을 모른다(못 읽음) — 권하는 말 없이
  if (farmView) return plain(LOAM);
  if (member.registered === false) {
    return {
      text: `${LOAM}. 내 농장을 등록하면 흙의 종류를 12종 중에서 고를 수 있어요`,
      link: { label: "농장 등록", href: SETTINGS },
    };
  }
  if (member.registered && member.farm) {
    return {
      text: `${LOAM}. 내 농장을 보면 내 밭 흙의 종류로 계산해요`,
      link: {
        label: "내 농장 보기",
        href: withSelection("/water", member.farm),
      },
    };
  }
  return plain(LOAM);
}
