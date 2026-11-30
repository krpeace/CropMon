import type { Page } from "./fixtures";

/** 뜬 알림(토스트) 글을 차례로 모은다 — "한 번"을 세려면 사라진 것까지 알아야 한다. 첫 이동 전에 부른다. */
export async function recordToasts(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    let last: Element | null = null;
    Object.assign(window, { __toasts: seen });
    new MutationObserver(() => {
      const toast = document.querySelector('[data-testid="toast"]');
      if (toast && toast !== last) seen.push(toast.textContent ?? "");
      last = toast;
    }).observe(document, { childList: true, subtree: true });
  });
}

/** 지금까지 뜬 알림 가운데 계산 끝남 알림. */
export const calcToasts = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __toasts: string[] }).__toasts.filter((t) =>
      /새 값으로|계산이 끝났어요|계산하지 못했어요/.test(t),
    ),
  );

/** 설정 화면의 가벼운 상태 묻기를 모은다. */
export function watchCalc(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/auth/farm/calc") asked.push(r.url());
  });
  return asked;
}
