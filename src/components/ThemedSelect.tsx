import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export interface SelectOptionGroup {
  label?: string;
  options: { value: string; label: string }[];
}

interface ThemedSelectProps {
  value: string;
  groups: SelectOptionGroup[];
  disabled?: boolean;
  accentBorder?: boolean;
  onChange: (value: string) => void;
}

export const ThemedSelect: React.FC<ThemedSelectProps> = ({
  value,
  groups,
  disabled = false,
  accentBorder = false,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  const allOptions = groups.flatMap((g) => g.options);
  const activeOption = allOptions.find((o) => o.value === value) ?? allOptions[0];

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`vs-input flex items-center justify-between gap-2 py-1.5 text-left ${
          open || accentBorder ? "border-vs-accent" : ""
        } disabled:cursor-not-allowed disabled:opacity-65`}
      >
        <span className="truncate">{activeOption?.label ?? value}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-vs-textMuted transition-transform ${
            open ? "rotate-180 text-vs-accent" : ""
          }`}
        />
      </button>

      {open && !disabled && (
        <div className="absolute left-0 right-0 top-[calc(100%+1px)] z-50 max-h-60 overflow-y-auto border border-vs-borderStrong bg-vs-panel shadow-2xl">
          {groups.map((group, gi) => (
            <div key={gi}>
              {group.label && (
                <div className="sticky top-0 bg-vs-panelAlt px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-vs-textDim">
                  {group.label}
                </div>
              )}
              {group.options.map((opt) => {
                const selected = opt.value === value;
                return (
                  <button
                    key={`${gi}-${opt.value}`}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center px-2.5 py-1.5 text-left text-[12.5px] transition ${
                      selected
                        ? "bg-vs-accent font-semibold text-vs-accentText"
                        : "text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
