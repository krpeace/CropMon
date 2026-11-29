"use client";

import { useEffect, useSyncExternalStore } from "react";

import type { FarmContext } from "@/domain/farm-context";
import type { Selection } from "@/domain/selection";

import { useMembersState } from "./members-state";

/**
 * 내 농장 맥락 (이슈 #220, 결정 0080). `GET /auth/farm` 한 번의 답을 칩 · 시트 · 자동 전환 · 권하기 카드가 같이 쓴다.
 * **로그인한 사람만** 부른다 — 비회원 · 회원제 끔은 요청이 없다. 기기에 저장하지 않고(메모리만), 농장 · 작물 설정을 저장하면 다시 읽는다.
 * 로그인 · 로그아웃은 화면 전체가 다시 열리므로 다른 사람의 값이 남지 않는다.
 */
export type FarmContextState =
  | { status: "idle" | "loading" | "error" }
  /** `farm` 이 null 이면 미등록이거나, 기본값을 잡을 수 없는 농장(포도 등). */
  | { status: "ready"; registered: boolean; farm: FarmContext | null };

const IDLE: FarmContextState = { status: "idle" };

let state: FarmContextState = IDLE;
let generation = 0;
const listeners = new Set<() => void>();

function set(next: FarmContextState) {
  state = next;
  for (const listener of listeners) listener();
}

/** 새로 읽는다. 앞의 값은 바로 버리고(옛 농장 값으로 옮기지 않게), 늦게 온 앞의 답은 쓰지 않는다. */
export function refreshFarmContext() {
  const mine = ++generation;
  set({ status: "loading" });
  fetch("/auth/farm", { cache: "no-store" })
    .then(async (res): Promise<FarmContextState> => {
      if (!res.ok) return { status: "error" };
      const body = (await res.json()) as {
        registered?: boolean;
        farm?: FarmContext | null;
      };
      return {
        status: "ready",
        registered: body.registered !== false,
        farm: body.farm ?? null,
      };
    })
    .catch((): FarmContextState => ({ status: "error" }))
    .then((next) => {
      if (mine === generation) set(next);
    });
}

/** 아직 안 읽었으면 읽는다. `retryError` 는 화면을 옮겼을 때만(동의를 마친 뒤 등) — 같은 화면에서 되풀이하지 않는다. */
export function ensureFarmContext(retryError = false) {
  if (state.status === "idle" || (retryError && state.status === "error")) {
    refreshFarmContext();
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}
const getState = () => state;
const getServerState = () => IDLE;

export function useFarmContext() {
  const signedIn = useMembersState().mode === "in";
  const current = useSyncExternalStore(subscribe, getState, getServerState);

  useEffect(() => {
    if (signedIn) ensureFarmContext();
  }, [signedIn]);

  return {
    signedIn,
    state: current,
    farm: signedIn && current.status === "ready" ? current.farm : null,
    /** 로그인했는데 아직 답을 모른다. */
    loading:
      signedIn && (current.status === "idle" || current.status === "loading"),
  };
}

/** 메뉴 링크에 실을 선택값: 주소에 지역 값이 없는 화면(더보기 · 설정)에서는 내 농장 값. */
export function useLinkSelection<T extends Selection | null>(
  selection: T,
  fromAddress: boolean,
): T | Selection {
  const { farm } = useFarmContext();
  return selection && !fromAddress && farm ? farm.selection : selection;
}
