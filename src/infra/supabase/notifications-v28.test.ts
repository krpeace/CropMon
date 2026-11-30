import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/** 데이터 계약 v2.8 알림 센터 (이슈 #240, 결정 0085) — SQL · 문서 글자 검사. */
const ROOT = process.cwd();
const read = (path: string) =>
  existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), "utf8") : "";
const flat = (sql: string) =>
  sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const NAME = "20261201000000_data_contract_v2_8_notifications.sql";
const SQL = flat(read(`supabase/migrations/${NAME}`));
const CHECK = flat(read("supabase/checks/v2_8_notifications_check.sql"));
const ROLLBACK = flat(read("supabase/checks/v2_8_notifications_rollback.sql"));
const CONTRACT = read("docs/DATA_CONTRACT.md");
const DECISION = read("docs/decisions/0085-notification-center.md");

const fn = (name: string) =>
  SQL.match(
    new RegExp(`create or replace function ${name}\\(.*?\\$\\$;`),
  )?.[0] ?? "";
const table =
  SQL.match(
    /create table if not exists public\.notifications \((.*?)\);/,
  )?.[1] ?? "";

describe("public.notifications 표", () => {
  it("끝 · 실패 두 가지만, 문구 칸 없음, 같은 사건은 한 줄, 탈퇴 연쇄", () => {
    expect(table).toContain(
      "user_id uuid not null references public.members (user_id) on delete cascade",
    );
    expect(table).toContain(
      "farm_id uuid not null references public.farms (farm_id) on delete cascade",
    );
    expect(table).toContain(
      "kind text not null check (kind in ('calc_done', 'calc_failed'))",
    );
    expect(table).toContain("unique (farm_id, requested_at)");
    expect(table).not.toMatch(/\b(title|body|message|address|lat|lon)\b/);
  });

  it("RLS: 회원은 본인 줄 읽기 · 지우기, 고치기는 read_at 만, 넣기 권한 없음, anon 없음", () => {
    expect(SQL).toContain(
      "alter table public.notifications enable row level security",
    );
    expect(SQL).toContain(
      "revoke all on public.notifications from anon, authenticated",
    );
    expect(SQL).toContain(
      "grant select, delete on public.notifications to authenticated",
    );
    expect(SQL).toContain(
      "grant update (read_at) on public.notifications to authenticated",
    );
    expect(SQL).not.toMatch(/grant [^;]*insert[^;]*public\.notifications/);
    expect(SQL).not.toMatch(/public\.notifications to [^;]*anon/);
    const policies = SQL.match(
      /create policy "[^"]+" on public\.notifications for \w+ to authenticated [^;]+;/g,
    );
    expect(policies).toHaveLength(3);
    for (const p of policies ?? []) {
      expect(p).toContain("auth.uid() = user_id");
    }
    expect(policies?.join(" ")).toContain("with check (auth.uid() = user_id)");
  });
});

describe("user_requested — 시스템이 만든 요청은 알림을 쌓지 않는다", () => {
  const body = fn("public\\.farm_calc_mark_requester");

  it("열이 있고, requested_at 이 바뀔 때만 한 줄 규칙으로 정한다", () => {
    expect(SQL).toContain(
      "alter table public.farm_calc_status add column if not exists user_requested boolean not null default false",
    );
    expect(body).toContain(
      "new.user_requested := (auth.uid() is not null) or (old.requested_at is not null and (old.done_at is null or old.requested_at > old.done_at) and old.user_requested)",
    );
    expect(body).toContain(
      "new.requested_at is distinct from old.requested_at",
    );
    expect(body).toContain("set search_path = ''");
  });

  it("croplib-dp 모양의 upsert 에는 걸리지 않게 UPDATE OF requested_at (INSERT 는 요청이 있을 때만)", () => {
    expect(SQL).toContain(
      "create trigger farm_calc_status_mark_requester before insert or update of requested_at on public.farm_calc_status",
    );
    expect(body).toContain("if new.requested_at is not null then");
  });

  it("touch_farm_calc 는 고치지 않는다", () => {
    expect(SQL).not.toContain("function public.touch_farm_calc");
  });
});

describe("알림 트리거", () => {
  const body = fn("public\\.farm_calc_notify");

  it("대기 → 끝 전환 + ok/failed + 회원 요청일 때만", () => {
    const trigger =
      SQL.match(/create trigger farm_calc_status_notify .*?;/)?.[0] ?? "";
    expect(trigger).toContain("after update on public.farm_calc_status");
    expect(trigger).toContain(
      "when ( new.user_requested and new.result in ('ok', 'failed') and old.requested_at is not null and (old.done_at is null or old.requested_at > old.done_at) and new.done_at >= new.requested_at )",
    );
  });

  it("security definer · search_path 비움 · 실행 권한 회수", () => {
    expect(body).toContain("security definer");
    expect(body).toContain("set search_path = ''");
    expect(SQL).toContain(
      "revoke all on function public.farm_calc_notify() from public, anon, authenticated, service_role",
    );
    expect(SQL).toContain(
      "revoke all on function public.farm_calc_mark_requester() from public, anon, authenticated, service_role",
    );
  });

  it("예외 잡기는 알림 insert 한 문장만 감싼다", () => {
    const inner = body.split("as $$")[1] ?? "";
    const guarded = inner.match(/begin (insert into .*?) exception/)?.[1] ?? "";
    expect(guarded.startsWith("insert into public.notifications")).toBe(true);
    // 그 안에 문장은 하나
    expect(guarded.split(";").filter((s) => s.trim())).toHaveLength(1);
    expect(guarded).toContain("on conflict (farm_id, requested_at) do nothing");
    expect(guarded).toContain("m.notify_settings -> 'farmcalc'");
    expect(inner).toContain("raise warning");
  });
});

