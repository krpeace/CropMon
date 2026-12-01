import { describe, expect, it } from "vitest";

import { soilBubble, type SoilBubbleInput } from "./soil-bubble";

const MINE = { stationId: 146, crop: "apple" as const };
const GUEST_TEXT =
  "토양은 양토로 계산했어요. 내 밭 토성은 회원이 되면 12종 중에서 고를 수 있어요";

const of = (patch: Partial<SoilBubbleInput> = {}) =>
  soilBubble({
    member: { signedIn: true, registered: true, farm: MINE },
    selection: { stationId: 101, crop: "apple" },
    farmView: false,
    commonText: null,
    farmSoil: null,
    ...patch,
  });

describe("토성 말풍선 (이슈 #221, 시안 v0.4.6 회원 문장)", () => {
  it("비회원은 지금 그대로", () => {
    expect(
      of({ member: { signedIn: false, registered: null, farm: null } }),
    ).toEqual({
      text: GUEST_TEXT,
      link: {
        label: "미리보기",
        href: "/my-farm?st=101&crop=apple",
      },
    });
  });
  it("로그인했지만 아직 모르면 권하는 말 없이", () => {
    expect(
      of({ member: { signedIn: true, registered: null, farm: null } }),
    ).toEqual({ text: "토양은 양토로 계산했어요", link: null });
  });
  it("내 농장 값 · 기본 조건 값", () => {
    expect(
      of({ farmView: true, farmSoil: { basis: "farm", name: "사양토" } }),
    ).toEqual({
      text: "토양은 사양토로 계산했어요. 농장/작기 설정에서 고른 흙이에요",
      link: { label: "농장/작기 설정", href: "/farm/settings?from=%2Fwater" },
    });
    expect(
      of({ farmView: true, farmSoil: { basis: "base", name: "양토" } }),
    ).toEqual({
      text: "토양은 양토로 계산했어요. 내 밭 흙의 종류를 알면 12종 중에서 고를 수 있어요",
      link: { label: "농장/작기 설정", href: "/farm/settings?from=%2Fwater" },
    });
  });
  it("기본 조건 값인데 농장에서 흙을 이미 골랐으면 '고를 수 있어요'가 아니라 언제 반영되는지 (11/30 시연 버그)", () => {
    expect(
      of({
        farmView: true,
        farmSoil: { basis: "base", name: "양토", chosen: "사양토" },
      }),
    ).toEqual({
      text: "지금은 기본 조건인 양토로 계산했어요. 고른 흙(사양토)은 내 농장 값이 계산되면 반영돼요",
      link: { label: "농장/작기 설정", href: "/farm/settings?from=%2Fwater" },
    });
    expect(
      of({
        farmView: true,
        farmSoil: { basis: "base", name: "양토", chosen: "양토" },
      }),
    ).toEqual({
      text: "토양은 양토로 계산했어요. 농장/작기 설정에서 고른 흙과 같아요",
      link: { label: "농장/작기 설정", href: "/farm/settings?from=%2Fwater" },
    });
  });
  it("작기 전이면 계산을 기다리는 말이 아니라 작기 시작일에 반영된다고 말한다 (11/30 사용자 피드백)", () => {
    expect(
      of({
        farmView: true,
        farmSoil: {
          basis: "base",
          name: "양토",
          chosen: "사양토",
          seasonStart: "2027-04-01",
        },
      }),
    ).toEqual({
      text: "작기 전이라 기본 조건인 양토 값으로 보여 드려요. 고른 흙(사양토)은 4월 1일 작기가 시작되면 반영돼요",
      link: { label: "농장/작기 설정", href: "/farm/settings?from=%2Fwater" },
    });
  });
  it("등록한 회원의 지역 보기는 내 농장으로 가는 길", () => {
    expect(of()).toEqual({
      text: "토양은 양토로 계산했어요. 내 농장을 보면 내 밭 흙의 종류로 계산해요",
      link: { label: "내 농장 보기", href: "/water?st=146&crop=apple" },
    });
  });
  it("내 농장 보기인데 농장 값이 없으면(못 읽음) '내 농장 보기'를 권하지 않는다", () => {
    expect(of({ farmView: true })).toEqual({
      text: "토양은 양토로 계산했어요",
      link: null,
    });
  });
  it("화면에서 못 보는 농장(포도 등)은 길 없이", () => {
    expect(
      of({ member: { signedIn: true, registered: true, farm: null } }),
    ).toEqual({ text: "토양은 양토로 계산했어요", link: null });
  });
  it("미등록 회원은 농장 등록", () => {
    expect(
      of({ member: { signedIn: true, registered: false, farm: null } }),
    ).toEqual({
      text: "토양은 양토로 계산했어요. 내 농장을 등록하면 흙의 종류를 12종 중에서 고를 수 있어요",
      link: { label: "농장 등록", href: "/farm/settings?from=%2Fwater" },
    });
  });
  it("작물 공통은 지금 글 그대로, 내 농장 보기면 농장/작기 설정 한마디", () => {
    const commonText = "토성 12종 가운데 고른 흙으로 계산해요.";
    expect(of({ commonText })).toEqual({ text: commonText, link: null });
    expect(of({ commonText, farmView: true })).toEqual({
      text: `${commonText} 농장/작기 설정에서 고른 흙이에요`,
      link: { label: "농장/작기 설정", href: "/farm/settings?from=%2Fwater" },
    });
  });
});
