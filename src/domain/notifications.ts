/**
 * 알림 센터의 순수 규칙 (이슈 #240, 결정 0085, 시안 v0.4.8 14절). 화면 · DB · 네트워크를 모른다.
 * **DB 에는 문구가 없다** — 계산 끝 · 실패는 종류만 저장돼 있고, 말은 여기서 만든다.
 * 저장하지 않는 것(④ 올해 시작일 확인, ⑲⑳ 안내)은 그때그때 이 목록에 끼워 넣는다. 하는 셈은 날짜 비교 · 개수 세기뿐이다.
 */
import { PROGRESS_FAILED_RETRY } from "./calc-progress";
import { monthDay } from "./datetime";
import { FARM_SETTINGS_NAME } from "./my-menu";
import { koreanDate } from "./water-outlook";

export const KEEP_DAYS = 30;
const DAY = 86_400_000;

export type NoticeCategory = "farm" | "acct" | "info";
export type NoticeFilter = "all" | NoticeCategory;

export const CATEGORY_LABEL: Record<NoticeCategory, string> = {
  farm: "내 농장",
  acct: "계정",
  info: "안내",
};

export const NOTICE_FILTERS: readonly { id: NoticeFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "farm", label: CATEGORY_LABEL.farm },
  { id: "acct", label: CATEGORY_LABEL.acct },
  { id: "info", label: CATEGORY_LABEL.info },
];

// ── 알림 설정 ────────────────────────────────────────────────

/** `farmCalc` ②③ · `todo` ④ · `tips` ⑲⑳. 「서비스 안내」는 1/1 에 해당 알림이 없어 스위치가 없다. */
export type NotifySettings = {
  farmCalc: boolean;
  todo: boolean;
  tips: boolean;
};

export const DEFAULT_NOTIFY: NotifySettings = {
  farmCalc: true,
  todo: true,
  tips: true,
};

const NOTIFY_KEYS = ["farmCalc", "todo", "tips"] as const;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** 저장 값 → 스위치. 저장한 적 없거나 틀린 칸은 켬. */
export function parseNotifySettings(raw: unknown): NotifySettings {
  const o = isObject(raw) ? raw : {};
  return {
    farmCalc: o.farmCalc !== false,
    todo: o.todo !== false,
    tips: o.tips !== false,
  };
}

/** 저장 요청 검사: 이름 셋이 모두 있고 참 · 거짓만. 그 밖의 키가 있으면 null. */
export function validateNotifySettings(raw: unknown): NotifySettings | null {
  if (!isObject(raw) || Object.keys(raw).length !== NOTIFY_KEYS.length) {
    return null;
  }
  return NOTIFY_KEYS.every((k) => typeof raw[k] === "boolean")
    ? {
        farmCalc: raw.farmCalc as boolean,
        todo: raw.todo as boolean,
        tips: raw.tips as boolean,
      }
    : null;
}

// ── 읽음 상태 (안내 · 시작일 확인) ───────────────────────────

export const GUIDE_IDS = ["fontSize", "farmRegister"] as const;
export type GuideId = (typeof GUIDE_IDS)[number];
/** `since` 처음 본 때 — 알림의 시간이고, 30일이 지나면 숨긴다(기록은 남겨 다시 생기지 않게). */
export type GuideRecord = { since: string; read: boolean };
export type Guides = Partial<Record<GuideId, GuideRecord>>;

export type NoticeState = {
  v: 1;
  guides: Guides;
  /** 작기 줄 번호 → 읽은 때. */
  startRead: Record<string, string>;
};

export const EMPTY_NOTICE_STATE: NoticeState = {
  v: 1,
  guides: {},
  startRead: {},
};

const START_READ_KEEP = 10;
/** 작기 줄 · 알림 줄 번호 (uuid). */
const SEASON_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

const isIso = (v: unknown): v is string =>
  typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v));

export const isGuideId = (v: unknown): v is GuideId =>
  (GUIDE_IDS as readonly unknown[]).includes(v);

function parseGuides(raw: unknown): Guides {
  const out: Guides = {};
  if (!isObject(raw)) return out;
  for (const id of GUIDE_IDS) {
    const g = raw[id];
    if (isObject(g) && isIso(g.since)) {
      out[id] = { since: g.since, read: g.read === true };
    }
  }
  return out;
}

