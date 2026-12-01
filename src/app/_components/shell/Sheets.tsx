"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { type AuthProvider } from "@/domain/auth";
import {
  LOGIN_PROVIDERS,
  loginButtonHref,
  loginRequestNext,
  loginSheetNext,
  removeSearchKeys,
} from "@/domain/login-sheet";
import { legalHref } from "@/domain/legal";
import { hasSelectionQuery } from "@/domain/farm-context";
import { parseSelection, withSelection } from "@/domain/selection";
import { STATION_ENTRIES } from "@/services/shell";

import { Badge } from "../ui/Badge";
import { Icon } from "../ui/Icon";
import { useLinkSelection } from "./farm-context-store";
import { BottomSheet } from "./BottomSheet";
import { useMembersState } from "./members-state";
import { ROW } from "./MoreList";
import { MyMenuRows } from "./MyMenuRows";
import { useSheet } from "./sheet-context";

export function AboutButton() {
  const { open } = useSheet();
  return (
    <button
      type="button"
      onClick={() => open("about")}
      className="text-brand-ink fh-44 inline-flex cursor-pointer items-center font-bold"
    >
      CropMon 소개
    </button>
  );
}

const DESKTOP_QUERY = "(min-width: 1024px)";
const subscribeDesktop = (onChange: () => void) => {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
/** 폭 1024 이상(데스크톱 배치). 서버에서는 휴대폰으로 본다(시트는 연 뒤에만 그려서 어긋나지 않는다). */
export function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/**
 * 가운데 창(CropMon 소개 · 로그인 · 내 계정)과 아래 시트(휴대폰의 로그인 · 내 계정). layout 에서 <Suspense> 안에 둔다.
 * 작물·지역 고르기는 여기서 그리지 않는다(BottomSheet 를 맥락 바가 직접 쓴다).
 *
 * `login` 시트는 회원제 표시(`useMembersState`)에 따라 갈린다 (이슈 #189, 결정 0064):
 * - 끔(속성 없음, 지금 알파): "로그인은 2027년 1월 1일부터 열려요" 안내 창 — 예전과 똑같다.
 * - 켬 · 비로그인: 로그인 시트 (휴대폰은 아래 시트, 데스크톱은 가운데 창 폭 520 · 끌기 손잡이 없음).
 * `/?login=1&next=…`(로그인 필요 주소를 비로그인으로 열었을 때)로 오면 시트를 열고, 닫으면 주소에서 `login` · `next` 를 지운다.
 */
export function Sheets() {
  const { sheet, open, close } = useSheet();
  const members = useMembersState();
  const pathname = usePathname();
  const params = useSearchParams();
  const desktop = useIsDesktop();
  const search = params.toString() ? `?${params.toString()}` : "";
  const requestNext = loginRequestNext(search);

  // /?login=1&next=… 로 열렸으면 시트를 연다 (지금 화면의 스위치에 맞는 시트가 뜬다)
  useEffect(() => {
    if (requestNext !== null) open("login");
  }, [requestNext, open]);

  const closeSheet = useCallback(() => {
    close();
    // 로그인 필요 주소로 열렸던 시트를 닫으면 주소에서 login · next 를 지운다(새로고침해도 다시 안 열림)
    const { pathname: p, search: q, hash } = window.location;
    if (new URLSearchParams(q).get("login") === "1") {
      window.history.replaceState(
        window.history.state,
        "",
        removeSearchKeys(p, q, hash, ["login", "next"]),
      );
    }
  }, [close]);

  // 로그인했는데 로그인 시트가 열렸거나, 로그인하지 않았는데 내 계정이 열렸으면 닫는다
  const stale =
    (sheet === "login" && members.mode === "in") ||
    (sheet === "account" && members.mode !== "in");
  // PC 의 알림 · 내 계정은 머리 줄 아이콘 아래 팝오버다 (NoticeBell · LoginSlot 이 그린다, #251)
  useEffect(() => {
    if (stale) closeSheet();
  }, [stale, closeSheet]);

  if (sheet === null || stale || sheet === "notices") return null;
  if (sheet === "account" && desktop) return null;

  // 안내 창(소개 · 스위치 끔의 로그인 안내)은 예전 그대로
  if (sheet === "about" || (sheet === "login" && members.mode === "off")) {
    return <NoticeDialog sheet={sheet} onClose={closeSheet} />;
  }

  const next = requestNext ?? loginSheetNext(pathname, search);
  const title = sheet === "login" ? "로그인" : "내 계정";
  const body =
    sheet === "login" ? (
      <LoginBody next={next} naverOn={members.naver} onClose={closeSheet} />
    ) : (
      <AccountBody next={next} onClose={closeSheet} />
    );

  return desktop ? (
    <CenterWindow title={title} onClose={closeSheet}>
      {body}
    </CenterWindow>
  ) : (
    <MobileSheet title={title} onClose={closeSheet}>
      {body}
    </MobileSheet>
  );
}

/** 휴대폰: 아래에서 올라오는 시트(BottomSheet, 결정 0050). 넘치면 안에서 스크롤한다. */
export function MobileSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { triggerRef } = useSheet();
  return (
    <BottomSheet title={title} triggerRef={triggerRef} onClose={onClose}>
      <div className="overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
        {children}
      </div>
    </BottomSheet>
  );
}

