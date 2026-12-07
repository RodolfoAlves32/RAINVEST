import { route, readJson } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { updateResource, deleteResource } from "@/lib/server/services";

export const PATCH = route<{ resource: string; id: string }>(async (req, { resource, id }) => {
  const user = await requireUser();
  return updateResource(await getDb(), user.id, resource, id, await readJson(req));
});

export const DELETE = route<{ resource: string; id: string }>(async (_req, { resource, id }) => {
  const user = await requireUser();
  return deleteResource(await getDb(), user.id, resource, id);
});
