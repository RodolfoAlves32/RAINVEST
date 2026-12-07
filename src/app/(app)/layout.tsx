import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/entrar");
  return <AppShell userName={user.name}>{children}</AppShell>;
}