export function parseNoticeState(raw: unknown): NoticeState {
  if (!isObject(raw) || raw.v !== 1) return EMPTY_NOTICE_STATE;
  const startRead: Record<string, string> = {};
  if (isObject(raw.startRead)) {
    for (const [id, at] of Object.entries(raw.startRead)) {
      if (SEASON_ID.test(id) && isIso(at)) startRead[id] = at;
    }
  }
  return { v: 1, guides: parseGuides(raw.guides), startRead };
}

/** 시작일 확인 줄을 읽음으로. 작기 줄은 해마다 늘어서 최근 10개만 남긴다. */
export function withStartRead(
  state: NoticeState,
  seasonId: string,
  at: string,
): NoticeState {
  const entries = Object.entries({ ...state.startRead, [seasonId]: at })
    .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
    .slice(0, START_READ_KEEP);
  return { ...state, startRead: Object.fromEntries(entries) };
}

/** 합치기: 겹치면 **읽음 우선**, 처음 본 때는 이른 것. */
export function mergeGuides(base: Guides, add: Guides): Guides {
  const out: Guides = { ...base };
  for (const id of GUIDE_IDS) {
    const b = add[id];
    if (!b) continue;
    const a = out[id];
    out[id] = a
      ? {
          since: Date.parse(a.since) <= Date.parse(b.since) ? a.since : b.since,
          read: a.read || b.read,
        }
      : b;
  }
  return out;
}

/** 받은 합치기 값 검사. 아는 이름 · 시각 · 참거짓만. 앞날의 시각은 지금으로. 틀리면 null. */
export function validateGuides(raw: unknown, now: number): Guides | null {
  if (!isObject(raw)) return null;
  const out: Guides = {};
  for (const [id, g] of Object.entries(raw)) {
    if (!isGuideId(id) || !isObject(g) || Object.keys(g).length !== 2) {
      return null;
    }
    if (!isIso(g.since) || typeof g.read !== "boolean") return null;
    out[id] = {
      since: Date.parse(g.since) > now ? new Date(now).toISOString() : g.since,
      read: g.read,
    };
  }
  return out;
}

/** 아직 처음 본 때가 없는 안내. 전에 종합 카드를 닫았으면 읽음으로 시작한다. */
export function missingGuides(
  eligible: readonly GuideId[],
  state: NoticeState,
  closed: readonly string[],
  now: number,
): Guides {
  const out: Guides = {};
  for (const id of eligible) {
    if (!state.guides[id]) {
      out[id] = {
        since: new Date(now).toISOString(),
        read: closed.includes(id),
      };
    }
  }
  return out;
}

// ── 비회원 기기 저장 ─────────────────────────────────────────

export const GUEST_STORE_KEY = "cropmon-notifications";
export type GuestStore = { guides: Guides; settings: NotifySettings };

export function parseGuestStore(raw: string | null): GuestStore {
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  const o = isObject(data) && data.v === 1 ? data : {};
  return {
    guides: parseGuides(o.guides),
    settings: parseNotifySettings(o.settings),
  };
}

export const serializeGuestStore = (store: GuestStore): string =>
  JSON.stringify({ v: 1, ...store });

// ── 목록 ────────────────────────────────────────────────────

/** DB `notifications` 한 줄. */
export type StoredKind = "calc_done" | "calc_failed";
export type StoredNotice = {
  id: string;
  kind: StoredKind;
  at: string;
  read: boolean;
};

export type StartNotice = { seasonId: string; start: string; title: string };

export type FeedItem = {
  /** `row:<알림 번호>` · `guide:<이름>` · `start:<작기 줄 번호>` */
  key: string;
  category: NoticeCategory;
  todo: boolean;
  icon: "farm" | "info";
  title: string;
  body: string;
  action: string;
  href: string;
  /** 누르면 이동 대신 로그인 시트를 연다(`href` 는 로그인 뒤 갈 곳). */
  login: boolean;
  at: string;
  read: boolean;
};