/**
 * 데스크톱: 가운데 창 (폭 520 · 끌기 손잡이 없음). 화면을 막아야 하는 것(로그인 · 소개)에만 쓴다 (#251). 제목 줄은 안에서 스크롤해도 위에 붙어 있고(sticky) × 가 잘리지 않는다.
 * 바깥이나 Esc 를 누르면 닫히고, 닫히면 연 버튼으로 포커스를 돌려준다.
 */
export function CenterWindow({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { triggerRef } = useSheet();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const trigger = triggerRef.current;
    closeRef.current?.focus();
    return () => trigger?.focus();
  }, [triggerRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="bg-scrim/28 fixed inset-0 z-40 flex items-center justify-center p-10"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="rounded-panel bg-card shadow-panel max-h-[86%] w-full max-w-130 [scrollbar-width:none] overflow-auto"
      >
        <div className="bg-card sticky top-0 z-10 flex items-center gap-2.5 px-5 pt-4 pb-2">
          <span className="text-22 flex-1 font-bold">{title}</span>
          <button
            ref={closeRef}
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="bg-fill/12 text-20 text-ink flex size-11 flex-none cursor-pointer items-center justify-center rounded-full"
          >
            ×
          </button>
        </div>
        <div className="px-5 pb-7.5">{children}</div>
      </div>
    </div>
  );
}

// ── 안내 창: CropMon 소개 · 스위치 끔의 로그인 안내 (예전 그대로) ─────────────────────

function NoticeDialog({
  sheet,
  onClose,
}: {
  sheet: "login" | "about" | "account";
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="bg-scrim/28 fixed inset-0 z-40 flex items-center justify-center p-10"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={sheet === "login" ? "로그인 안내" : "CropMon 소개"}
        onClick={(e) => e.stopPropagation()}
        className="rounded-panel bg-card shadow-panel max-h-[86%] w-full max-w-130 [scrollbar-width:none] overflow-auto px-5 pt-2 pb-7.5"
      >
        <div className="bg-ink-2/30 mx-auto mt-1 mb-2.5 h-1.25 w-9 rounded-full" />
        {sheet === "login" ? (
          <ComingSoonLogin onClose={onClose} />
        ) : (
          <AboutSheet onClose={onClose} />
        )}
      </div>
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className="bg-fill/12 text-17 text-ink fh-50 w-full cursor-pointer rounded-full font-semibold"
    >
      닫기
    </button>
  );
}

/** 시트 안 링크의 선택값: 주소 값, 없으면 회원은 내 농장 (이슈 #220). */
export function useSheetSelection() {
  const params = useSearchParams();
  return useLinkSelection(
    parseSelection(params, STATION_ENTRIES),
    hasSelectionQuery(params),
  );
}

