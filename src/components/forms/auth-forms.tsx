"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button, Field, Input } from "@/components/ui";
import { request, ClientError } from "@/lib/client/api";
import { loginSchema, registerSchema, forgotSchema, passwordSchema } from "@/lib/validation/schemas";
import { z } from "zod";

function useServerErrors<T extends Record<string, unknown>>(setError: (name: never, e: { message: string }) => void) {
  return (e: unknown) => {
    if (e instanceof ClientError && e.fields) for (const [k, v] of Object.entries(e.fields)) setError(k as never, { message: v });
    toast.error(e instanceof Error ? e.message : "Erro inesperado");
  };
}

export function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const f = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const onError = useServerErrors(f.setError as never);
  return (
    <form className="space-y-4" noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        await request("POST", "/api/auth/login", v);
        router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        router.refresh();
      } catch (e) { onError(e); }
    })}>
      <Field label="E-mail" error={f.formState.errors.email?.message} htmlFor="email"><Input id="email" type="email" autoComplete="email" {...f.register("email")} /></Field>
      <Field label={<span className="flex justify-between w-full">Senha <Link href="/recuperar-senha" className="text-brand font-normal">Esqueci a senha</Link></span>} error={f.formState.errors.password?.message} htmlFor="password">
        <Input id="password" type="password" autoComplete="current-password" {...f.register("password")} />
      </Field>
      <Button type="submit" className="w-full" size="lg" loading={f.formState.isSubmitting}>Entrar</Button>
      <p className="text-sm text-fg-3 text-center">Ainda não tem conta? <Link href="/cadastro" className="text-brand font-medium">Criar conta</Link></p>
    </form>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const f = useForm<z.input<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  const onError = useServerErrors(f.setError as never);
  return (
    <form className="space-y-4" noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        await request("POST", "/api/auth/register", v);
        toast.success("Conta criada. Bem-vindo ao RA Invest!");
        router.replace("/");
        router.refresh();
      } catch (e) { onError(e); }
    })}>
      <Field label="Nome" error={f.formState.errors.name?.message} htmlFor="name"><Input id="name" autoComplete="name" {...f.register("name")} /></Field>
      <Field label="E-mail" error={f.formState.errors.email?.message} htmlFor="email"><Input id="email" type="email" autoComplete="email" {...f.register("email")} /></Field>
      <Field label="Senha" error={f.formState.errors.password?.message} hint="Mínimo de 8 caracteres, com letras e números." htmlFor="password">
        <Input id="password" type="password" autoComplete="new-password" {...f.register("password")} />
      </Field>
      <Button type="submit" className="w-full" size="lg" loading={f.formState.isSubmitting}>Criar conta</Button>
      <p className="text-sm text-fg-3 text-center">Já tem conta? <Link href="/entrar" className="text-brand font-medium">Entrar</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [sent, setSent] = React.useState(false);
  const f = useForm<z.input<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema) });
  const onError = useServerErrors(f.setError as never);
  if (sent) return <div className="rounded-xl border border-border bg-surface p-4 text-sm text-fg-2">Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha (válido por 1 hora). <Link href="/entrar" className="text-brand block mt-3">Voltar ao login</Link></div>;
  return (
    <form className="space-y-4" noValidate onSubmit={f.handleSubmit(async (v) => {
      try { await request("POST", "/api/auth/forgot", v); setSent(true); } catch (e) { onError(e); }
    })}>
      <Field label="E-mail" error={f.formState.errors.email?.message} htmlFor="email"><Input id="email" type="email" autoComplete="email" {...f.register("email")} /></Field>
      <Button type="submit" className="w-full" size="lg" loading={f.formState.isSubmitting}>Enviar link de redefinição</Button>
      <p className="text-sm text-center"><Link href="/entrar" className="text-brand">Voltar ao login</Link></p>
    </form>
  );
}

const resetForm = z.object({ password: passwordSchema, confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não coincidem" });

export function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const f = useForm<z.input<typeof resetForm>>({ resolver: zodResolver(resetForm) });
  const onError = useServerErrors(f.setError as never);
  if (!token) return <p className="text-sm text-fg-2">Link inválido. <Link href="/recuperar-senha" className="text-brand">Solicite um novo</Link>.</p>;
  return (
    <form className="space-y-4" noValidate onSubmit={f.handleSubmit(async (v) => {
      try {
        await request("POST", "/api/auth/reset", { token, password: v.password });
        toast.success("Senha redefinida. Entre com a nova senha.");
        router.replace("/entrar");
      } catch (e) { onError(e); }
    })}>
      <Field label="Nova senha" error={f.formState.errors.password?.message} htmlFor="password"><Input id="password" type="password" autoComplete="new-password" {...f.register("password")} /></Field>
      <Field label="Confirmar senha" error={f.formState.errors.confirm?.message} htmlFor="confirm"><Input id="confirm" type="password" autoComplete="new-password" {...f.register("confirm")} /></Field>
      <Button type="submit" className="w-full" size="lg" loading={f.formState.isSubmitting}>Redefinir senha</Button>
    </form>
  );
}
