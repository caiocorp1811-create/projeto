import { eq, sql } from "drizzle-orm";
import { getDb, tables } from "@/db";
import { type IdContext, idParam, jsonBody, notFound, protectedRoute } from "@/lib/api/route";
import { quickLinkDto, updateLinkSchema } from "@/lib/links";

const { quickLinks } = tables;

export const PATCH = protectedRoute<IdContext>(async (req, ctx) => {
  const id = await idParam(ctx);
  const input = updateLinkSchema.parse(await jsonBody(req));
  const [row] = await getDb()
    .update(quickLinks)
    .set({
      ...(input.nome !== undefined && { label: input.nome }),
      ...(input.url !== undefined && { url: input.url }),
      ...(input.icone !== undefined && { icon: input.icone }),
      updatedAt: sql`now()`,
    })
    .where(eq(quickLinks.id, id))
    .returning();
  if (!row) throw notFound("Acesso");
  return Response.json(quickLinkDto(row));
});

export const DELETE = protectedRoute<IdContext>(async (_req, ctx) => {
  const id = await idParam(ctx);
  const deleted = await getDb().delete(quickLinks).where(eq(quickLinks.id, id)).returning({ id: quickLinks.id });
  if (deleted.length === 0) throw notFound("Acesso");
  return new Response(null, { status: 204 });
});
