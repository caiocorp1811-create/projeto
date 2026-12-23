import { asc, max } from "drizzle-orm";
import { getDb, tables } from "@/db";
import { jsonBody, protectedRoute } from "@/lib/api/route";
import { linkSchema, quickLinkDto } from "@/lib/links";

const { quickLinks } = tables;

/** Atalhos ("Acessos") da visão geral. */
export const GET = protectedRoute(async () => {
  const rows = await getDb().select().from(quickLinks).orderBy(asc(quickLinks.position), asc(quickLinks.createdAt));
  return Response.json({ acessos: rows.map(quickLinkDto) });
});

export const POST = protectedRoute(async (req) => {
  const input = linkSchema.parse(await jsonBody(req));
  const db = getDb();
  const [{ m }] = await db.select({ m: max(quickLinks.position) }).from(quickLinks);
  const [row] = await db
    .insert(quickLinks)
    .values({ label: input.nome, url: input.url, icon: input.icone ?? "link", position: (m ?? -1) + 1 })
    .returning();
  return Response.json(quickLinkDto(row), { status: 201 });
});
