import Link from "next/link";
import { cn } from "../lib/cn";
import { Icon } from "./icon";

export function Logo({ href = "/", label = true }: { href?: string; label?: boolean }) {
  return (
    <Link href={href} className="brand">
      <span className="brand-mark">
        <Icon name="handshake" />
      </span>
      {label ? (
        <span className="brand-name">
          Siap<span>suruh</span>
        </span>
      ) : null}
    </Link>
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("brand-mark", className)}>
      <Icon name="handshake" />
    </span>
  );
}
