"use client";

import Link from "next/link";

import { farmRowText, isFarmView } from "@/domain/farm-context";
import { withSelection, type Selection } from "@/domain/selection";
import { getStation } from "@/services/shell";

import { Icon } from "../ui/Icon";
import { useFarmContext } from "./farm-context-store";

const BOX =
  "bg-lime/12 ring-lime/50 text-ink rounded-input fh-56 flex w-full items-center gap-3 px-3.5 py-2 text-left ring-1 ring-inset";

/**
 * 작물 · 지역 고르기 판 맨 위 한 줄 (이슈 #220, 시안 v0.4.6). 데스크톱 팝오버와 휴대폰 시트가 같이 쓴다.
 * - 등록한 회원: "내 농장 · 작물 · 지점 · 주소 줄임". 내 농장을 보고 있으면 ✓(판 안에서 ✓ 는 이것 하나). 작물 판에는 지금 단계도.
 * - 미등록 회원: "내 농장 등록하기". 저장하면 `from` 화면(지역 값 없는 주소)으로 돌아와 내 농장이 기본이 된다.
 * - 비회원 · 맥락을 모를 때 · 화면에 없는 작목의 농장: 아무것도 없다.
 */
export function FarmRow({
  pathname,
  selection,
  onClose,
  showStatus = false,
  className = "",
}: {
  pathname: string;
  selection: Selection | null;
  onClose: () => void;
  showStatus?: boolean;
  /** 줄이 있을 때만 두는 바깥 여백. */
  className?: string;
}) {
  const { signedIn, state, farm } = useFarmContext();
  if (!signedIn || state.status !== "ready") return null;

  if (!state.registered) {
    return (
      <div className={className}>
        <Link
          data-testid="farm-register"
          href={`/farm/settings?from=${encodeURIComponent(pathname)}`}
          onClick={onClose}
          className={BOX}
        >
          <Icon
            name="plus"
            size={24}
            strokeWidth={2.2}
            className="text-brand-ink flex-none"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-px">
            <span className="text-17 font-bold">내 농장 등록하기</span>
            <span className="text-14 text-ink-2/85">
              주소, 작목·작형, 관수 면적을 넣으면 내 밭 기준으로 봐요
            </span>
          </span>
          <Icon
            name="chevron"
            size={18}
            strokeWidth={2.4}
            className="text-ink-2/60 flex-none"
          />
        </Link>
      </div>
    );
  }

  if (!farm) return null;
  const mine = isFarmView(selection, farm);
  const station = getStation(farm.selection.stationId);
  return (
    <div className={className}>
      <Link
        data-testid="farm-row"
        href={withSelection(pathname, farm.selection)}
        scroll={false}
        onClick={onClose}
        aria-current={mine ? "true" : undefined}
        className={BOX}
      >
        <Icon name="home" size={24} className="text-brand-ink flex-none" />
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-17 font-bold">내 농장</span>
          <span className="text-14 text-ink-2/85">
            {farmRowText(farm, station?.name ?? "")}
          </span>
          {showStatus && farm.statusText && (
            <span data-testid="farm-status" className="text-15 font-semibold">
              {farm.statusText}
            </span>
          )}
        </span>
        {mine && <PickCheck />}
      </Link>
    </div>
  );
}

/** 고른 줄의 ✓. */
export function PickCheck() {
  return (
    <span data-testid="pick-check" className="flex flex-none">
      <Icon
        name="check"
        size={18}
        strokeWidth={2.5}
        className="text-brand-ink"
      />
    </span>
  );
}