describe("members 두 열", () => {
  it("본인이 고칠 수 있고 허용 키 · 크기만 받는다", () => {
    expect(SQL).toContain(
      "alter table public.members add column if not exists notify_settings jsonb",
    );
    expect(SQL).toContain(
      "alter table public.members add column if not exists notice_state jsonb",
    );
    expect(SQL).toContain(
      "grant update (notify_settings, notice_state) on public.members to authenticated",
    );
    expect(SQL).toContain("members_notify_settings_shape");
    expect(SQL).toContain("members_notice_state_shape");
    expect(fn("public\\.is_valid_notify_settings")).toContain(
      "array['farmcalc', 'todo', 'service', 'tips']",
    );
    const state = fn("public\\.is_valid_notice_state");
    expect(state).toContain("array['v', 'guides', 'startread']");
    expect(state).toContain("array['fontsize', 'farmregister']");
    expect(SQL).toContain("pg_column_size(notice_state) <= 4096");
  });
});

describe("30일 정리", () => {
  it("새 함수 + 하루 한 번 예약, 계정 지우는 함수는 그대로", () => {
    const body = fn("ops\\.cleanup_notifications");
    expect(body).toContain(
      "delete from public.notifications where event_at < now() - interval '30 days'",
    );
    expect(body).toContain("security definer");
    expect(body).toContain("set search_path = ''");
    expect(SQL).toContain(
      "revoke all on function ops.cleanup_notifications() from public, anon, authenticated, service_role",
    );
    expect(SQL).toContain(
      "select cron.schedule('ops-cleanup-notifications', '17 18 * * *'",
    );
    expect(SQL).not.toContain("function ops.cleanup_accounts");
  });
});

describe("여러 번 실행 · 확인 · 되돌리기", () => {
  it("다시 실행해도 오류가 없게 쓴다", () => {
    expect(SQL).not.toMatch(/create table (?!if not exists)/);
    expect(SQL).not.toMatch(/add column (?!if not exists)/);
    for (const m of SQL.matchAll(/create trigger (\w+) /g)) {
      expect(SQL, m[1]).toContain(`drop trigger if exists ${m[1]} on`);
    }
    for (const m of SQL.matchAll(/create policy ("[^"]+") on/g)) {
      expect(SQL, m[1]).toContain(`drop policy if exists ${m[1]} on`);
    }
    for (const m of SQL.matchAll(/add constraint (\w+) /g)) {
      expect(SQL, m[1]).toContain(`drop constraint if exists ${m[1]}`);
    }
  });

  it("확인 SQL: 되돌려지는 블록에서 핵심 경우를 모두 본다", () => {
    expect(CHECK).toContain("v2_8_check_rollback");
    expect(CHECK).toContain("'all_ok'");
    expect(CHECK).toContain("cropmon.skip_wake");
    for (const word of [
      "정기 계산",
      "시스템 요청",
      "계산 중 다시 요청",
      "회원 요청 → 끝 → 시스템 요청 → 끝",
      "croplib-dp 모양의 upsert",
      "설정 끔",
      "남의 줄",
      "read_at",
      "탈퇴",
      "30일",
    ]) {
      expect(
        read("supabase/checks/v2_8_notifications_check.sql"),
        word,
      ).toContain(word);
    }
  });

  it("되돌리기: 예약 · 트리거 · 함수 · 표 · 열", () => {
    for (const s of [
      "cron.unschedule",
      "drop trigger if exists farm_calc_status_notify",
      "drop trigger if exists farm_calc_status_mark_requester",
      "drop table if exists public.notifications",
      "drop column if exists user_requested",
      "drop column if exists notify_settings",
      "drop column if exists notice_state",
      "drop function if exists ops.cleanup_notifications()",
    ]) {
      expect(ROLLBACK, s).toContain(s);
    }
  });
});

describe("계약서 v2.8 · 결정 0085", () => {
  it("변경 기록과 표 설명이 있다", () => {
    expect(CONTRACT).toContain("- **v2.8:**");
    expect(CONTRACT).toContain("### `public.notifications`");
    expect(CONTRACT).toContain("user_requested");
    expect(CONTRACT).toContain("notice_state");
    expect(CONTRACT).toMatch(/\| v2\.8\s+\|/);
    expect(DECISION).toContain("user_requested");
  });
});
