/** 「농장/작기 설정」 카드 제목 줄 (이슈 #252): 제목 옆 「아직 저장 전」은 그 카드에서 바꾼 값이 있을 때만. */
export function CardHead({
  title,
  unsaved = false,
}: {
  title: string;
  unsaved?: boolean;
}) {
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-2">
      <h2 className="text-17 m-0 flex-1 font-bold">{title}</h2>
      {unsaved && (
        <span className="fz-cap bg-lime/30 text-brand-ink text-12 rounded-full px-2.5 py-0.5 font-bold whitespace-nowrap">
          아직 저장 전
        </span>
      )}
    </div>
  );
}
