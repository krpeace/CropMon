import Image from "next/image";

import type { Crop } from "@/domain/selection";

import { Badge as GrayBadge } from "../ui/Badge";
import { STATUS_CARD } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";

/**
 * 본문 위의 회색 한 줄: 기본 조건 값 · 오늘 물 줬어요 · 불러오는 중. 반영 중이면 진행 부품(`progress`, #239)이 같은 줄에 붙고,
 * 그때는 읽어 주기를 진행 부품 하나에 맡긴다(`role="status"` 가 화면에 하나).
 */
export function StatusLine({
  text,
  spinning = false,
  progress = null,
}: {
  text: string;
  spinning?: boolean;
  progress?: React.ReactNode;
}) {
  return (
    <div
      role={progress ? undefined : "status"}
      data-testid="farm-water-note"
      className="rounded-box bg-fill/12 text-15 text-ink flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 leading-snug font-semibold"
    >
      {spinning && <Spinner />}
      {text && <span className="min-w-0 text-pretty">{text}</span>}
      {progress}
    </div>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="border-fill/30 border-t-brand-ink block size-4.5 flex-none rounded-full border-[2.5px] motion-safe:animate-spin"
    />
  );
}

const TITLE = (
  <span className="text-15 text-ink-2/85 font-bold">① 지금 토양 상태</span>
);

/** "올해만" 시작일을 바꾼 직후: 판정 카드 자리. */
export function StartChangedCard({
  title,
  sub,
  progress = null,
}: {
  title: string;
  sub: string;
  /** 진행 부품 — 「계산 반영 중」 배지 자리 (#239). */
  progress?: React.ReactNode;
}) {
  return (
    <section
      aria-label="지금 토양 상태"
      className="rounded-card bg-card flex flex-col gap-3 p-5"
    >
      {TITLE}
      {progress ?? (
        <div className="flex items-center gap-2">
          <Spinner />
          <GrayBadge className="text-14">계산 반영 중</GrayBadge>
        </div>
      )}
      <div className="text-24 leading-card tracking-title font-bold text-pretty">
        {title}
      </div>
      <p className="text-16 text-ink-2/90 leading-body m-0">{sub}</p>
    </section>
  );
}

/** 작기 전의 내 농장: 판정 카드 자리. */
export function OffseasonCard({
  title,
  sub,
  crop,
}: {
  title: string;
  sub: string;
  crop: Crop;
}) {
  return (
    <section
      aria-label="지금 토양 상태"
      className={`rounded-card shadow-edge flex flex-col gap-3.5 p-5 ${STATUS_CARD.dormant}`}
    >
      {TITLE}
      <div>
        <StatusBadge
          badge={{
            status: "dormant",
            label: crop === "apple" ? "휴면기" : "작기 아님",
          }}
          className="text-16"
        />
      </div>
      <div className="text-verdict leading-card tracking-title font-bold text-pretty">
        {title}
      </div>
      <div className="rounded-box bg-fill/8 flex items-center gap-3 px-3.5 py-3">
        <Image
          src="/brand/mon.png"
          alt=""
          width={165}
          height={196}
          className="block h-auto w-10 flex-none opacity-85 grayscale-[0.6]"
        />
        <span className="text-17 leading-body text-ink-2/90">{sub}</span>
      </div>
    </section>
  );
}
