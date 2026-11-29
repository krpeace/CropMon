/** 주소 검색 결과의 모양 (이슈 #218, 결정 0078). 화면 · 서버 경로 · 카카오 어댑터가 함께 쓴다. */
export type AddressCandidate = {
  /** 도로명 주소 (없으면 null). */
  road: string | null;
  /** 지번 주소 (없으면 null). */
  jibun: string | null;
  /** 법정동 코드 10자리. */
  bjdCode: string | null;
  lat: number;
  lon: number;
};

/** `ok: false` = 키 없음 · 카카오 실패 → 주소는 글로만, 지점은 직접 고르기. */
export type AddressSearchResult =
  { ok: true; results: AddressCandidate[] } | { ok: false };

export const ADDRESS_QUERY_MIN = 2;
export const ADDRESS_QUERY_MAX = 100;
