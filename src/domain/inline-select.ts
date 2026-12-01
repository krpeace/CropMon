/** 「펼침 선택」의 순수 규칙 (이슈 #253, 결정 0088). 화면 · DB · 네트워크를 모른다. */

/** 펼침은 한 번에 하나: 누른 칸이 열려 있으면 접고, 아니면 그것만 연다. */
export const toggleOpen = (open: string | null, key: string) =>
  open === key ? null : key;

/** ↑↓ · Home · End 로 옮길 줄 번호(끝에서 멈춤). 옮기는 키가 아니면 null. */
export function moveIndex(
  index: number,
  key: string,
  count: number,
): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(count - 1, index + 1);
    case "ArrowUp":
      return Math.max(0, index - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

type Span = { top: number; bottom: number };

/**
 * 펼친 칸(또는 옮겨 간 줄)이 머리말 아래 ~ 저장 바 위(`view`)에 보이도록 내릴 거리(px, 음수는 올림).
 * 보이는 높이보다 큰 칸은 위를 맞춘다. 아래를 보이려고 칸 위가 가려지게는 내리지 않는다.
 */
export function revealDelta(box: Span, view: Span): number {
  const top = box.top - view.top;
  if (box.bottom - box.top > view.bottom - view.top) return top;
  if (box.bottom > view.bottom) return Math.min(box.bottom - view.bottom, top);
  return Math.min(top, 0);
}