function ComingSoonLogin({ onClose }: { onClose: () => void }) {
  const selection = useSheetSelection();
  return (
    <div className="flex flex-col items-center gap-3 pt-2 pb-1 text-center">
      <Image
        src="/brand/mon.png"
        alt=""
        width={165}
        height={196}
        className="h-auto w-19"
      />
      <span className="text-23 font-bold">
        로그인은 2027년 1월 1일부터 열려요
      </span>
      <span className="text-17 text-ink-2/88 leading-loose">
        회원이 되면 내 밭 주소와 흙의 종류로
        <br />내 밭 단위 물 판정을 받을 수 있어요.
      </span>
      <Link
        href={withSelection("/my-farm", selection)}
        onClick={onClose}
        className="bg-brand text-18 fh-54 mt-1.5 flex w-full items-center justify-center rounded-full font-bold text-white"
      >
        내 농장 미리보기
      </Link>
      <CloseButton onClose={onClose} />
    </div>
  );
}

function AboutSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-1 text-center">
      <span className="bg-plate rounded-row flex shrink-0 dark:px-2 dark:py-0.5">
        <Image
          src="/brand/logo-emblem.png"
          alt="CropMon 작물재배의 든든한 감시자"
          width={412}
          height={383}
          className="h-auto w-37.5"
        />
      </span>
      <span className="text-14 text-ink-2/80">
        Crop Monitoring + Crop Monster
      </span>
      <span className="text-19 leading-loose font-bold text-pretty">
        농업 데이터와 내 농장 기록으로
        <br />
        작물 재배 판단을 돕는 서비스
      </span>
      <span className="text-16 text-ink-2/88 leading-loose">
        지도사는 지역 단위로, 농업인은 내 밭 단위로 본다
      </span>
      <div className="rounded-box bg-tile text-15 leading-body flex w-full flex-col gap-1.5 px-4 py-3.5 text-left">
        <span>
          <b>지금</b> 기상청 ASOS 관측·단기예보로 계산한 물수지(FAO-56),
          적산온도, 적산일사
        </span>
        <span className="text-ink-2/85">
          <b className="text-ink">앞으로</b> 토양(농진청), 도매시장 가격(aT),
          농업관측(KREI)
        </span>
        <span className="text-14 text-ink-2/75">
          기상청 자료가 뒤늦게 수정·회수되면 기준 날짜가 실제와 하루 어긋날 수
          있어요.
        </span>
      </div>
      <CloseButton onClose={onClose} />
    </div>
  );
}

// ── 로그인 시트 (회원제 켬 · 비로그인) ───────────────────────────────────────────────

/**
 * 공급자 버튼의 색 · 심볼 (각 회사 공식 값, 결정 0064 · docs/SOCIAL_LOGIN.md 5절).
 * 심볼은 공식 배포 파일 그대로다(직접 그리거나 바꾸지 않는다). 카카오 심볼은 12/1에 받아 넣었다(이슈 #265, 192×192 원형 심볼 그대로).
 */
const PROVIDER_STYLE: Record<
  AuthProvider,
  { box: string; spinner: string; symbol: ReactNode }
