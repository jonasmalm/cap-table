"use client";

interface NumberStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  "aria-label"?: string;
}

export function NumberStepper({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  className = "",
  "aria-label": ariaLabel = "Value",
}: NumberStepperProps) {
  const handleDown = () => {
    const next = Math.max(min, value - step);
    if (next !== value) onChange(next);
  };

  const handleUp = () => {
    const next = max !== undefined ? Math.min(max, value + step) : value + step;
    if (next !== value) onChange(next);
  };

  return (
    <div
      className={`inline-flex h-[21px] items-center border border-ink-dim bg-transparent ${className}`}
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        onClick={handleDown}
        disabled={value <= min}
        className="flex h-full w-[21px] items-center justify-center text-[11px] text-ink-muted hover:bg-ink-line hover:text-ink-text disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-muted border-r border-ink-dim"
        aria-label="Decrease"
      >
        −
      </button>
      <span className="min-w-[2rem] px-2 text-right text-[11px] tabular-nums text-ink-text">
        {value}
      </span>
      <button
        type="button"
        onClick={handleUp}
        disabled={max !== undefined && value >= max}
        className="flex h-full w-[21px] items-center justify-center text-[11px] text-ink-muted hover:bg-ink-line hover:text-ink-text disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-muted border-l border-ink-dim"
        aria-label="Increase"
      >
        +
      </button>
    </div>
  );
}
