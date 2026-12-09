import { cva, type VariantProps } from "class-variance-authority";
import type {
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./icon";

const badgeVariants = cva("badge", {
  variants: {
    variant: {
      neutral: "",
      success: "badge--success",
      warning: "badge--warning",
      danger: "badge--danger",
      info: "badge--info",
      primary: "badge--primary",
      gold: "badge--gold",
      bronze: "badge--bronze",
      silver: "badge--silver",
      outline: "badge--outline",
    },
    dot: { true: "badge--dot" },
  },
  defaultVariants: { variant: "neutral", dot: false },
});

export function Badge({
  className,
  variant,
  dot,
  children,
  icon,
  ...props
}: HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants> & { icon?: IconName | string }) {
  return (
    <span className={cn(badgeVariants({ variant, dot }), className)} {...props}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </span>
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card", className)} {...props} />;
}

export function CardHead({
  title,
  action,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card-head", className)}>
      <h2>{title}</h2>
      {action}
    </div>
  );
}

export function Field({
  label,
  hint,
  optional,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  optional?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("field", className)}>
      <span className="label">
        {label}
        {optional ? <span className="opt">{optional}</span> : null}
      </span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function Input({
  className,
  icon,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { icon?: IconName | string }) {
  if (icon) {
    return (
      <div className="input-group">
        <Icon name={icon} />
        <input className={cn("input", className)} {...props} />
      </div>
    );
  }
  return <input className={cn("input", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("textarea", className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn("select", className)} {...props} />;
}

export function Avatar({
  children,
  className,
  variant = "teal",
  size,
}: {
  children: ReactNode;
  className?: string;
  variant?: "teal" | "gold" | "silver" | "blue";
  size?: "sm" | "lg" | "xl";
}) {
  return (
    <span
      className={cn(
        "avatar",
        variant === "teal" && "avatar--teal",
        variant === "gold" && "avatar--gold",
        variant === "silver" && "avatar--silver",
        variant === "blue" && "avatar--blue",
        size === "sm" && "avatar--sm",
        size === "lg" && "avatar--lg",
        size === "xl" && "avatar--xl",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon = "package",
  title,
  description,
  children,
}: {
  icon?: IconName | string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {children}
    </div>
  );
}

export function Divider({ className, dashed }: { className?: string; dashed?: boolean }) {
  return <hr className={cn("divider", dashed && "divider--dashed", className)} />;
}
