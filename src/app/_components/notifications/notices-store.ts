"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";

import { NOTICE_CLOSED_KEY, parseClosedNotices } from "@/domain/notice";
import {
  applyRead,
  buildFeed,
  DEFAULT_NOTIFY,
  EMPTY_NOTICE_STATE,
  GUEST_STORE_KEY,
  GUIDE_IDS,
  mergeGuides,
  missingGuides,
  parseGuestStore,
  parseNoticeAction,
  serializeGuestStore,
  unreadCount,
  type FeedItem,
  type GuestStore,
  type Guides,
  type NotifySettings,
} from "@/domain/notifications";
import type { NotificationsData } from "@/services/notifications";

import { useMembersState } from "../shell/members-state";
import { useClosedNotices } from "../shell/notice-store";
import { showToast } from "../ui/Toast";

/**
 * 벨 · 알림 센터 · PC 팝오버가 같이 쓰는 알림 값 (이슈 #240, 결정 0085).
 * - **회원**: `GET /auth/notifications` 한 번을 같이 쓴다. 서버를 아끼려고 **처음 한 번 · 센터(팝오버)를 열 때 · 탭으로 돌아올 때 ·
 *   저장 직후 · 계산 반영 중(30초 × 10 → 60초 × 10)** 에만 다시 읽는다. 화면을 옮길 때마다 부르지 않는다.
 * - **비회원**: 서버를 부르지 않는다. 안내의 처음 본 때 · 읽음과 스위치를 기기(localStorage)에 둔다.
 *   로그인(+동의) 뒤 처음 읽을 때 읽음 상태를 계정에 합치고(읽음 우선), 성공하면 기기 것을 지운다.
 */
type Member = {
  status: "idle" | "loading" | "ready" | "error" | "consent";
  /** 다시 읽는 동안에도 앞의 값을 둔다(벨 숫자가 깜박이지 않게). */
  data: NotificationsData | null;
};

type State = {
  member: Member;
  /** 목록의 "지금" — 값을 읽거나 고칠 때마다 새로. 0 = 아직 모름. */
  now: number;
  stalled: boolean;
};

const START: State = {
  member: { status: "idle", data: null },
  now: 0,
  stalled: false,
};

let state: State = START;
let generation = 0;
let loadedAt = 0;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

// ── 비회원 기기 저장 ─────────────────────────────────────────

/** 저장소가 막혀 있으면 이번 화면 동안만 메모리에 둔다. */
let memoryRaw: string | null = null;

function readGuestRaw(): string | null {
  if (memoryRaw !== null) return memoryRaw;
  try {
    return localStorage.getItem(GUEST_STORE_KEY);
  } catch {
    return null;
  }
}

function writeGuest(store: GuestStore) {
  const raw = serializeGuestStore(store);
  try {
    localStorage.setItem(GUEST_STORE_KEY, raw);
    memoryRaw = null;
  } catch {
    memoryRaw = raw;
  }
  set({ now: Date.now() });
}

function removeGuest() {
  memoryRaw = null;
  try {
    localStorage.removeItem(GUEST_STORE_KEY);
  } catch {
    // 저장소가 막혀 있으면 지울 것도 없다
  }
}

const closedNow = () => {
  try {
    return parseClosedNotices(localStorage.getItem(NOTICE_CLOSED_KEY));
  } catch {
    return [];
  }
};

function ensureGuest() {
  const store = parseGuestStore(readGuestRaw());
  const now = Date.now();
  const missing = missingGuides(
    GUIDE_IDS,
    { ...EMPTY_NOTICE_STATE, guides: store.guides },
    closedNow(),
    now,
  );
  if (Object.keys(missing).length > 0) {
    writeGuest({ ...store, guides: mergeGuides(store.guides, missing) });
  } else if (state.now === 0) {
    set({ now });
  }
}

// ── 회원 ────────────────────────────────────────────────────

/** 쓰기는 한 줄로 세운다(내 줄을 읽고 고쳐 쓰는 두 요청이 서로 덮지 않게). */
let queue: Promise<unknown> = Promise.resolve();

