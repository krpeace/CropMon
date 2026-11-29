"use client";

import Image from "next/image";
import Link from "next/link";

import { isFarmView } from "@/domain/farm-context";
import type { Selection } from "@/domain/selection";
import { soilBubble, type SoilBubbleInput } from "@/domain/soil-bubble";

import { useFarmContext } from "../shell/farm-context-store";

/** 토성 · 계산 근거 안내 말풍선 (시안 그대로). 로그인한 회원에게는 회원에게 맞는 문장 (이슈 #221). */
export function SoilBubble({
  selection,
  commonText = null,
  farmSoil = null,
}: {
  selection: Selection;
  commonText?: string | null;
  farmSoil?: SoilBubbleInput["farmSoil"];
}) {
  const { signedIn, state, farm } = useFarmContext();
  const { text, link } = soilBubble({
    member: {
      signedIn,
      registered: state.status === "ready" ? state.registered : null,
      farm: farm?.selection ?? null,
    },
    selection,
    farmView: isFarmView(selection, farm),
    commonText,
    farmSoil,
  });
  return (
    <div data-testid="soil-bubble" className="flex items-end gap-2.5">
      <Image
        src="/brand/mon.png"
        alt=""
        width={165}
        height={196}
        className="block h-auto w-11.5 flex-none"
      />
      <div className="bg-bubble text-16 text-mint-ink flex-1 rounded-[20px_20px_20px_6px] px-4 py-3.5 leading-loose text-pretty">
        {text}
        {link && (
          <>
            {" "}
            <Link
              href={link.href}
              className="text-brand-ink hit-44 font-bold whitespace-nowrap underline"
            >
              {link.label}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