> = {
  kakao: {
    box: "bg-[#FEE500] text-[rgba(0,0,0,0.85)]",
    spinner: "border-black/20 border-t-black",
    symbol: (
      <Image
        src="/brand/login/kakao-icon.png"
        alt=""
        width={44}
        height={44}
        className="absolute top-1/2 left-1.5 size-11 -translate-y-1/2"
      />
    ),
  },
  "custom:naver": {
    // 버튼 색 = 공식 아이콘의 동그라미 색(라이트 #03A94D · 다크 #05AC4F)이라 동그라미가 버튼에 녹아 N 만 보인다
    box: "bg-[#03A94D] text-white dark:bg-[#05AC4F]",
    spinner: "border-white/40 border-t-white",
    // 네이버 공식 N 아이콘(green_icon) — 라이트 · 다크 화면에 맞춰 둘 중 하나만 보인다
    symbol: (
      <>
        <Image
          src="/brand/login/naver-icon-light.png"
          alt=""
          width={44}
          height={44}
          className="absolute top-1/2 left-1.5 size-11 -translate-y-1/2 dark:hidden"
        />
        <Image
          src="/brand/login/naver-icon-dark.png"
          alt=""
          width={44}
          height={44}
          className="absolute top-1/2 left-1.5 hidden size-11 -translate-y-1/2 dark:block"
        />
      </>
    ),
  },
  // 구글 Neutral 테마: 채움 #F2F2F2 · 테두리 없음 · 글자 #1F1F1F. G 칸(#F2F2F2)이 버튼 색과 같아 G 만 보인다.
  // 칸은 40px(G 20px + 안쪽 여백 10px) → 왼쪽 2px 에 두면 G 앞 여백이 공식 12px.
  google: {
    box: "bg-[#F2F2F2] text-[#1F1F1F]",
    spinner: "border-[#1F1F1F]/25 border-t-[#1F1F1F]",
    symbol: (
      <Image
        src="/brand/login/google-neutral.png"
        alt=""
        width={40}
        height={40}
        className="absolute top-1/2 left-0.5 size-10 -translate-y-1/2"
      />
    ),
  },
};

const BUTTON_BASE =
  "fh-52 relative flex w-full items-center justify-center gap-2.5 rounded-[12px] px-12 text-16 font-semibold";

function LoginBody({
  next,
  naverOn,
  onClose,
}: {
  next: string;
  naverOn: boolean;
  onClose: () => void;
}) {
  // 누른 공급자. 공급자 화면에서 "뒤로"로 돌아와 페이지가 캐시에서 되살아나도(bfcache) 진행 표시가 남지 않게 지운다.
  const [busy, setBusy] = useState<AuthProvider | null>(null);
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setBusy(null);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <Image
          src="/brand/mon.png"
          alt=""
          width={165}
          height={196}
          className="h-12 w-auto flex-none"
        />
        <span className="text-21 leading-snug font-bold text-pretty">
          로그인하면 내 밭 단위로 봐요
        </span>
      </div>
      <span className="text-16 text-ink-2/88 leading-snug text-pretty">
        내 밭 주소와 작물을 등록하면 상단이 ‘내 농장’으로 바뀌어요. 처음이면
        로그인이 곧 가입이에요.
      </span>

      <div className="mt-1 flex flex-col gap-2">
        {LOGIN_PROVIDERS.map(({ provider, label }) => {
          const style = PROVIDER_STYLE[provider];
          if (provider === "custom:naver" && !naverOn) {
            // 대시보드 설정을 마칠 때까지 준비 중 — 같은 자리 · 같은 크기, 흐리게, 못 누름
            return (
              <button
                key={provider}
                type="button"
                disabled
                aria-disabled="true"
                className={`${BUTTON_BASE} ${style.box} cursor-default opacity-45`}
              >
                {style.symbol}
                <span>{label}</span>
                <Badge className="bg-black/15 text-white">준비 중</Badge>
              </button>
            );
          }
          const isBusy = busy === provider;
          const blocked = busy !== null && !isBusy;
          return (
            // <Link> 가 아니라 <a>: 미리 불러오기가 로그인 시작(쿠키를 심는 요청)을 먼저 보내지 않게 (결정 0061)
            <a
              key={provider}
              href={loginButtonHref(provider, next)}
              onClick={(e) => {
                if (busy !== null) return e.preventDefault(); // 두 번 누름 막기
                setBusy(provider);
              }}
              aria-busy={isBusy || undefined}
              aria-disabled={blocked || undefined}
              tabIndex={blocked ? -1 : undefined}
              className={`${BUTTON_BASE} ${style.box} no-underline ${
                blocked ? "pointer-events-none opacity-45" : ""
              }`}
            >
              {isBusy ? (
                <span
                  data-testid="login-spinner"
                  aria-hidden="true"
                  className={`absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 rounded-full border-[2.5px] motion-safe:animate-spin ${style.spinner}`}
                />
              ) : (
                style.symbol
              )}
              <span>{label}</span>
            </a>
          );
        })}
      </div>

      <span className="text-14 text-ink-2/85 text-center leading-snug text-pretty">
        아이디·비밀번호 가입은 없어요. 카카오·네이버·구글 계정으로만 로그인해요.
      </span>
      <span className="text-13 text-ink-2/85 text-center leading-snug text-pretty">
        로그인하기 전에{" "}
        <Link
          href={legalHref("terms")}
          onClick={onClose}
          className="text-brand-ink font-bold underline"
        >
          이용약관
        </Link>
        과{" "}
        <Link
          href={legalHref("privacy")}
          onClick={onClose}
          className="text-brand-ink font-bold underline"
        >
          개인정보처리방침
        </Link>
        을 확인해 주세요.
      </span>
    </div>
  );
}

