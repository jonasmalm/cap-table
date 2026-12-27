"use client";

/** Thin strip on a table row's bottom border that adds a row there. The row must be `group relative`. */
export function InsertZone({ onInsert, label }: { onInsert: () => void; label: string }) {
  return (
    <div
      role="button"
      tabIndex={-1}
      onClick={(e) => { e.stopPropagation(); onInsert(); }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onInsert();
        }
      }}
      className="no-pan absolute left-0 right-0 h-[6px] z-20 bottom-0 translate-y-1/2 opacity-0 group-hover:opacity-100 cursor-pointer flex items-center justify-center"
      aria-label={label}
    >
      <span className="relative z-10 text-ink-muted text-[10px] leading-none bg-ink-bg px-0.5 select-none">
        +
      </span>
    </div>
  );
}
