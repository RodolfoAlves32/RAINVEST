import { route, readJson } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { createResource } from "@/lib/server/services";

export const POST = route<{ resource: string }>(async (req, { resource }) => {
  const user = await requireUser();
  return createResource(await getDb(), user.id, resource, await readJson(req));
});
