"use client";

import { useState } from "react";

import {
  ADDRESS_QUERY_MAX,
  ADDRESS_QUERY_MIN,
  type AddressCandidate,
  type AddressSearchResult,
} from "@/domain/address";
import { type FarmInput, nearestFarmStations } from "@/domain/farm-settings";
import type { FarmStation } from "@/services/farm-view";

type Search =
  | { kind: "idle" | "loading" | "empty" | "failed" }
  | { kind: "results"; results: AddressCandidate[] };

const FAILED_TEXT =
  "주소를 찾지 못했어요. 적은 주소를 그대로 쓰고, 가까운 지점은 직접 골라 주세요.";

/**
 * 주소 칸: 글을 넣고 [찾기] → 후보(도로명 · 지번) → 고르면 법정동 코드 · 좌표 · 가장 가까운 운영 지점까지 채운다.
 * 검색이 안 되면(키 없음 · 카카오 실패) 적은 글만 주소로 두고 지점은 직접 고른다 — 화면이 멈추지 않는다.
 * 주소는 **POST 본문**으로만 우리 서버에 보낸다(주소창 값에 넣지 않는다).
 */
export function AddressField({
  address,
  stations,
  onChange,
}: {
  address: string;
  stations: readonly FarmStation[];
  onChange: (patch: Partial<FarmInput>) => void;
}) {
  const [editing, setEditing] = useState(address === "");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<Search>({ kind: "idle" });
  const word = query.trim();

  const close = () => {
    setEditing(false);
    setQuery("");
    setSearch({ kind: "idle" });
  };

  /** 좌표를 모르는 주소: 글만 두고 지점은 비워 직접 고르게 한다. */
  const keepTyped = () => {
    onChange({
      address: word,
      bjdCode: null,
      lat: null,
      lon: null,
      stnId: "",
    });
  };

  const run = async () => {
    if (word.length < ADDRESS_QUERY_MIN) return;
    setSearch({ kind: "loading" });
    let result: AddressSearchResult = { ok: false };
    try {
      const res = await fetch("/api/address", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: word }),
      });
      if (res.ok) result = (await res.json()) as AddressSearchResult;
    } catch {
      // 아래에서 "직접 고르기"로 안내한다
    }
    if (!result.ok) {
      setSearch({ kind: "failed" });
      keepTyped();
    } else if (result.results.length === 0) {
      setSearch({ kind: "empty" });
    } else if (result.results.length === 1) {
      // 후보가 하나뿐이면 바로 고른다 — 눌러야 하는 줄을 못 알아봐 막히는 일이 없게(틀리면 「바꾸기」, 이슈 #269)
      choose(result.results[0]);
    } else {
      setSearch({ kind: "results", results: result.results });
    }
  };

  const choose = (c: AddressCandidate) => {
    const nearest = nearestFarmStations(c.lat, c.lon, stations)[0];
    onChange({
      address: c.road ?? c.jibun ?? word,
      bjdCode: c.bjdCode,
      lat: c.lat,
      lon: c.lon,
      stnId: nearest ? String(nearest.item.id) : "",
    });
    close();
  };

  if (!editing) {
    return (
      <div className="rounded-row bg-tile flex min-h-13 items-center gap-2 pl-3.5">
        <span className="text-17 min-w-0 flex-1 py-2">{address}</span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-16 text-brand-ink fh-44 flex-none cursor-pointer px-3.5 font-bold"
        >
          바꾸기
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          aria-label="주소"
          value={query}
          maxLength={ADDRESS_QUERY_MAX}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void run();
            }
          }}
          placeholder="예: 춘천시 신북읍 천전리"
          className="rounded-row bg-tile text-17 fh-48 min-w-0 flex-1 px-3.5"
        />
        <button
          type="button"
          onClick={() => void run()}
          disabled={
            word.length < ADDRESS_QUERY_MIN || search.kind === "loading"
          }
          className="bg-brand-ink/10 text-16 text-brand-ink fh-48 flex-none cursor-pointer rounded-full px-4 font-bold disabled:opacity-45"
        >
          찾기
        </button>
        {address !== "" && (
          <button
            type="button"
            onClick={close}
            className="text-15 text-ink-2/85 fh-48 flex-none cursor-pointer px-1"
          >
            그만
          </button>
        )}
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {search.kind === "loading" && (
          <p className="text-14 text-ink-2/80 m-0">찾는 중이에요</p>
        )}
        {search.kind === "failed" && (
          <p className="text-14 text-warn m-0 leading-snug">{FAILED_TEXT}</p>
        )}
        {search.kind === "empty" && (
          <>
            <p className="text-14 text-warn m-0 leading-snug">
              찾은 주소가 없어요. 도로명이나 지번으로 다시 적어 주세요.
            </p>
            <button
              type="button"
              onClick={() => {
                keepTyped();
                close();
              }}
              className="text-15 text-brand-ink fh-44 cursor-pointer self-start font-bold"
            >
              적은 주소 그대로 쓰기 ›
            </button>
          </>
        )}
        {search.kind === "results" && (
          <>
            <p className="text-15 text-brand-ink m-0 font-bold">
              내 주소를 눌러 골라 주세요
            </p>
            <ul aria-label="찾은 주소" className="m-0 list-none p-0">
              {search.results.map((c, i) => (
                <li key={`${c.jibun}-${i}`} className="mb-1.5 last:mb-0">
                  <button
                    type="button"
                    onClick={() => choose(c)}
                    className="rounded-row bg-tile flex min-h-13 w-full cursor-pointer items-center gap-2 py-2 pr-3 pl-3.5 text-left"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-16 font-bold">
                        {c.road ?? c.jibun}
                      </span>
                      {c.road && c.jibun && (
                        <span className="text-14 text-ink-2/80">
                          지번 {c.jibun}
                        </span>
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-15 text-brand-ink flex-none font-bold"
                    >
                      고르기 ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
