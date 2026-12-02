import Link from "next/link";

import { Icon } from "../ui/Icon";

/**
 * 도움말 뼈대 (이슈 #274): 제목 「도움말」 + 준비 중 안내 카드(준비 중 화면 모양을 따름). 출처 · 갱신 줄은 해당 없다.
 * 문구는 대표님이 한 번에 검토한 뒤 채운다 — 툴팁의 「자세히 ›」(`/help#열쇠`)가 올 자리도 이 쪽이다.
 */
export function HelpScreen({ waterHref }: { waterHref: string }) {
  return (
    <>
      <div className="flex flex-col gap-1.5 pt-1.5 pb-0.5">
        <h1 className="text-title leading-title tracking-title max-desktop:sr-only m-0 font-bold">
          도움말
        </h1>
      </div>
      <section
        aria-label="도움말 준비 중 안내"
        className="rounded-card bg-card flex flex-col items-center gap-4 px-5 pt-8 pb-6 text-center"
      >
        <div className="flex flex-col items-center gap-2">
          <div className="bg-bubble text-19 text-mint-ink rounded-bubble px-4.5 py-3 font-bold">
            도움말을 준비하고 있어요
          </div>
          <span
            aria-hidden="true"
            className="bg-emerald/14 text-brand-ink flex size-20 items-center justify-center rounded-full"
          >
            <Icon name="help" size={44} strokeWidth={1.7} />
          </span>
        </div>
        <p className="text-17 leading-body text-ink-2/88 m-0 max-w-130 text-pretty">
          쓰는 법과 자주 묻는 질문을 여기에 모을 거예요.
        </p>
        <Link
          href={waterHref}
          className="bg-brand text-18 fh-56 flex w-full max-w-90 items-center justify-center rounded-full font-bold text-white"
        >
          그동안 물 판정 보기
        </Link>
      </section>
    </>
  );
}
