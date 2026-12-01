import { describe, expect, it } from "vitest";

import {
  applyRead,
  badgeText,
  bellState,
  buildFeed,
  DEFAULT_NOTIFY,
  EMPTY_NOTICE_STATE,
  type FeedInput,
  filterFeed,
  groupFeed,
  mergeGuides,
  parseNoticeAction,
  missingGuides,
  parseGuestStore,
  parseNoticeState,
  parseNotifySettings,
  runningSub,
  serializeGuestStore,
  timeLabel,
  unreadCount,
  validateGuides,
  validateNotifySettings,
  withStartRead,
} from "./notifications";

/** 2026-11-30 12:00 (한국) */
const NOW = Date.parse("2026-11-30T03:00:00Z");
const ago = (days: number, hours = 0) =>
  new Date(NOW - days * 86_400_000 - hours * 3_600_000).toISOString();
const SEASON = "11111111-2222-3333-4444-555555555555";

const input = (over: Partial<FeedInput> = {}): FeedInput => ({
  now: NOW,
  guest: false,
  settings: DEFAULT_NOTIFY,
  rows: [],
  guides: [],
  state: EMPTY_NOTICE_STATE,
  closed: [],
  startConfirm: null,
  ...over,
});

const confirm = {
  seasonId: SEASON,
  start: "2026-11-10",
  title: "올해 싹 튼 날이 11월 10일 맞나요?",
};

