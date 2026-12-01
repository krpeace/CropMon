"use client";

import Image from "next/image";
import { useState } from "react";

import type { SoonImage } from "./pages";

/**
 * 「준비 중」 화면의 큰 캐릭터 한 장 (이슈 #250, 결정 0087). 메뉴별 그림이 없거나 못 읽으면 지금 도깨비(`mon.png`).
 * 메뉴별 그림(256×256)은 둘레 여백이 커서 160 칸에 그려야 지금 도깨비(폭 104)와 비슷한 크기로 보인다.
 * 위아래 음수 여백은 바깥 간격(위 6 · 아래 14)만큼만 — 그림 상자가 말풍선 · 아래 글과 겹치지 않는다.
 * 크기를 정해 두어 불러오는 동안 자리가 흔들리지 않는다. 장식 그림이라 `alt=""`.
 */
export function SoonCharacter({ image }: { image?: SoonImage }) {
  const [failed, setFailed] = useState(false);
  if (!image || failed) {
    return (
      <Image
        data-testid="soon-character"
        src="/brand/mon.png"
        alt=""
        width={165}
        height={196}
        className="block h-auto w-26"
      />
    );
  }
  return (
    <Image
      data-testid="soon-character"
      src={`/brand/menu/${image}.webp`}
      alt=""
      width={160}
      height={160}
      onError={() => setFailed(true)}
      className="-mt-1.5 -mb-3.5 block size-40 object-contain"
    />
  );
}
