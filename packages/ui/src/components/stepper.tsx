import { cn } from "../lib/cn";
import { Icon } from "./icon";

export type Step = {
  label: string;
  done?: boolean;
  active?: boolean;
};

export function Stepper({ steps, compact }: { steps: Step[]; compact?: boolean }) {
  return (
    <ol className={cn("stepper", compact && "stepper--compact")}>
      {steps.map((step, index) => (
        <li
          key={step.label}
          className={cn("step", step.done && "is-done", step.active && "is-active")}
        >
          <span className="step-dot">
            {step.done ? <Icon name="check" /> : <span>{index + 1}</span>}
          </span>
          <span className="step-label">{step.label}</span>
        </li>
      ))}
    </ol>
  );
}
