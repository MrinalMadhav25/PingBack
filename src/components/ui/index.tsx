import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { formatClock } from "@/lib/time";

const looks = {
  primary: "bg-accent text-accent-ink hover:bg-accent-deep",
  secondary: "border border-field bg-surface text-ink hover:bg-sunk",
  danger: "border-2 border-danger bg-surface text-danger hover:bg-danger-soft",
  /** The second step of a confirmation. */
  confirm: "bg-danger text-surface",
  quiet: "text-danger hover:bg-danger-soft",
};
export type Look = keyof typeof looks;

/** For links that look like buttons. */
export const buttonClass = (look: Look = "primary", className = "px-5") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-center leading-tight font-semibold disabled:border-transparent disabled:bg-sunk disabled:text-muted ${looks[look]} ${className}`;

type ButtonProps = ComponentProps<"button"> & { look?: Look; icon?: IconName };

export function Button({ className, type = "button", look, icon, children, ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(look, className)} {...props}>
      {icon && <Icon name={icon} className="size-4" />}
      {children}
    </button>
  );
}

type MoveProps = { icon: "up" | "down"; label: string; disabled: boolean; onClick: () => void };

export function MoveButton({ icon, label, disabled, onClick }: MoveProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-sunk hover:bg-accent-soft disabled:bg-transparent disabled:text-muted disabled:opacity-60"
    >
      <Icon name={icon} />
    </button>
  );
}

const control = (error?: string) =>
  `min-h-12 w-full min-w-0 rounded-2xl bg-surface px-4 text-base disabled:bg-sunk disabled:text-muted ${error ? "border-2 border-danger" : "border border-field"}`;

type FieldProps = { label: string; hint?: ReactNode; error?: string };

function Field({ id, label, hint, error, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children}
      {(error || hint) && (
        <div id={`${id}-help`}>{error ? <ErrorText>{error}</ErrorText> : <p className="text-sm text-muted">{hint}</p>}</div>
      )}
    </div>
  );
}

/** The attributes that tie a control to its hint or error. */
const described = (id: string, { hint, error }: Omit<FieldProps, "label">) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error || hint ? `${id}-help` : undefined,
});

export function Input({ label, hint, error, ...props }: ComponentProps<"input"> & FieldProps) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input {...described(id, { hint, error })} className={control(error)} {...props} />
    </Field>
  );
}

export function Textarea({ label, hint, error, ...props }: ComponentProps<"textarea"> & FieldProps) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea {...described(id, { hint, error })} className={`${control(error)} resize-y py-3`} {...props} />
    </Field>
  );
}

type SelectProps = ComponentProps<"select"> & FieldProps & { options: Record<string, string> };

export function Select({ label, hint, error, options, ...props }: SelectProps) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <span className="relative block">
        <select {...described(id, { hint, error })} className={`${control(error)} appearance-none pr-11`} {...props}>
          {Object.entries(options).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <Icon name="chevron" className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2" />
      </span>
    </Field>
  );
}

type ChoiceProps = ComponentProps<"input"> & { type: "radio" | "checkbox"; label: string; note?: string };

export function Choice({ label, note, ...props }: ChoiceProps) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2">
      <input className="mt-0.5 size-5 shrink-0" {...props} />
      <span className="min-w-0">
        <span className="font-medium">{label}</span>
        {note && <span className="block text-sm text-muted">{note}</span>}
      </span>
    </label>
  );
}

/** The label is for screen readers. The placeholder shows it to everyone else. */
export function SearchField({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="flex min-h-12 min-w-0 items-center gap-2 rounded-full border border-field bg-surface px-4 text-muted focus-within:outline-3 focus-within:outline-accent">
      <Icon name="search" />
      <span className="sr-only">{label}</span>
      <input
        type="search"
        className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
        {...props}
      />
    </label>
  );
}

type ChipsProps<T extends string | number> = {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  /** For a narrow column. */
  compact?: boolean;
};

/** One choice of a few, always visible. */
export function Chips<T extends string | number>({ label, options, value, onChange, compact }: ChipsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={`min-h-11 rounded-full border text-sm font-semibold ${compact ? "px-3" : "px-4"} ${option === value ? "border-accent bg-accent text-accent-ink" : "border-field bg-surface text-ink hover:bg-sunk"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

type PageProps = { title: ReactNode; above?: ReactNode; intro?: ReactNode; action?: ReactNode; children: ReactNode };

/** The heading and spacing of every page. `above` is the way back from a detail view. */
export function Page({ title, above, intro, action, children }: PageProps) {
  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 lg:gap-6 lg:px-10 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {above}
          <h1 className="text-3xl font-bold tracking-tight break-words lg:text-4xl">{title}</h1>
          {intro && <div className="mt-1 max-w-2xl text-muted">{intro}</div>}
        </div>
        {action}
      </div>
      {children}
    </main>
  );
}