function post(body: unknown): Promise<boolean> {
  const next = queue.then(async () => {
    try {
      const res = await fetch("/auth/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      await res.text().catch(() => "");
      return res.status === 204;
    } catch {
      return false;
    }
  });
  queue = next;
  return next;
}

const setData = (data: NotificationsData) =>
  set({ member: { status: "ready", data }, now: Date.now() });

const eligible = (registered: boolean) =>
  GUIDE_IDS.filter((id) => id !== "farmRegister" || !registered);

/** 처음 본 안내를 적고, 비회원일 때의 기기 읽음 상태를 계정에 합친다. */
let syncing = false;
async function sync(data: NotificationsData) {
  if (syncing) return;
  const raw = readGuestRaw();
  const device: Guides = parseGuestStore(raw).guides;
  const now = Date.now();
  const add = mergeGuides(
    device,
    missingGuides(
      eligible(data.registered),
      { ...data.state, guides: mergeGuides(data.state.guides, device) },
      closedNow(),
      now,
    ),
  );
  if (Object.keys(add).length === 0) {
    if (raw !== null) removeGuest();
    return;
  }
  // 앞날의 시각처럼 서버가 거절할 값은 보내기 전에 거른다
  if (!parseNoticeAction({ action: "merge", guides: add }, now)) return;
  syncing = true;
  const ok = await post({ action: "merge", guides: add });
  syncing = false;
  if (!ok) return; // 다음에 읽을 때 다시 한다. 기기 값은 남긴다
  if (raw !== null) removeGuest();
  const current = state.member.data;
  if (current) {
    setData({
      ...current,
      state: {
        ...current.state,
        guides: mergeGuides(current.state.guides, add),
      },
    });
  }
}

async function load() {
  const mine = ++generation;
  set({ member: { status: "loading", data: state.member.data } });
  let next: Member;
  try {
    const res = await fetch("/auth/notifications", { cache: "no-store" });
    if (res.ok) {
      next = {
        status: "ready",
        data: (await res.json()) as NotificationsData,
      };
    } else {
      await res.text().catch(() => "");
      next =
        res.status === 403
          ? { status: "consent", data: null }
          : { status: "error", data: state.member.data };
    }
  } catch {
    next = { status: "error", data: state.member.data };
  }
  if (mine !== generation) return;
  loadedAt = Date.now();
  set({ member: next, now: loadedAt });
  if (next.status === "ready" && next.data) void sync(next.data);
}

/** 다시 읽는다. 알림을 쓰지 않는 화면(비회원 · 끔)에서는 아무것도 하지 않는다. */
export function refreshNotices() {
  const { status } = state.member;
  if (status === "idle" || status === "consent") return;
  void load();
}

/** 탭으로 돌아왔을 때: 방금 읽었으면 다시 부르지 않는다. */
export function refreshNoticesIfStale(ms = 60_000) {
  if (Date.now() - loadedAt >= ms) refreshNotices();
}

export const setNoticesStalled = (stalled: boolean) => {
  if (state.stalled !== stalled) set({ stalled });
};

/** 센터 · 팝오버를 열 때: 이미 읽었으면 한 번 더 읽는다(처음 읽기 · 읽는 중이면 그대로). */
export function openedNotices() {
  const { status } = state.member;
  if (status === "ready" || status === "error") void load();
}

// ── 화면이 쓰는 모양 ─────────────────────────────────────────

const getState = () => state;
const getServerState = () => START;

export function useNotices() {
  const mode = useMembersState().mode;
  const current = useSyncExternalStore(subscribe, getState, getServerState);
  const guestRaw = useSyncExternalStore(subscribe, readGuestRaw, () => null);
  const closed = useClosedNotices();

  useEffect(() => {
    if (mode === "in" && state.member.status === "idle") void load();
    if (mode === "anon") ensureGuest();
  }, [mode]);

  const guest = useMemo(() => parseGuestStore(guestRaw), [guestRaw]);
  const data = mode === "in" ? current.member.data : null;
  const settings: NotifySettings =
    mode === "anon" ? guest.settings : (data?.settings ?? DEFAULT_NOTIFY);
  const { now } = current;

  const items: FeedItem[] = useMemo(() => {
    if (now === 0) return [];
    if (mode === "anon") {
      return buildFeed({
        now,
        guest: true,
        settings: guest.settings,
        rows: [],
        guides: GUIDE_IDS,
        state: { ...EMPTY_NOTICE_STATE, guides: guest.guides },
        closed,
        startConfirm: null,
      });
    }
    if (!data) return [];
    return buildFeed({
      now,
      guest: false,
      settings: data.settings,
      rows: data.rows,
      guides: eligible(data.registered),
      state: data.state,
      closed,
      startConfirm: data.startConfirm,
    });
  }, [now, mode, guest, data, closed]);

  return {
    mode,
    /** 보일 값을 안다. */
    ready: mode === "anon" ? now > 0 : data !== null,
    failed: mode === "in" && current.member.status === "error",
    items,
    unread: unreadCount(items),
    pending: data?.calc?.pending ?? false,
    times: data?.calc?.times ?? null,
    stalled: current.stalled,
    settings,
    /** 스위치를 알고 있는가 — 모르면 「끝나면 알림으로」를 약속하지 않는다. */
    canPromise: data !== null && data.settings.farmCalc,
    now,
  };
}

/** 읽음으로. 화면은 바로 바꾸고 저장은 뒤에서 한다. */
export function markRead(items: readonly FeedItem[]) {
  const keys = items.filter((i) => !i.read).map((i) => i.key);
  if (keys.length === 0) return;
  const ids = (prefix: string) =>
    keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
  const now = Date.now();
  const guides = GUIDE_IDS.filter((g) => ids("guide:").includes(g));
  const data = state.member.data;
  if (!data) {
    const store = parseGuestStore(readGuestRaw());
    const next = applyRead(
      { ...EMPTY_NOTICE_STATE, guides: store.guides },
      guides,
      [],
      now,
    );
    writeGuest({ ...store, guides: next.guides });
    return;
  }
  const rows = new Set(ids("row:"));
  setData({
    ...data,
    rows: data.rows.map((r) => (rows.has(r.id) ? { ...r, read: true } : r)),
    state: applyRead(data.state, guides, ids("start:"), now),
  });
  void post({ action: "read", keys: keys.slice(0, 100) });
}

export const SETTINGS_FAILED = "저장하지 못했어요. 잠시 뒤 다시 해 주세요";

export function saveNotifySettings(settings: NotifySettings, guest: boolean) {
  if (guest) {
    writeGuest({ ...parseGuestStore(readGuestRaw()), settings });
    return;
  }
  const data = state.member.data;
  if (!data) return;
  const before = data.settings;
  setData({ ...data, settings });
  void post({ action: "settings", settings }).then((ok) => {
    if (ok || !state.member.data) return;
    setData({ ...state.member.data, settings: before });
    showToast(SETTINGS_FAILED);
  });
}
