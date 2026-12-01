"use client";

import { useState } from "react";

import {
  distanceText,
  type FarmInput,
  nearestFarmStations,
} from "@/domain/farm-settings";
import type { FarmStation } from "@/services/farm-view";

import { OptionRow, PickerSheet } from "./PickerSheet";

type Props = {
  input: FarmInput;
  /** 고른 값을 반영하고 시트를 닫는다. */
  onPick: (patch: Partial<FarmInput>) => void;
  onClose: () => void;
};

/** 관측 지점 고르기 — 찾기 칸 + 긴 목록이라 아직 창이다 (#253: 다음에 정한다). 다른 고르기는 「펼침 선택」(`choices.ts`). */
export function StationSheet({
  input,
  stations,
  onPick,
  onClose,
}: Props & { stations: readonly FarmStation[] }) {
  const [word, setWord] = useState("");
  const near =
    input.lat !== null && input.lon !== null
      ? nearestFarmStations(input.lat, input.lon, stations).map((m) => ({
          station: m.item,
          right: distanceText(m.km),
        }))
      : [...stations]
          .sort((a, b) => a.name.localeCompare(b.name, "ko"))
          .map((station) => ({ station, right: undefined }));
  const shown = near.filter((n) =>
    `${n.station.name} ${n.station.id}`.includes(word.trim()),
  );
  return (
    <PickerSheet title="관측 지점" onClose={onClose}>
      <input
        aria-label="지점 이름 찾기"
        value={word}
        onChange={(e) => setWord(e.target.value)}
        placeholder="지점 이름 · 번호"
        className="rounded-row bg-tile text-17 fh-44 mb-1 w-full px-3.5"
      />
      <ul className="m-0 list-none p-0">
        {shown.map(({ station, right }) => (
          <OptionRow
            key={station.id}
            label={`${station.name} ${station.id}`}
            right={right}
            selected={input.stnId === String(station.id)}
            onClick={() => onPick({ stnId: String(station.id) })}
          />
        ))}
      </ul>
    </PickerSheet>
  );
}
