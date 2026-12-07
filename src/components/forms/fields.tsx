"use client";

import * as React from "react";
import { Controller, type Control, type FieldValues, type Path, type UseFormSetError } from "react-hook-form";
import { toast } from "sonner";
import { Field, Input, Select, Switch, Textarea, cn } from "@/components/ui";
import { centsToInput } from "@/lib/money";
import { ClientError } from "@/lib/client/api";

/** Campo monetário: digitação estilo caixa eletrônico (os dígitos entram pelos centavos). */
export function MoneyInput({ value, onChange, allowNegative, id, placeholder = "0,00", invalid, autoFocus }: { value: number | null | undefined; onChange: (v: number | null) => void; allowNegative?: boolean; id?: string; placeholder?: string; invalid?: boolean; autoFocus?: boolean }) {
  const negative = (value ?? 0) < 0;
  const display = value === null || value === undefined ? "" : centsToInput(Math.abs(value));
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-3 pointer-events-none">{negative ? "−R$" : "R$"}</span>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-invalid={invalid}
        className={cn("num text-right", negative ? "pl-12" : "pl-10")}
        value={display}
        onKeyDown={(e) => {
          if (allowNegative && (e.key === "-" || e.key === "+")) {
            e.preventDefault();
            onChange(Math.abs(value ?? 0) * (e.key === "-" ? -1 : 1));
          }
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "");
          if (!digits) return onChange(null);
          const cents = Number(digits.slice(0, 15));
          onChange(negative ? -cents : cents);
        }}
      />
    </div>
  );
}

type Base<T extends FieldValues> = { control: Control<T>; name: Path<T>; label?: React.ReactNode; hint?: React.ReactNode; className?: string };

export function MoneyField<T extends FieldValues>({ control, name, label, hint, className, allowNegative, autoFocus }: Base<T> & { allowNegative?: boolean; autoFocus?: boolean }) {
  return (
    <Controller control={control} name={name} render={({ field, fieldState }) => (
      <Field label={label} error={fieldState.error?.message} hint={hint} className={className} htmlFor={name}>
        <MoneyInput id={name} value={field.value} onChange={field.onChange} allowNegative={allowNegative} invalid={!!fieldState.error} autoFocus={autoFocus} />
      </Field>
    )} />
  );
}

export function TextField<T extends FieldValues>({ control, name, label, hint, className, type = "text", placeholder, list, autoFocus, numeric }: Base<T> & { type?: string; placeholder?: string; list?: string; autoFocus?: boolean; numeric?: boolean }) {
  return (
    <Controller control={control} name={name} render={({ field, fieldState }) => (
      <Field label={label} error={fieldState.error?.message} hint={hint} className={className} htmlFor={name}>
        <Input id={name} type={type} placeholder={placeholder} list={list} autoFocus={autoFocus} aria-invalid={!!fieldState.error}
          value={field.value ?? ""} onBlur={field.onBlur} step={numeric ? "any" : undefined}
          onChange={(e) => field.onChange(numeric ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)} />
      </Field>
    )} />
  );
}

export function DateField<T extends FieldValues>(props: Base<T>) {
  return <TextField {...props} type="date" />;
}

export function TextareaField<T extends FieldValues>({ control, name, label, hint, className }: Base<T>) {
  return (
    <Controller control={control} name={name} render={({ field, fieldState }) => (
      <Field label={label} error={fieldState.error?.message} hint={hint} className={className} htmlFor={name}>
        <Textarea id={name} value={field.value ?? ""} onChange={field.onChange} onBlur={field.onBlur} rows={2} />
      </Field>
    )} />
  );
}

export interface Option { value: string; label: string; group?: string }

export function SelectField<T extends FieldValues>({ control, name, label, hint, className, options, placeholder, numeric, disabled }: Base<T> & { options: Option[]; placeholder?: string; numeric?: boolean; disabled?: boolean }) {
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  return (
    <Controller control={control} name={name} render={({ field, fieldState }) => (
      <Field label={label} error={fieldState.error?.message} hint={hint} className={className} htmlFor={name}>
        <Select id={name} value={field.value ?? ""} disabled={disabled} aria-invalid={!!fieldState.error} onBlur={field.onBlur}
          onChange={(e) => field.onChange(numeric ? Number(e.target.value) : e.target.value)}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {groups.length > 1
            ? groups.map((g) => <optgroup key={g} label={g}>{options.filter((o) => (o.group ?? "") === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)
            : options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </Field>
    )} />
  );
}

export function SwitchField<T extends FieldValues>({ control, name, label, hint }: Base<T>) {
  return <Controller control={control} name={name} render={({ field }) => <Switch checked={!!field.value} onChange={field.onChange} label={label} description={hint} />} />;
}

export function ColorField<T extends FieldValues>({ control, name, label }: Base<T>) {
  const swatches = ["#10b981", "#14b8a6", "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6", "#d946ef", "#ec4899", "#f43f5e", "#f97316", "#f59e0b", "#84cc16", "#64748b", "#e5e7eb"];
  return (
    <Controller control={control} name={name} render={({ field }) => (
      <Field label={label}>
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((c) => (
            <button key={c} type="button" onClick={() => field.onChange(c)} aria-label={`Cor ${c}`}
              className={cn("size-7 rounded-md border-2 transition-transform", field.value === c ? "border-fg scale-110" : "border-transparent")} style={{ background: c }} />
          ))}
        </div>
      </Field>
    )} />
  );
}

export function Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={cn("grid gap-4", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3")}>{children}</div>;
}

/** Aplica erros de campo vindos da API e exibe a mensagem geral. */
export function handleServerError<T extends FieldValues>(e: unknown, setError?: UseFormSetError<T>) {
  if (e instanceof ClientError && e.fields && setError) {
    for (const [k, v] of Object.entries(e.fields)) setError(k as Path<T>, { message: v });
  }
  toast.error(e instanceof Error ? e.message : "Erro inesperado");
}
