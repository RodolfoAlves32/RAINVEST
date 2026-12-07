import { route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";

export const GET = route(async () => ({ user: await requireUser() }));
