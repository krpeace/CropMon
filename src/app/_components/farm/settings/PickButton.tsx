import { Icon } from "../../ui/Icon";

/** 값을 고르는 칸 (농장 정보 · 흙과 뿌리). `right` 는 값 오른쪽의 짧은 설명. */
export function PickButton({
  name,
  value,
  right,
  disabled = false,
  onClick,
}: {
  name: string;
  value: string;
  right?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${name} 고르기: ${value}`}
      disabled={disabled}
      onClick={onClick}
      className="rounded-row bg-tile text-17 flex min-h-13 w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left disabled:cursor-default"
    >
      <span className="min-w-0 flex-1">{value}</span>
      {right && <span className="text-14 text-ink-2/80">{right}</span>}
      <Icon name="chevronDown" size={18} className="flex-none" />
    </button>
  );
}
