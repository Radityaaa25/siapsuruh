"use client";

import { type ReactNode, useState } from "react";
import { cn } from "../lib/cn";

export type TabItem = {
  value: string;
  label: ReactNode;
  count?: number;
  content?: ReactNode;
};

export function Tabs({
  items,
  value,
  defaultValue,
  onValueChange,
  className,
}: {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
}) {
  const [internal, setInternal] = useState(defaultValue ?? items[0]?.value ?? "");
  const current = value ?? internal;

  function select(next: string) {
    if (value === undefined) setInternal(next);
    onValueChange?.(next);
  }

  return (
    <div className={className}>
      <div className="tabs" role="tablist">
        {items.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={current === item.value}
            className={cn("tab", current === item.value && "is-active")}
            onClick={() => select(item.value)}
          >
            {item.label}
            {typeof item.count === "number" ? <span className="count">{item.count}</span> : null}
          </button>
        ))}
      </div>
      {items.find((item) => item.value === current)?.content}
    </div>
  );
}
