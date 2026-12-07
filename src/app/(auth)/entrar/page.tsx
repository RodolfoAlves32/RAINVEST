import { Suspense } from "react";
import { LoginForm } from "@/components/forms/auth-forms";

export const metadata = { title: "Entrar" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-fg">Entrar</h1>
      <p className="text-sm text-fg-3 mt-1 mb-8">Acesse sua conta</p>
      <Suspense><LoginForm /></Suspense>
    </>
  );
}
