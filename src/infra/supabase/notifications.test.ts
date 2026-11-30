import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  markNoticeRowsRead,
  readMyNotice,
  readNoticeRows,
  writeMyNotice,
} from "./notifications";

const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});
afterEach(() => vi.restoreAllMocks());

/** 부른 것을 적는 가짜 질의: 어떤 메서드든 이어 부를 수 있고 await 하면 result. */
function fake(result: unknown) {
  const calls: [string, unknown[]][] = [];
  const query: Record<string, unknown> = {};
  for (const name of [
    "select",
    "gte",
    "order",
    "limit",
    "update",
    "eq",
    "in",
    "is",
    "maybeSingle",
  ]) {
    query[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return query;
    };
  }
  query.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(result).then(resolve);
  const client = {
    from: (table: string) => {
      calls.push(["from", [table]]);
      return query;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("알림 읽기 · 쓰기", () => {
  it("줄은 네 열만, 30일 안, 새것부터 50줄", async () => {
    const { client, calls } = fake({
      data: [
        {
          notification_id: "a",
          kind: "calc_done",
          event_at: "2026-11-30T00:00:00Z",
          read_at: null,
        },
        {
          notification_id: "b",
          kind: "other",
          event_at: "2026-11-30T00:00:00Z",
          read_at: null,
        },
      ],
      error: null,
    });
    expect(await readNoticeRows(client, "2026-10-31T00:00:00Z")).toEqual({
      ok: true,
      rows: [
        {
          id: "a",
          kind: "calc_done",
          at: "2026-11-30T00:00:00Z",
          read: false,
        },
      ],
    });
    expect(calls).toEqual([
      ["from", ["notifications"]],
      ["select", ["notification_id, kind, event_at, read_at"]],
      ["gte", ["event_at", "2026-10-31T00:00:00Z"]],
      ["order", ["event_at", { ascending: false }]],
      ["limit", [50]],
    ]);
  });

  it("내 줄은 알림 두 열만 읽는다", async () => {
    const { client, calls } = fake({
      data: { notify_settings: { todo: false }, notice_state: null },
      error: null,
    });
    expect(await readMyNotice(client)).toEqual({
      ok: true,
      settings: { todo: false },
      state: null,
    });
    expect(calls).toContainEqual(["select", ["notify_settings, notice_state"]]);
  });

  it("쓰기는 자기 줄에만, 0줄이면 no-row", async () => {
    const { client, calls } = fake({ data: [], error: null });
    expect(await writeMyNotice(client, "u1", { notice_state: { v: 1 } })).toBe(
      "no-row",
    );
    expect(calls).toContainEqual(["update", [{ notice_state: { v: 1 } }]]);
    expect(calls).toContainEqual(["eq", ["user_id", "u1"]]);
  });

  it("읽음 표시는 read_at 만, 아직 안 읽은 줄만", async () => {
    const { client, calls } = fake({ data: null, error: null });
    expect(
      await markNoticeRowsRead(client, ["a", "b"], "2026-11-30T00:00:00Z"),
    ).toBe("ok");
    expect(calls).toEqual([
      ["from", ["notifications"]],
      ["update", [{ read_at: "2026-11-30T00:00:00Z" }]],
      ["in", ["notification_id", ["a", "b"]]],
      ["is", ["read_at", null]],
    ]);
  });

  it("오류는 코드만 기록하고 던지지 않는다", async () => {
    const log = quiet();
    const { client } = fake({
      data: null,
      error: { code: "42P01", message: "secret@example.invalid" },
    });
    expect(await readNoticeRows(client, "x")).toEqual({ ok: false });
    expect(await readMyNotice(client)).toEqual({ ok: false });
    expect(await writeMyNotice(client, "u1", {})).toBe("error");
    expect(await markNoticeRowsRead(client, ["a"], "x")).toBe("error");
    expect(JSON.stringify(log.mock.calls)).toContain("42P01");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret@");
  });
});
