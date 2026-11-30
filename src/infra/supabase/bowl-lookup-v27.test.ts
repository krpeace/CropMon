import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/** 데이터 계약 v2.7 물그릇 미리보기 값 표 farm_bowl_lookup (이슈 #234, 결정 0082) — SQL · 문서 글자 검사. */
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

const NAME = "20261130000000_data_contract_v2_7_bowl_lookup.sql";
const SQL = flat(read(`supabase/migrations/${NAME}`));
const CHECK = flat(read("supabase/checks/v2_7_bowl_lookup_check.sql"));
const ROLLBACK = flat(read("supabase/checks/v2_7_bowl_lookup_rollback.sql"));
const CONTRACT = read("docs/DATA_CONTRACT.md");
const DECISION = read("docs/decisions/0082-bowl-preview-lookup.md");

const body =
  SQL.match(
    /create table if not exists public\.farm_bowl_lookup \((.*?)\);/,
  )?.[1] ?? "";

describe("farm_bowl_lookup 표 (v2.7)", () => {
  it("마이그레이션 파일이 있고 바로 뒤는 v2.8 이다 (그 사이에 다른 파일 없음)", () => {
    expect(SQL.length).toBeGreaterThan(0);
    const files = readdirSync(join(ROOT, "supabase/migrations")).sort();
    expect(files[files.indexOf(NAME) + 1]).toBe(
      "20261201000000_data_contract_v2_8_notifications.sql",
    );
  });

  it("작물 × 흙 × 뿌리 깊이가 키이고, 작물 · 흙 사전을 가리킨다", () => {
    expect(body).toContain(
      "crop_id text not null references public.crops (crop_id)",
    );
    expect(body).toContain(
      "soil_code text not null references public.soil_types (soil_code)",
    );
    expect(body).toContain("primary key (crop_id, soil_code, zr_m)");
    for (const c of [
      "zr_m numeric not null",
      "taw_mm numeric not null",
      "raw_mm numeric not null",
      "updated_at timestamptz not null default now()",
    ]) {
      expect(body, c).toContain(c);
    }
  });

  it("검사: TAW > 0, 0 < RAW ≤ TAW, 뿌리 깊이 6가지, 작물 공통은 0.5 줄만", () => {
    expect(body).toContain("check (taw_mm > 0)");
    expect(body).toContain("check (raw_mm > 0 and raw_mm <= taw_mm)");
    expect(body).toContain("check (zr_m in (0.3, 0.5, 0.8, 1.0, 1.2, 1.5))");
    expect(body).toContain("check (crop_id <> 'common' or zr_m = 0.5)");
  });

  it("RLS · 누구나 읽기 · 회원 · 비회원 쓰기 권한과 쓰기 정책 없음", () => {
    for (const phrase of [
      "alter table public.farm_bowl_lookup enable row level security;",
      "revoke all on public.farm_bowl_lookup from anon, authenticated;",
      "grant select on public.farm_bowl_lookup to anon, authenticated;",
      'drop policy if exists "farm_bowl_lookup 누구나 읽기" on public.farm_bowl_lookup;',
    ]) {
      expect(SQL, phrase).toContain(phrase);
    }
    expect(SQL).toMatch(
      /create policy "farm_bowl_lookup 누구나 읽기" on public\.farm_bowl_lookup for select to anon, authenticated using \(true\);/,
    );
    expect(SQL).not.toMatch(
      /grant (insert|update|delete|truncate|all)[^;]*farm_bowl_lookup/,
    );
    expect(SQL).not.toMatch(
      /create policy "[^"]+" on public\.farm_bowl_lookup for (insert|update|delete|all)/,
    );
  });

  it("고칠 때 updated_at 을 지금으로 바꾸고, 여러 번 실행해도 된다", () => {
    expect(SQL).toContain(
      "drop trigger if exists farm_bowl_lookup_set_updated_at on public.farm_bowl_lookup;",
    );
    expect(SQL).toContain(
      "create trigger farm_bowl_lookup_set_updated_at before update on public.farm_bowl_lookup for each row execute function public.set_updated_at();",
    );
  });

  it("값은 넣지 않는다 (croplib-dp 가 쓴다)", () => {
    expect(SQL).not.toMatch(/insert into public\.farm_bowl_lookup/);
  });
});

describe("확인 · 되돌리기 SQL (사용자가 SQL Editor 에서 실행)", () => {
  it("확인 SQL 은 읽기만 하고 all_ok 를 낸다", () => {
    expect(CHECK).toContain("all_ok");
    expect(CHECK).toContain("public.farm_bowl_lookup");
    expect(CHECK).not.toMatch(/\b(insert|update|delete|drop|alter)\b /);
  });

  it("되돌리기 SQL 은 표 하나만 지운다", () => {
    expect(ROLLBACK).toContain("drop table if exists public.farm_bowl_lookup;");
    expect(ROLLBACK.match(/drop table/g)).toHaveLength(1);
  });
});

describe("계약서 v2.7 · 결정 0082", () => {
  const section =
    CONTRACT.split("### `public.farm_bowl_lookup`")[1]?.split(/\n### /)[0] ??
    "";

  it("변경 기록과 표 목록에 v2.7 이 있다", () => {
    expect(CONTRACT).toMatch(/\*\*v2\.7:\*\*/);
    expect(CONTRACT).toMatch(/\| v2\.7 +\| 2026-11-30 \|/);
    expect(CONTRACT).toMatch(/\| `farm_bowl_lookup` \(v2\.7\) +\|/);
  });

  it("표 절에 열 · 누가 쓰나 · 공통 0.5 줄 · 같은 함수 · 빈 표 동작이 적혀 있다", () => {
    expect(section.length).toBeGreaterThan(0);
    for (const c of [
      "`crop_id`",
      "`soil_code`",
      "`zr_m`",
      "`taw_mm`",
      "`raw_mm`",
      "`updated_at`",
    ]) {
      expect(section, c).toContain(c);
    }
    expect(section).toContain("croplib-dp");
    expect(section).toContain("농장 계산과 같은 함수");
    expect(section).toContain("0.5");
    expect(section).toContain("비어 있으면");
    expect(section).toContain("`farms_zr_m_choice`");
  });

  it("croplib-dp 할 일이 적혀 있다", () => {
    const v27 = CONTRACT.split("- **v2.7:**")[1]?.split("\n")[0] ?? "";
    expect(v27).toContain("**croplib-dp가 할 일:**");
  });

  it("결정 0082: 미리보기는 DB 표 읽기, 화면은 계산하지 않는다", () => {
    expect(DECISION).toContain("farm_bowl_lookup");
    expect(DECISION).toContain("계산하지 않");
  });
});
