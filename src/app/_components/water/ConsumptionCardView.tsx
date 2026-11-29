import { Fragment } from "react";

import type { CardTerm, ConsumptionCard } from "@/domain/farm-water";
import { FILLED_COPY } from "@/domain/water-outlook";

import { Badge as GrayBadge } from "../ui/Badge";

/**
 * "물 소비량 계산" 카드 (이슈 #221, 시안 v0.4.7). DB 값을 식 모양으로 **나란히 놓기만** 한다 — 화면은 곱하지 않는다.
 * 모자라지 않은 날은 한 줄(소비량 = 증발량 × 계수), 모자란 날은 소비량이 윗줄이고 아래에 세 칸.
 * 130% 이상에서는 칸을 세로로 놓는다.
 */
export function ConsumptionCardView({ card }: { card: ConsumptionCard }) {
  const stacked = card.factors.length > 2;
  const factors = card.factors.map((term, i) => (
    <Fragment key={term.label}>
      {i > 0 && <Sign>×</Sign>}
      <Tile term={term} />
    </Fragment>
  ));
  return (
    <section
      aria-label={card.title}
      data-testid="consumption-card"
      className="rounded-card bg-card flex flex-col gap-3 p-4.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-15 m-0 font-bold">{card.title}</h2>
        {card.filled && (
          <GrayBadge className="text-13">{FILLED_COPY.badge}</GrayBadge>
        )}
      </div>
      {stacked ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex">
            <Tile term={card.result} />
          </div>
          <Sign>=</Sign>
          <div className="big:flex-col flex items-stretch gap-1.5">
            {factors}
          </div>
        </div>
      ) : (
        <div className="big:flex-col flex items-stretch gap-1.5">
          <Tile term={card.result} />
          <Sign>=</Sign>
          {factors}
        </div>
      )}
      <dl className="m-0 flex flex-col gap-1.5">
        {card.notes.map((note) => (
          <div key={note.term} className="text-14 text-ink-2/85 leading-normal">
            <dt className="text-ink inline font-bold">{note.term}</dt>{" "}
            <dd className="m-0 inline">{note.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Tile({ term }: { term: CardTerm }) {
  return (
    <div
      data-testid="consumption-term"
      className="bg-tile flex min-w-0 flex-1 flex-col justify-between gap-0.5 rounded-[14px] p-2.5"
    >
      <span className="text-13 text-ink-2/85 leading-snug">{term.label}</span>
      <span className="text-20 font-bold whitespace-nowrap tabular-nums">
        {term.value}
        {term.unit && (
          <span className="text-13 text-ink-2/85 ml-0.75 font-semibold">
            {term.unit}
          </span>
        )}
      </span>
    </div>
  );
}

function Sign({ children }: { children: string }) {
  return (
    <span className="text-20 text-ink-2/85 self-center font-bold">
      {children}
    </span>
  );
}
