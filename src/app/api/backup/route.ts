import { NextResponse } from "next/server";
import { route } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { exportBackup } from "@/lib/server/services";
import { todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  const data = await exportBackup(await getDb(), user);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="ra-invest-backup-${todayISO()}.json"`, "Cache-Control": "no-store" },
  });
});
