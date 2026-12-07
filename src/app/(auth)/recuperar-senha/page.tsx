import { Suspense } from "react";
import { ForgotForm } from "@/components/forms/auth-forms";

export const metadata = { title: "Recuperar senha" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-fg">Recuperar senha</h1>
      <p className="text-sm text-fg-3 mt-1 mb-8">Enviaremos um link para o seu e-mail</p>
      <Suspense><ForgotForm /></Suspense>
    </>
  );
}
