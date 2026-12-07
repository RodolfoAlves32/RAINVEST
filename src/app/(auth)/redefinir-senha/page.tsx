import { Suspense } from "react";
import { ResetForm } from "@/components/forms/auth-forms";

export const metadata = { title: "Redefinir senha" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-fg">Redefinir senha</h1>
      <p className="text-sm text-fg-3 mt-1 mb-8">Escolha uma nova senha</p>
      <Suspense><ResetForm /></Suspense>
    </>
  );
}
