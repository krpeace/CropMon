import type { SupabaseClient } from "@supabase/supabase-js";

import type { StoredNotice } from "@/domain/notifications";

import { logAuthError } from "./auth-log";

/**
 * 알림 읽기 · 쓰기 (이슈 #240, 데이터 계약 v2.8, 결정 0085). Next.js 를 모른다(결정 0033) — 로그인한 사람의 쿠키 세션 클라이언트를 받는다.
 * 자기 줄만 보이고 쓸 수 있는 것은 DB 의 RLS · 열 권한이 지킨다. 알림 줄은 DB 트리거만 넣고, 여기서는 읽음 표시(`read_at`)만 고친다.
 * 서버 기록에는 단계와 오류 코드만. 던지지 않는다.
 */
const MAX_ROWS = 50;
const KINDS = ["calc_done", "calc_failed"];

type Row = Record<string, unknown>;

export async function readNoticeRows(
  client: SupabaseClient,
  since: string,
): Promise<{ ok: true; rows: StoredNotice[] } | { ok: false }> {
  try {
    const { data, error } = await client
      .from("notifications")
      .select("notification_id, kind, event_at, read_at")
      .gte("event_at", since)
      .order("event_at", { ascending: false })
      .limit(MAX_ROWS);
    if (error) {
      logAuthError("notices/read-rows", error.code);
      return { ok: false };
    }
    return {
      ok: true,
      rows: ((data ?? []) as Row[])
        .filter((r) => KINDS.includes(String(r.kind)))
        .map((r) => ({
          id: String(r.notification_id),
          kind: r.kind as StoredNotice["kind"],
          at: String(r.event_at),
          read: r.read_at !== null,
        })),
    };
  } catch {
    logAuthError("notices/read-rows");
    return { ok: false };
  }
}

/** 자기 `members` 줄의 알림 두 열. 값은 DB 그대로 (모양은 domain 이 거른다). */
export async function readMyNotice(
  client: SupabaseClient,
): Promise<{ ok: true; settings: unknown; state: unknown } | { ok: false }> {
  try {
    const { data, error } = await client
      .from("members")
      .select("notify_settings, notice_state")
      .maybeSingle();
    if (error) {
      logAuthError("notices/read-member", error.code);
      return { ok: false };
    }
    const row = data as Row | null;
    return {
      ok: true,
      settings: row?.notify_settings ?? null,
      state: row?.notice_state ?? null,
    };
  } catch {
    logAuthError("notices/read-member");
    return { ok: false };
  }
}

export async function writeMyNotice(
  client: SupabaseClient,
  userId: string,
  row: { notify_settings?: object; notice_state?: object },
): Promise<"ok" | "no-row" | "error"> {
  try {
    const { data, error } = await client
      .from("members")
      .update(row)
      .eq("user_id", userId)
      .select("user_id");
    if (error) {
      logAuthError("notices/write-member", error.code);
      return "error";
    }
    return Array.isArray(data) && data.length > 0 ? "ok" : "no-row";
  } catch {
    logAuthError("notices/write-member");
    return "error";
  }
}

export async function markNoticeRowsRead(
  client: SupabaseClient,
  ids: readonly string[],
  at: string,
): Promise<"ok" | "error"> {
  try {
    const { error } = await client
      .from("notifications")
      .update({ read_at: at })
      .in("notification_id", [...ids])
      .is("read_at", null);
    if (error) {
      logAuthError("notices/mark-read", error.code);
      return "error";
    }
    return "ok";
  } catch {
    logAuthError("notices/mark-read");
    return "error";
  }
}