describe("알림 목록 만들기", () => {
  it("계산 끝 · 실패는 DB 줄 하나가 알림 한 줄이고, 말은 화면이 만든다", () => {
    const [done, failed] = buildFeed(
      input({
        rows: [
          { id: "a", kind: "calc_done", at: ago(0, 1), read: false },
          { id: "b", kind: "calc_failed", at: ago(1), read: true },
        ],
      }),
    );
    expect(done).toMatchObject({
      key: "row:a",
      category: "farm",
      todo: false,
      title: "새 값으로 바뀌었어요",
      body: "내 농장 계산이 끝났어요",
      action: "물 화면 보기",
      href: "/water",
      read: false,
    });
    expect(failed).toMatchObject({
      key: "row:b",
      title: "계산하지 못했어요",
      body: "설정은 저장돼 있어요. 하루 두 번(오전 2시 · 오후 5시) 자동으로 다시 해 봐요",
      action: "농장/작기 설정 보기",
      href: "/farm/settings",
      read: true,
    });
  });

  it("새것이 위이고 30일이 지난 줄은 보이지 않는다", () => {
    const feed = buildFeed(
      input({
        rows: [
          { id: "old", kind: "calc_done", at: ago(31), read: false },
          { id: "two", kind: "calc_done", at: ago(2), read: false },
          { id: "now", kind: "calc_done", at: ago(0), read: false },
          { id: "edge", kind: "calc_done", at: ago(29, 23), read: false },
        ],
      }),
    );
    expect(feed.map((i) => i.key)).toEqual(["row:now", "row:two", "row:edge"]);
  });

  it("④ 올해 시작일 확인: 할 일 꼬리표, 작기 줄마다 읽음", () => {
    const [item] = buildFeed(input({ startConfirm: confirm }));
    expect(item).toMatchObject({
      key: `start:${SEASON}`,
      category: "farm",
      todo: true,
      title: confirm.title,
      body: "맞다고 하면 판정이 더 정확해져요. 다르면 올해만 바꿀 수 있어요",
      action: "답하러 가기",
      href: "/water",
      read: false,
    });
    const read = buildFeed(
      input({
        startConfirm: confirm,
        state: withStartRead(EMPTY_NOTICE_STATE, SEASON, ago(0)),
      }),
    );
    expect(read[0].read).toBe(true);
  });

  it("⑲⑳ 안내: 처음 본 때가 시간이고, 30일이 지나면 숨는다", () => {
    const state = {
      ...EMPTY_NOTICE_STATE,
      guides: {
        fontSize: { since: ago(31), read: false },
        farmRegister: { since: ago(3), read: false },
      },
    };
    const feed = buildFeed(
      input({ guides: ["fontSize", "farmRegister"], state }),
    );
    expect(feed.map((i) => i.key)).toEqual(["guide:farmRegister"]);
    expect(feed[0]).toMatchObject({
      category: "info",
      todo: true,
      title: "내 농장을 등록해 보세요",
      action: "농장 등록하기",
      href: "/farm/settings?from=%2Fnotifications",
      login: false,
    });
  });

  it("안내는 아직 처음 본 때가 없으면 지금 본 것으로 친다", () => {
    const [item] = buildFeed(input({ guides: ["fontSize"] }));
    expect(item).toMatchObject({
      key: "guide:fontSize",
      category: "info",
      todo: false,
      title: "글씨가 작으면 크게 볼 수 있어요",
      body: "글씨 크기를 내게 맞게 바꿔 보세요",
      action: "글씨 크기 바꾸기",
      href: "/font-size",
      read: false,
      at: new Date(NOW).toISOString(),
    });
  });

  it("전에 종합 카드를 닫은 사람에게는 읽음으로 보인다", () => {
    const [item] = buildFeed(
      input({ guides: ["fontSize"], closed: ["fontSize"] }),
    );
    expect(item.read).toBe(true);
  });

  it("비회원의 농장 등록 권하기는 로그인부터", () => {
    const [item] = buildFeed(input({ guest: true, guides: ["farmRegister"] }));
    expect(item).toMatchObject({
      action: "로그인하고 등록하기",
      login: true,
      body: "주소와 작목을 넣으면 내 밭의 오늘 물 상태를 볼 수 있어요. 로그인이 먼저 필요해요",
    });
  });

  it("설정을 끄면: 답이 필요한 일 = ④ 없음, 사용 방법 팁 = ⑲⑳ 없음", () => {
    const all = {
      guides: ["fontSize", "farmRegister"] as const,
      startConfirm: confirm,
    };
    expect(
      buildFeed(
        input({ ...all, settings: { ...DEFAULT_NOTIFY, todo: false } }),
      ).map((i) => i.key),
    ).toEqual(["guide:fontSize", "guide:farmRegister"]);
    expect(
      buildFeed(
        input({ ...all, settings: { ...DEFAULT_NOTIFY, tips: false } }),
      ).map((i) => i.key),
    ).toEqual([`start:${SEASON}`]);
  });

  it("내 농장 계산 결과를 꺼도 이미 쌓인 줄은 남는다 (끈 뒤에는 DB 가 안 쌓음)", () => {
    const feed = buildFeed(
      input({
        settings: { ...DEFAULT_NOTIFY, farmCalc: false },
        rows: [{ id: "a", kind: "calc_done", at: ago(1), read: false }],
      }),
    );
    expect(feed).toHaveLength(1);
  });

  it("칩 거르기: 전체 · 내 농장 · 계정 · 안내", () => {
    const feed = buildFeed(
      input({
        rows: [{ id: "a", kind: "calc_done", at: ago(1), read: false }],
        guides: ["fontSize"],
      }),
    );
    expect(filterFeed(feed, "all")).toHaveLength(2);
    expect(filterFeed(feed, "farm").map((i) => i.key)).toEqual(["row:a"]);
    expect(filterFeed(feed, "info").map((i) => i.key)).toEqual([
      "guide:fontSize",
    ]);
    expect(filterFeed(feed, "acct")).toEqual([]);
  });

  it("「오늘」 「이전」은 한국 날짜로 가른다", () => {
    const feed = buildFeed(
      input({
        rows: [
          // 한국 11/30 00:10
          {
            id: "t",
            kind: "calc_done",
            at: "2026-11-29T15:10:00Z",
            read: false,
          },
          // 한국 11/29 23:50
          {
            id: "y",
            kind: "calc_done",
            at: "2026-11-29T14:50:00Z",
            read: false,
          },
        ],
      }),
    );
    const { today, earlier } = groupFeed(feed, NOW);
    expect(today.map((i) => i.key)).toEqual(["row:t"]);
    expect(earlier.map((i) => i.key)).toEqual(["row:y"]);
  });
});

describe("시간 글자", () => {
  it("1분 안은 「방금」, 오늘은 시각, 그 전은 날짜", () => {
    expect(timeLabel(new Date(NOW - 30_000).toISOString(), NOW)).toBe("방금");
    expect(timeLabel("2026-11-30T00:00:00Z", NOW)).toBe("오전 9:00");
    expect(timeLabel("2026-11-29T01:00:00Z", NOW)).toBe("11월 29일");
  });
  it("기기 시계가 느려 앞날이면 「방금」", () => {
    expect(timeLabel(new Date(NOW + 5000).toISOString(), NOW)).toBe("방금");
  });
});

