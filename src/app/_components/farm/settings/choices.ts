import {
  type FarmInput,
  IRRIGATION_COPY,
  SOIL_ROWS,
  SOIL_UNKNOWN_LABEL,
  ZR_CHOICES,
  ZR_NOTES,
  zrText,
} from "@/domain/farm-settings";
import type { FarmDictionary } from "@/services/farm-view";

import type { InlineOption } from "../../ui/InlineSelect";

/** 「펼침 선택」의 한 줄 + 고르면 바뀌는 값. */
export type Choice = InlineOption & { patch: Partial<FarmInput> };

export const patchOf = (
  choices: readonly Choice[],
  key: string,
): Partial<FarmInput> => choices.find((c) => c.key === key)?.patch ?? {};

export function cropChoices(
  input: FarmInput,
  dictionary: FarmDictionary,
): Choice[] {
  // 작목 · 작형이 바뀌면 뿌리 깊이는 작물 기본으로 돌아간다 (DB 규칙과 같게)
  const patch = (cropId: string, seasonTypeId: string | null) =>
    cropId === input.cropId && seasonTypeId === input.seasonTypeId
      ? {}
      : { cropId, seasonTypeId, zrM: null };
  return [
    ...dictionary.seasons.map((s) => ({
      key: s.seasonTypeId,
      label: s.name,
      selected: input.seasonTypeId === s.seasonTypeId,
      patch: patch(s.cropId, s.seasonTypeId),
    })),
    {
      key: "common",
      label: "그 밖의 작물",
      note: "작물 공통 · 흙만 봐요",
      selected: input.cropId === "common",
      patch: patch("common", null),
    },
  ];
}

export function soilChoices(
  input: FarmInput,
  dictionary: FarmDictionary,
): Choice[] {
  const nameOf = (code: string) =>
    dictionary.soils.find((s) => s.code === code)?.name ?? code;
  return [
    {
      key: "unknown",
      label: SOIL_UNKNOWN_LABEL,
      selected: input.soilSource === "default",
      patch: { soilCode: "loam", soilSource: "default" },
    },
    ...SOIL_ROWS.map((row): Choice => ({
      key: row.code,
      label: nameOf(row.code),
      note: row.note,
      selected: input.soilSource !== "default" && input.soilCode === row.code,
      patch: { soilCode: row.code, soilSource: "user" },
    })),
  ];
}

export function irrigationChoices(
  input: FarmInput,
  dictionary: FarmDictionary,
): Choice[] {
  return dictionary.methods.map((m) => ({
    key: m.code,
    label: m.isDefault ? `${m.name} (기본)` : m.name,
    note: IRRIGATION_COPY[m.code] ?? m.note,
    right: efficiencyText(m.efficiency),
    selected: input.irrigationMethod === m.code,
    patch: { irrigationMethod: m.code },
  }));
}

/** DB efficiency(0~1)를 퍼센트 글자로 바꾸기만 한다. */
export const efficiencyText = (efficiency: number) =>
  `효율 ${Math.round(efficiency * 100)}%`;

export function rootChoices(input: FarmInput, cropZr: number): Choice[] {
  const current = input.zrM ?? cropZr;
  return ZR_CHOICES.map((zr) => ({
    key: String(zr),
    label: zrText(zr),
    note: ZR_NOTES[String(zr)],
    right: zr === cropZr ? "작물 기본" : undefined,
    selected: current === zr,
    // 작물 기본 깊이를 고르면 빈칸(= 사전 값)으로 저장한다
    patch: { zrM: zr === cropZr ? null : zr },
  }));
}
