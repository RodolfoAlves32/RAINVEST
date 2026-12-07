import { Suspense } from "react";
import { RegisterForm } from "@/components/forms/auth-forms";

export const metadata = { title: "Criar conta" };

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-fg">Criar conta</h1>
      <p className="text-sm text-fg-3 mt-1 mb-8">Comece a organizar sua vida financeira</p>
      <Suspense><RegisterForm /></Suspense>
    </>
  );
}