describe("벨", () => {
  it("숫자: 0 이면 없음, 9 넘으면 9+", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(1)).toBe("1");
    expect(badgeText(9)).toBe("9");
    expect(badgeText(10)).toBe("9+");
  });

  it("진행만 있고 안 읽음이 없으면 모래시계 점, 둘 다면 숫자", () => {
    expect(bellState(0, false)).toEqual({
      badge: null,
      hourglass: false,
      label: "알림",
    });
    expect(bellState(0, true)).toEqual({
      badge: null,
      hourglass: true,
      label: "알림, 계산 진행 중",
    });
    expect(bellState(3, true)).toEqual({
      badge: "3",
      hourglass: false,
      label: "알림, 안 읽음 3개",
    });
  });

  it("안 읽음 수", () => {
    const feed = buildFeed(
      input({
        rows: [
          { id: "a", kind: "calc_done", at: ago(1), read: false },
          { id: "b", kind: "calc_done", at: ago(2), read: true },
        ],
      }),
    );
    expect(unreadCount(feed)).toBe(1);
  });

  it("내 계정 시트 「알림」 줄 부제", () => {
    expect(runningSub(true)).toBe("진행 중인 계산 1개");
    expect(runningSub(false)).toBeNull();
  });
});

describe("알림 설정 값", () => {
  it("저장한 적 없거나 틀린 칸은 켬", () => {
    expect(parseNotifySettings(null)).toEqual(DEFAULT_NOTIFY);
    expect(parseNotifySettings({ farmCalc: false, tips: "no" })).toEqual({
      farmCalc: false,
      todo: true,
      tips: true,
    });
  });

  it("저장은 스위치 이름 셋과 참 · 거짓만 받는다", () => {
    const ok = { farmCalc: false, todo: true, tips: false };
    expect(validateNotifySettings(ok)).toEqual(ok);
    for (const bad of [
      null,
      [],
      {},
      { farmCalc: true },
      { ...ok, extra: true },
      { ...ok, service: true },
      { ...ok, todo: 1 },
    ]) {
      expect(validateNotifySettings(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("읽음 상태", () => {
  it("망가진 값은 빈 상태, 모르는 안내 이름은 버린다", () => {
    expect(parseNoticeState(null)).toEqual(EMPTY_NOTICE_STATE);
    expect(parseNoticeState({ v: 2 })).toEqual(EMPTY_NOTICE_STATE);
    expect(
      parseNoticeState({
        v: 1,
        guides: {
          fontSize: { since: ago(1), read: true },
          other: { since: ago(1), read: true },
          farmRegister: { since: "x", read: true },
        },
        startRead: { [SEASON]: ago(1), "not-a-season": ago(1) },
      }),
    ).toEqual({
      v: 1,
      guides: { fontSize: { since: ago(1), read: true } },
      startRead: { [SEASON]: ago(1) },
    });
  });

  it("작기 줄 읽음은 최근 10개만 남긴다", () => {
    let state = EMPTY_NOTICE_STATE;
    for (let i = 0; i < 12; i++) {
      state = withStartRead(
        state,
        `00000000-0000-0000-0000-0000000000${String(i).padStart(2, "0")}`,
        ago(12 - i),
      );
    }
    expect(Object.keys(state.startRead)).toHaveLength(10);
    expect(state.startRead["00000000-0000-0000-0000-000000000011"]).toBe(
      ago(1),
    );
    expect(
      state.startRead["00000000-0000-0000-0000-000000000000"],
    ).toBeUndefined();
  });

  it("합치기: 겹치면 읽음 우선, 처음 본 때는 이른 것", () => {
    expect(
      mergeGuides(
        { fontSize: { since: ago(1), read: false } },
        {
          fontSize: { since: ago(5), read: true },
          farmRegister: { since: ago(2), read: false },
        },
      ),
    ).toEqual({
      fontSize: { since: ago(5), read: true },
      farmRegister: { since: ago(2), read: false },
    });
    // 계정이 읽음이면 기기의 안 읽음이 덮지 않는다
    expect(
      mergeGuides(
        { fontSize: { since: ago(5), read: true } },
        { fontSize: { since: ago(1), read: false } },
      ).fontSize,
    ).toEqual({ since: ago(5), read: true });
  });

  it("처음 본 안내를 골라낸다 (닫았던 카드는 읽음으로)", () => {
    const state = {
      ...EMPTY_NOTICE_STATE,
      guides: { farmRegister: { since: ago(2), read: false } },
    };
    expect(
      missingGuides(["fontSize", "farmRegister"], state, ["fontSize"], NOW),
    ).toEqual({
      fontSize: { since: new Date(NOW).toISOString(), read: true },
    });
    expect(missingGuides(["farmRegister"], state, [], NOW)).toEqual({});
  });

  it("받는 합치기 값 검사: 아는 이름 · 시각 · 참거짓만, 앞날은 지금으로", () => {
    expect(
      validateGuides({ fontSize: { since: ago(1), read: true } }, NOW),
    ).toEqual({ fontSize: { since: ago(1), read: true } });
    expect(
      validateGuides(
        { fontSize: { since: "2030-01-01T00:00:00Z", read: false } },
        NOW,
      ),
    ).toEqual({
      fontSize: { since: new Date(NOW).toISOString(), read: false },
    });
    for (const bad of [
      null,
      [],
      { other: { since: ago(1), read: true } },
      { fontSize: { since: "어제", read: true } },
      { fontSize: { since: ago(1), read: "yes" } },
      { fontSize: { since: ago(1), read: true, extra: 1 } },
    ]) {
      expect(validateGuides(bad, NOW), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("비회원 기기 저장", () => {
  it("왕복하고, 망가졌으면 빈 상태 · 모두 켬", () => {
    const store = {
      guides: { fontSize: { since: ago(1), read: true } },
      settings: { farmCalc: true, todo: true, tips: false },
    };
    expect(parseGuestStore(serializeGuestStore(store))).toEqual(store);
    expect(parseGuestStore("{{")).toEqual({
      guides: {},
      settings: DEFAULT_NOTIFY,
    });
    expect(parseGuestStore(null)).toEqual({
      guides: {},
      settings: DEFAULT_NOTIFY,
    });
  });
});

describe("쓰기 요청 검사 · 읽음 적용", () => {
  const ROW = "99999999-2222-3333-4444-555555555555";

  it("읽음: 알림 줄 · 안내 · 작기 줄 열쇠만", () => {
    expect(
      parseNoticeAction(
        {
          action: "read",
          keys: [`row:${ROW}`, "guide:fontSize", `start:${SEASON}`],
        },
        NOW,
      ),
    ).toEqual({
      action: "read",
      rows: [ROW],
      guides: ["fontSize"],
      seasons: [SEASON],
    });
    for (const bad of [
      { action: "read" },
      { action: "read", keys: [] },
      { action: "read", keys: ["row:1"] },
      { action: "read", keys: ["guide:other"] },
      { action: "read", keys: Array(101).fill(`row:${ROW}`) },
      { action: "read", keys: [`row:${ROW}`], extra: 1 },
      { action: "delete" },
      null,
      [],
    ]) {
      expect(parseNoticeAction(bad, NOW), JSON.stringify(bad)).toBeNull();
    }
  });

  it("설정 · 합치기도 같은 검사를 거친다", () => {
    const settings = { farmCalc: false, todo: true, tips: true };
    expect(parseNoticeAction({ action: "settings", settings }, NOW)).toEqual({
      action: "settings",
      settings,
    });
    expect(
      parseNoticeAction({ action: "settings", settings: { x: 1 } }, NOW),
    ).toBeNull();
    const guides = { fontSize: { since: ago(1), read: true } };
    expect(parseNoticeAction({ action: "merge", guides }, NOW)).toEqual({
      action: "merge",
      guides,
    });
    expect(
      parseNoticeAction({ action: "merge", guides: { address: 1 } }, NOW),
    ).toBeNull();
  });

  it("안내 · 시작일 읽음을 상태에 적는다 (처음 보는 안내는 지금 본 것으로)", () => {
    const state = {
      ...EMPTY_NOTICE_STATE,
      guides: { fontSize: { since: ago(3), read: false } },
    };
    const next = applyRead(state, ["fontSize", "farmRegister"], [SEASON], NOW);
    const nowIso = new Date(NOW).toISOString();
    expect(next).toEqual({
      v: 1,
      guides: {
        fontSize: { since: ago(3), read: true },
        farmRegister: { since: nowIso, read: true },
      },
      startRead: { [SEASON]: nowIso },
    });
  });
});