export type FeedInput = {
  now: number;
  guest: boolean;
  settings: NotifySettings;
  rows: readonly StoredNotice[];
  /** 보여도 되는 안내 (농장을 등록했으면 `farmRegister` 가 없다). */
  guides: readonly GuideId[];
  state: NoticeState;
  /** 전에 닫은 종합 카드 이름 — 읽음으로 본다. */
  closed: readonly string[];
  /** ④ 물 화면 확인 줄과 같은 조건일 때만. */
  startConfirm: StartNotice | null;
};

const ROW_COPY: Record<
  StoredKind,
  Pick<FeedItem, "title" | "body" | "action" | "href">
> = {
  calc_done: {
    title: "새 값으로 바뀌었어요",
    body: "내 농장 계산이 끝났어요",
    action: "물 화면 보기",
    href: "/water",
  },
  calc_failed: {
    title: "계산하지 못했어요",
    body: `설정은 저장돼 있어요. ${PROGRESS_FAILED_RETRY}`,
    action: `${FARM_SETTINGS_NAME} 보기`,
    href: "/farm/settings",
  },
};

const REGISTER_HREF = `/farm/settings?from=${encodeURIComponent("/notifications")}`;

function guideItem(
  id: GuideId,
  guest: boolean,
): Omit<FeedItem, "key" | "at" | "read"> {
  if (id === "fontSize") {
    return {
      category: "info",
      todo: false,
      icon: "info",
      title: "글씨가 작으면 크게 볼 수 있어요",
      body: "글씨 크기를 내게 맞게 바꿔 보세요",
      action: "글씨 크기 바꾸기",
      href: "/font-size",
      login: false,
    };
  }
  return {
    category: "info",
    todo: true,
    icon: "farm",
    title: "내 농장을 등록해 보세요",
    body: `주소와 작목을 넣으면 내 밭의 오늘 물 상태를 볼 수 있어요${guest ? ". 로그인이 먼저 필요해요" : ""}`,
    action: guest ? "로그인하고 등록하기" : "농장 등록하기",
    href: REGISTER_HREF,
    login: guest,
  };
}

