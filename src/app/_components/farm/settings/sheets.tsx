"use client";

import { useState } from "react";

import {
  distanceText,
  type FarmInput,
  IRRIGATION_COPY,
  IRRIGATION_FOOTNOTE,
  nearestFarmStations,
  SOIL_ROWS,
  SOIL_SHEET_GUIDE,
  SOIL_UNKNOWN_LABEL,
  ZR_CHOICES,
  ZR_NOTES,
  zrText,
} from "@/domain/farm-settings";
import type { FarmDictionary, FarmStation } from "@/services/farm-view";

import { OptionRow, PickerSheet } from "./PickerSheet";

type Props = {
  input: FarmInput;
  /** 고른 값을 반영하고 시트를 닫는다. */
  onPick: (patch: Partial<FarmInput>) => void;
  onClose: () => void;
};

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

export function SeasonSheet({
  input,
  dictionary,
  onPick,
  onClose,
}: Props & { dictionary: FarmDictionary }) {
  // 작목 · 작형이 바뀌면 뿌리 깊이는 작물 기본으로 돌아간다 (DB 규칙과 같게)
  const pick = (cropId: string, seasonTypeId: string | null) =>
    onPick(
      cropId === input.cropId && seasonTypeId === input.seasonTypeId
        ? {}
        : { cropId, seasonTypeId, zrM: null },
    );
  return (
    <PickerSheet title="작목 · 작형" onClose={onClose}>
      <ul className="m-0 list-none p-0">
        {dictionary.seasons.map((s) => (
          <OptionRow
            key={s.seasonTypeId}
            label={s.name}
            selected={input.seasonTypeId === s.seasonTypeId}
            onClick={() => pick(s.cropId, s.seasonTypeId)}
          />
        ))}
        <OptionRow
          label="그 밖의 작물"
          note="작물 공통 · 흙만 봐요"
          selected={input.cropId === "common"}
          onClick={() => pick("common", null)}
        />
      </ul>
    </PickerSheet>
  );
}

export function SoilSheet({
  input,
  dictionary,
  onPick,
  onClose,
}: Props & { dictionary: FarmDictionary }) {
  const nameOf = (code: string) =>
    dictionary.soils.find((s) => s.code === code)?.name ?? code;
  return (
    <PickerSheet title="흙의 종류" onClose={onClose}>
      <p className="text-14 text-ink-2/85 m-0 mb-1 leading-snug">
        {SOIL_SHEET_GUIDE}
      </p>
      <ul className="m-0 list-none p-0">
        <OptionRow
          label={SOIL_UNKNOWN_LABEL}
          selected={input.soilSource === "default"}
          onClick={() => onPick({ soilCode: "loam", soilSource: "default" })}
        />
        {SOIL_ROWS.map((row) => (
          <OptionRow
            key={row.code}
            label={nameOf(row.code)}
            note={row.note}
            selected={
              input.soilSource !== "default" && input.soilCode === row.code
            }
            onClick={() => onPick({ soilCode: row.code, soilSource: "user" })}
          />
        ))}
      </ul>
    </PickerSheet>
  );
}

export function IrrigationSheet({
  input,
  dictionary,
  onPick,
  onClose,
}: Props & { dictionary: FarmDictionary }) {
  return (
    <PickerSheet title="관수 방법" onClose={onClose}>
      <ul className="m-0 list-none p-0">
        {dictionary.methods.map((m) => (
          <OptionRow
            key={m.code}
            label={m.isDefault ? `${m.name} (기본)` : m.name}
            note={IRRIGATION_COPY[m.code] ?? m.note}
            // DB efficiency(0~1)를 퍼센트 글자로 바꾸기만 한다
            right={`효율 ${Math.round(m.efficiency * 100)}%`}
            selected={input.irrigationMethod === m.code}
            onClick={() => onPick({ irrigationMethod: m.code })}
          />
        ))}
      </ul>
      <p className="text-13 text-ink-2/75 m-0 mt-2 leading-snug">
        {IRRIGATION_FOOTNOTE}
      </p>
    </PickerSheet>
  );
}

export function RootDepthSheet({
  input,
  cropZr,
  onPick,
  onClose,
}: Props & { cropZr: number }) {
  const current = input.zrM ?? cropZr;
  return (
    <PickerSheet title="뿌리 깊이" onClose={onClose}>
      <p className="text-14 text-ink-2/85 m-0 mb-1 leading-snug">
        작물이 수분을 흡수하는 뿌리 깊이
      </p>
      <ul className="m-0 list-none p-0">
        {ZR_CHOICES.map((zr) => (
          <OptionRow
            key={zr}
            label={zrText(zr)}
            note={ZR_NOTES[String(zr)]}
            right={zr === cropZr ? "작물 기본" : undefined}
            selected={current === zr}
            // 작물 기본 깊이를 고르면 빈칸(= 사전 값)으로 저장한다
            onClick={() => onPick({ zrM: zr === cropZr ? null : zr })}
          />
        ))}
      </ul>
    </PickerSheet>
  );
}
