import { useId, useState, type ReactNode, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
export { Button, FieldGroup };
export function FormField({
  label,
  children,
  hint,
}: {
  label: string;
  children: (id: string) => ReactNode;
  hint?: string;
}) {
  const id = useId();
  return (
    <Field className="b-field">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children(id)}
      {hint && <p className="b-hint">{hint}</p>}
    </Field>
  );
}
export function TextField({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  hint,
  min,
  max,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  hint?: string;
  min?: string | number;
  max?: string | number;
  disabled?: boolean;
}) {
  return (
    <FormField label={label} hint={hint}>
      {(id) => (
        <Input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          min={min}
          max={max}
          disabled={disabled}
          step={type === "number" ? "1" : undefined}
        />
      )}
    </FormField>
  );
}
export function SelectField({
  label,
  value,
  onChange,
  options,
  disabled,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  options: (string | { value: string; label: string })[];
  required?: boolean;
}) {
  return (
    <FormField label={label}>
      {(id) => (
        <select
          id={id}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
        >
          {options.map((o) => (
            <option
              key={typeof o === "string" ? o : o.value}
              value={typeof o === "string" ? o : o.value}
            >
              {typeof o === "string" ? o : o.label}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
}
export function NotesField({
  label = "Observações",
  value,
  onChange,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <FormField label={label}>
      {(id) => (
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
        />
      )}
    </FormField>
  );
}
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className={`b-dialog ${wide ? "b-dialog-wide" : ""}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function SaveForm({
  children,
  onSave,
  onClose,
  label = "Salvar",
  extra,
  hideCancel = false,
  silent = false,
  className = "",
}: {
  children: ReactNode;
  onSave: () => Promise<void>;
  onClose: () => void;
  label?: string;
  extra?: ReactNode;
  hideCancel?: boolean;
  silent?: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave();
      if (!silent) toast.success("Salvo.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className={`b-form ${className}`}>
      <FieldGroup className="b-fields">{children}</FieldGroup>
      {error && (
        <p role="alert" className="b-error">
          {error}
        </p>
      )}
      <footer className="b-form-footer">
        {extra}
        {!hideCancel && (
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
        )}
        <Button disabled={busy} type="submit">
          {busy ? "Salvando…" : label}
        </Button>
      </footer>
    </form>
  );
}
export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="b-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="b-heading-actions">{children}</div>
    </div>
  );
}
export function Empty({
  title = "Nada por aqui ainda.",
  description,
  action,
}: {
  title?: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="b-empty">
      <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect
          x="8"
          y="10"
          width="32"
          height="31"
          rx="5"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="M8 20h32M17 6v8M31 6v8M17 28h3M27 28h3M17 34h3"
          stroke="currentColor"
          strokeWidth="2"
        />
      </svg>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}
