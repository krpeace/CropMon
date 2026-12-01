import { revealDelta } from "@/domain/inline-select";

const GAP = 8;

/**
 * 펼친 칸(또는 옮겨 간 줄)이 머리말 · 그 아래 붙어 있는 것(`data-reveal-top`) · 아래 고정 바(`data-reveal-bottom`)에
 * 가리지 않게 창을 스크롤한다 (이슈 #253). 움직임 없이 바로 옮긴다. 이미 다 보이면 그대로.
 */
export function reveal(el: HTMLElement) {
  let top = Math.max(
    0,
    document.querySelector("header")?.getBoundingClientRect().bottom ?? 0,
  );
  for (const s of document.querySelectorAll<HTMLElement>("[data-reveal-top]")) {
    // 보이고, 지금 폭에서 붙는 것이고, 이 칸보다 앞(위)에 있을 때만 (휴대폰의 작은 물 소비 달력)
    const style = getComputedStyle(s);
    if (s.offsetParent === null || style.position !== "sticky") continue;
    if (!(s.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      continue;
    }
    top = Math.max(top, parseFloat(style.top) + s.offsetHeight);
  }
  const bottom =
    document.querySelector("[data-reveal-bottom]")?.getBoundingClientRect()
      .top ?? window.innerHeight;
  const box = el.getBoundingClientRect();
  const delta = revealDelta(box, { top: top + GAP, bottom: bottom - GAP });
  if (delta !== 0) window.scrollBy({ top: delta, behavior: "instant" });
}