/** 알림 목록: 새것이 위, 30일 안의 것만. 설정을 끈 종류의 "그때 보여 주는 알림"은 빠진다. */
export function buildFeed(input: FeedInput): FeedItem[] {
  const { now, guest, settings, rows, guides, state, closed, startConfirm } =
    input;
  const items: FeedItem[] = rows.map((row) => ({
    key: `row:${row.id}`,
    category: "farm",
    todo: false,
    icon: "farm",
    ...ROW_COPY[row.kind],
    login: false,
    at: row.at,
    read: row.read,
  }));
  if (startConfirm && settings.todo) {
    items.push({
      key: `start:${startConfirm.seasonId}`,
      category: "farm",
      todo: true,
      icon: "farm",
      title: startConfirm.title,
      body: "맞다고 하면 판정이 더 정확해져요. 다르면 올해만 바꿀 수 있어요",
      action: "답하러 가기",
      href: "/water",
      login: false,
      // 시작일 0시 (한국)
      at: new Date(`${startConfirm.start}T00:00:00+09:00`).toISOString(),
      read: Boolean(state.startRead[startConfirm.seasonId]),
    });
  }
  if (settings.tips) {
    for (const id of GUIDE_IDS.filter((g) => guides.includes(g))) {
      const saved = state.guides[id];
      items.push({
        key: `guide:${id}`,
        ...guideItem(id, guest),
        at: saved?.since ?? new Date(now).toISOString(),
        read: Boolean(saved?.read) || closed.includes(id),
      });
    }
  }
  return items
    .filter((i) => now - Date.parse(i.at) <= KEEP_DAYS * DAY)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export const filterFeed = (
  items: readonly FeedItem[],
  filter: NoticeFilter,
): FeedItem[] => items.filter((i) => filter === "all" || i.category === filter);

/** 「오늘」 · 「이전」 — 한국 날짜로. */
export function groupFeed(items: readonly FeedItem[], now: number) {
  const today = koreanDate(new Date(now).toISOString());
  const isToday = (i: FeedItem) => koreanDate(i.at) >= today;
  return {
    today: items.filter(isToday),
    earlier: items.filter((i) => !isToday(i)),
  };
}

/** 「방금」 · 「오전 9:00」 · 「11월 29일」. */
export function timeLabel(at: string, now: number): string {
  const ms = Date.parse(at);
  if (now - ms < 60_000) return "방금";
  const day = koreanDate(at);
  if (day !== koreanDate(new Date(now).toISOString())) return monthDay(day);
  const kst = new Date(ms + 9 * 3_600_000);
  const h = kst.getUTCHours();
  const m = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${m}`;
}

/** 카드 오른쪽 위 시간. 시작일 확인은 시작일 0시라 오늘이면 「오늘」. */
export function itemTimeLabel(item: FeedItem, now: number): string {
  const label = timeLabel(item.at, now);
  return item.key.startsWith("start:") && /^오[전후] /.test(label)
    ? "오늘"
    : label;
}

export const unreadCount = (items: readonly FeedItem[]): number =>
  items.filter((i) => !i.read).length;

// ── 벨 ──────────────────────────────────────────────────────

export const badgeText = (count: number): string | null =>
  count <= 0 ? null : count > 9 ? "9+" : String(count);

/** 진행만 있고 안 읽음이 없으면 모래시계 점, 둘 다면 숫자가 이긴다. */
export function bellState(unread: number, pending: boolean) {
  const badge = badgeText(unread);
  const hourglass = pending && badge === null;
  return {
    badge,
    hourglass,
    label: badge
      ? `알림, 안 읽음 ${unread}개`
      : hourglass
        ? "알림, 계산 진행 중"
        : "알림",
  };
}

/** 내 계정 시트 「알림」 줄의 부제. */
export const runningSub = (pending: boolean): string | null =>
  pending ? "진행 중인 계산 1개" : null;

export const FOOT_MEMBER = `알림은 ${KEEP_DAYS}일 동안 보관해요`;
export const FOOT_GUEST = `이 기기에 ${KEEP_DAYS}일 동안 보관해요`;

// ── 쓰기 요청 ────────────────────────────────────────────────

/** `POST /auth/notifications` 가 받는 세 가지. */
export type NoticeAction =
  | { action: "read"; rows: string[]; guides: GuideId[]; seasons: string[] }
  | { action: "settings"; settings: NotifySettings }
  | { action: "merge"; guides: Guides };

const MAX_KEYS = 100;

/** 본문 검사. 정해진 칸 밖의 것이 있거나 모양이 틀리면 null. */
export function parseNoticeAction(
  raw: unknown,
  now: number,
): NoticeAction | null {
  if (!isObject(raw) || Object.keys(raw).length !== 2) return null;
  if (raw.action === "settings") {
    const settings = validateNotifySettings(raw.settings);
    return settings && { action: "settings", settings };
  }
  if (raw.action === "merge") {
    const guides = validateGuides(raw.guides, now);
    return guides && { action: "merge", guides };
  }
  const { keys } = raw;
  if (raw.action !== "read" || !Array.isArray(keys)) return null;
  if (keys.length === 0 || keys.length > MAX_KEYS) return null;
  const out = {
    action: "read" as const,
    rows: [] as string[],
    guides: [] as GuideId[],
    seasons: [] as string[],
  };
  for (const key of keys) {
    if (typeof key !== "string") return null;
    const [kind, id] = key.split(":");
    if (kind === "row" && SEASON_ID.test(id)) out.rows.push(id);
    else if (kind === "start" && SEASON_ID.test(id)) out.seasons.push(id);
    else if (kind === "guide" && isGuideId(id)) out.guides.push(id);
    else return null;
  }
  return out;
}

/** 안내 · 시작일 확인을 읽음으로. 처음 보는 안내는 지금 본 것으로 적는다. */
export function applyRead(
  state: NoticeState,
  guides: readonly GuideId[],
  seasons: readonly string[],
  now: number,
): NoticeState {
  const at = new Date(now).toISOString();
  const next: NoticeState = { ...state, guides: { ...state.guides } };
  for (const id of guides) {
    next.guides[id] = { since: state.guides[id]?.since ?? at, read: true };
  }
  return seasons.reduce((s, id) => withStartRead(s, id, at), next);
}
