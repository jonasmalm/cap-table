"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePopover } from "./usePopover";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  /** Edge of the trigger the menu lines up with. */
  align?: "left" | "right";
}

/** Themed dropdown. Focus stays on the trigger; the highlighted option is tracked with aria-activedescendant. */
export function Select<T extends string>({ value, options, onChange, ariaLabel, align = "right" }: SelectProps<T>) {
  const { open, setOpen, ref } = usePopover();
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();

  const selected = options.findIndex((o) => o.value === value);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    setActive(selected);
    setOpen(true);
  }

  function pick(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    setOpen(false);
    if (option.value !== value) onChange(option.value);
  }

  /** Next enabled option from `from` in steps of `step`; stays put at the ends. */
  function move(from: number, step: 1 | -1) {
    for (let i = from + step; i >= 0 && i < options.length; i += step) {
      if (!options[i].disabled) {
        setActive(i);
        return;
      }
    }
  }

  function typeAhead(char: string) {
    const now = Date.now();
    const text = (now - typed.current.at < 600 ? typed.current.text : "") + char.toLowerCase();
    typed.current = { text, at: now };
    const match = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(text));
    if (match >= 0) setActive(match);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === "Escape") {
      setOpen(false);
      // Only close the menu: Escape also cancels connect mode at the window
      e.stopPropagation();
    } else if (e.key === "ArrowDown") move(active, 1);
    else if (e.key === "ArrowUp") move(active === -1 ? options.length : active, -1);
    else if (e.key === "Home") move(-1, 1);
    else if (e.key === "End") move(options.length, -1);
    else if (e.key === "Enter" || (e.key === " " && Date.now() - typed.current.at > 600)) pick(active);
    else if (e.key.length === 1) typeAhead(e.key);
    else return;
    e.preventDefault();
  }

  return (
    <div ref={ref} className="no-pan relative flex-shrink-0">
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className="field select-trigger"
      >
        {options[selected]?.label ?? "—"}
      </button>
      {open && (
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={ariaLabel}
          // Keep focus on the trigger while clicking or scrolling the list
          onMouseDown={(e) => e.preventDefault()}
          className={`select-menu ${align === "right" ? "right-0" : "left-0"}`}
        >
          {options.map((option, i) => (
            <div
              key={option.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === selected}
              aria-disabled={option.disabled || undefined}
              onMouseMove={() => { if (!option.disabled && active !== i) setActive(i); }}
              onClick={(e) => {
                e.stopPropagation();
                pick(i);
              }}
              className={`select-option ${i === active ? "is-active" : ""}`}
            >
              {option.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