export function Card({ title, icon, children }: { title: string; icon?: IconName; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-4xl bg-surface p-5 lg:p-7">
      <h2 className="flex items-center gap-3 text-xl font-bold">
        {icon && (
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-deep">
            <Icon name={icon} />
          </span>
        )}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function BackButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 items-center gap-1 self-start font-semibold text-accent">
      <Icon name="left" />
      {children}
    </button>
  );
}

const notices = {
  error: ["warning", "bg-danger-soft text-danger-deep"],
  warning: ["warning", "bg-warn-soft text-warn"],
  success: ["check", "bg-ok-soft text-ok"],
  info: ["info", "bg-sunk text-ink"],
} as const;

export function Notice({ tone, children }: { tone: keyof typeof notices; children: ReactNode }) {
  const [icon, colors] = notices[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-3xl px-4 py-3 ${colors}`}>
      <Icon name={icon} className="mt-0.5 size-5" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}

/** A problem with one field or one item. */
export function ErrorText({ children, tone = "danger" }: { children: ReactNode; tone?: "danger" | "warn" }) {
  return (
    <p className={`flex items-start gap-1.5 text-sm font-semibold ${tone === "danger" ? "text-danger" : "text-warn"}`}>
      <Icon name="warning" className="mt-0.5 size-4" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

const badges = {
  plain: "bg-sunk text-ink",
  accent: "bg-accent-soft text-accent-deep",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger-deep",
};
export type Tone = keyof typeof badges;

export function Badge({ tone, icon, children }: { tone: Tone; icon?: IconName; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-0.5 text-sm font-medium whitespace-nowrap ${badges[tone]}`}>
      {icon && <Icon name={icon} className="size-3.5" />}
      {children}
    </span>
  );
}

export const OnOffBadge = ({ isOn }: { isOn: boolean }) => (
  <Badge tone={isOn ? "ok" : "plain"} icon={isOn ? "check" : undefined}>
    {isOn ? "On" : "Off"}
  </Badge>
);

type ConfirmProps = {
  question: string;
  children?: ReactNode;
  yes: string;
  no: string;
  look?: "confirm" | "primary";
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
};

/** Asks in place, so nothing covers the item in question. */
export function ConfirmBox({ question, children, yes, no, look = "confirm", busy, onYes, onNo }: ConfirmProps) {
  return (
    <div role="alert" className={`flex flex-col gap-3 rounded-3xl p-4 ${look === "confirm" ? badges.danger : badges.accent}`}>
      <p>
        <strong>{question}</strong> {children}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button look={look} disabled={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button look="secondary" disabled={busy} onClick={onNo}>
          {no}
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({ icon, children, action }: { icon: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-4xl bg-surface px-6 py-12 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-accent-soft text-accent-deep">
        <Icon name={icon} className="size-7" />
      </span>
      <div className="max-w-md text-lg">{children}</div>
      {action}
    </div>
  );
}

/** Grey shapes in the place of a list that is on its way. */
export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="text-muted">Loading...</p>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-4xl bg-surface p-5">
          <span className="h-5 w-2/5 rounded-full bg-sunk" />
          <span className="h-4 w-4/5 rounded-full bg-sunk" />
        </div>
      ))}
    </div>
  );
}

/** Shown above old data when an automatic refresh fails. */
export function RefreshFailed({ error, at }: { error: string; at: number }) {
  return (
    <Notice tone="error">
      Could not refresh. {error} You still see the version from {formatClock(at)}. PingBack tries again by itself.
    </Notice>
  );
}