// ── 내 계정 시트 (로그인함) ──────────────────────────────────────────────────────────

export const GROUP =
  "rounded-card bg-tile m-0 flex list-none flex-col px-4 py-0.5";

/** 지금 화면의 줄(연두 테두리) — PC 왼쪽 메뉴의 현재 표시. 링크가 아닌 글자 줄과 안쪽 쪽의 링크 줄이 같이 쓴다. */
export const ACTIVE_ROW =
  "bg-lime/12 ring-lime text-brand-ink! -mx-2 rounded-[14px] px-2 font-bold ring-[1.5px] ring-inset";

/** 이미 있는 화면으로 가는 줄. 눌러 이동하면 시트를 닫는다. */
export function NavRow({
  href,
  icon,
  label,
  sub,
  trailing,
  active = false,
  onClose,
}: {
  href: string;
  icon: "bell" | "crop" | "farm" | "layout" | "text" | "user";
  label: string;
  /** 이름 아래 작은 설명 (알림 줄의 「진행 중인 계산 1개」). */
  sub?: string;
  /** › 앞에 붙는 것 (알림 줄의 안 읽음 숫자). */
  trailing?: ReactNode;
  /** 지금 화면의 묶음 줄 (안쪽 쪽의 왼쪽 메뉴). */
  active?: boolean;
  onClose: () => void;
}) {
  return (
    <li className="contents">
      <Link
        href={href}
        onClick={onClose}
        aria-current={active ? "true" : undefined}
        className={active ? `${ROW} ${ACTIVE_ROW}` : ROW}
      >
        <Icon name={icon} size={24} className="text-brand-ink flex-none" />
        {sub ? (
          <span className="flex min-w-0 flex-1 flex-col">
            <span>{label}</span>
            <span className="text-13 text-ink-2/85 leading-snug font-normal">
              {sub}
            </span>
          </span>
        ) : (
          <span className="flex-1">{label}</span>
        )}
        {trailing}
        <span aria-hidden="true" className="text-20 text-ink-2/60">
          ›
        </span>
      </Link>
    </li>
  );
}

/**
 * 내 계정 (휴대폰 아래 시트 · PC 팝오버). 줄의 순서 · 이름은 `domain/my-menu.ts` (#251) — PC 설정 왼쪽 메뉴와 같다. 맨 아래 로그아웃.
 * 「알림」 줄은 알림 센터(#240)로 — 안 읽음 숫자와 「진행 중인 계산 1개」. 「알림 설정」은 센터의 ⚙. 회원탈퇴는 회원 정보 화면 맨 아래에 있다.
 * 회원은 헤더의 다크 모드 버튼이 사라지고 여기서 바꾼다(시안 "회원은 사용자 메뉴 안").
 * 로그아웃은 `POST /auth/signout` 폼이다(링크 미리 불러오기로 로그아웃되지 않게, 결정 0061). 끝나면 지금 보던 화면으로 돌아온다.
 */
export function AccountBody({
  next,
  onClose,
}: {
  next: string;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <MyMenuRows groupClass={GROUP} from={next} onClose={onClose} />
      <form
        method="post"
        action={`/auth/signout?next=${encodeURIComponent(next)}`}
      >
        <button
          type="submit"
          className="bg-fill/14 text-17 text-ink fh-50 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full font-semibold"
        >
          <Icon name="logout" size={22} />
          로그아웃
        </button>
      </form>
    </div>
  );
}
