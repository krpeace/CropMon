/**
 * 툴팁(ⓘ) 문구를 모아 두는 **한 파일** (이슈 #274, 결정 0092). 화면 · DB · 네트워크를 모른다.
 * 대표님이 문구 전체를 한 번에 검토한 뒤 이 파일의 `text` 만 채우면 ⓘ 가 나타난다 — **`text` 가 비면 ⓘ 를 그리지 않는다.**
 * `more` 는 「자세히 ›」가 가는 사이트 안 주소(`/help#열쇠` 꼴). 비면 링크도 없다.
 * 열쇠 = 제안 문서(`CropMon_도움말메뉴_툴팁제안_261202.md`) 3장의 19개 용어. 도움말 쪽과 같은 말을 쓰도록 문구는 여기 한 곳.
 */
export const HELP_KEYS = [
  // 물 화면 · 물 카드
  "maxStorage",
  "remaining",
  "shortage",
  "irrigationStart",
  "statusWord",
  "soilStatusWord",
  "evapDemand",
  "kc",
  // 농장/작기 설정
  "fieldCapacity",
  "wiltingPoint",
  "soilType",
  "rootDepth",
  "irrigationEfficiency",
  "station",
  "irrigatedArea",
  "season",
  // 온도 · 햇빛
  "gdd",
  "anomaly",
  "solarSum",
] as const;

export type HelpKey = (typeof HELP_KEYS)[number];

type Copy = { term: string; text: string; more: string };

/** 아직 문구를 넣지 않았다(`text` · `more` 모두 빈 칸). `term` 은 ⓘ 단추 이름(「○○ 설명」)에 쓴다. */
export const HELP_COPY: Record<HelpKey, Copy> = {
  maxStorage: { term: "토양수분 최대 저장량", text: "", more: "" },
  remaining: { term: "토양 속 남은 물", text: "", more: "" },
  shortage: { term: "부족한 물", text: "", more: "" },
  irrigationStart: { term: "관수 시작점", text: "", more: "" },
  statusWord: {
    term: "물 판정 말(관수 필요 · 주의 · 보통 · 과습 · 휴면기)",
    text: "",
    more: "",
  },
  soilStatusWord: {
    term: "흙 물 상태 말(충분 · 건조 · 매우 건조 · 물 고임)",
    text: "",
    more: "",
  },
  evapDemand: { term: "증발 수요", text: "", more: "" },
  kc: { term: "물 계수", text: "", more: "" },
  fieldCapacity: {
    term: "최대 수분 보유량(포장용수량)",
    text: "",
    more: "",
  },
  wiltingPoint: { term: "건조 한계선(위조점)", text: "", more: "" },
  soilType: { term: "흙의 종류", text: "", more: "" },
  rootDepth: { term: "뿌리 깊이", text: "", more: "" },
  irrigationEfficiency: { term: "관수 효율", text: "", more: "" },
  station: { term: "관측 지점", text: "", more: "" },
  irrigatedArea: { term: "관수 면적", text: "", more: "" },
  season: { term: "올해 작기", text: "", more: "" },
  gdd: { term: "적산온도", text: "", more: "" },
  anomaly: { term: "평년 대비", text: "", more: "" },
  solarSum: { term: "적산일사", text: "", more: "" },
};

/** 시험용으로 덮어쓰는 문구 (`window.__cropmonHelpCopy`, 화면 시험만 쓴다). 열쇠마다 `text` · `more` 만. */
export type HelpCopyOverride = Partial<
  Record<HelpKey, { text?: string; more?: string }>
>;

/**
 * 「자세히 ›」 주소는 **사이트 안 주소만**(`/` 로 시작, `//` · `/\` · 앞뒤 공백 · 스킴 없음). 아니면 null — 바깥 주소는 버린다.
 */
export function safeMore(href: string): string | null {
  if (!href.startsWith("/")) return null;
  if (href.startsWith("//") || href.startsWith("/\\")) return null;
  return href;
}

/**
 * 열쇠의 툴팁. 문구(`text`)가 비면 null — 그러면 ⓘ 를 그리지 않는다. `override` 는 시험용.
 * 문구는 **글자로만** 그린다(HTML 로 해석하지 않는다).
 */
export function helpTip(
  key: HelpKey,
  override?: HelpCopyOverride,
): { term: string; text: string; more: string | null } | null {
  const base = HELP_COPY[key];
  const text = (override?.[key]?.text ?? base.text).trim();
  if (text === "") return null;
  const more = override?.[key]?.more ?? base.more;
  return { term: base.term, text, more: more === "" ? null : safeMore(more) };
}
