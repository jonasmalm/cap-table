"use client";

interface NumberStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  step?: number;
  className?: string;
  "aria-label"?: string;
}

export function NumberStepper({
  value,
  onChange,
  min = 0,
  step = 1,
  className = "",
  "aria-label": ariaLabel = "Value",
}: NumberStepperProps) {
  const handleDown = () => {
    const next = Math.max(min, value - step);
    if (next !== value) onChange(next);
  };

  const handleUp = () => {
    const next = value + step;
    onChange(next);
  };

  return (
    <div
      className={`inline-flex items-center rounded border border-zinc-600 bg-zinc-900/80 ${className}`}
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        onClick={handleDown}
        disabled={value <= min}
        className="flex h-8 w-8 items-center justify-center rounded-l border-r border-zinc-600 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-zinc-400"
        aria-label="Decrease"
      >
        −
      </button>
      <span className="min-w-[2.5rem] px-2 py-1 text-right tabular-nums text-zinc-200">
        {value}
      </span>
      <button
        type="button"
        onClick={handleUp}
        className="flex h-8 w-8 items-center justify-center rounded-r text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
        aria-label="Increase"
      >
        +
      </button>
    </div>
  );
}
