import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, tables } from "@/db";
import { HttpError, type IdContext, idParam, jsonBody, notFound, protectedRoute } from "@/lib/api/route";
import { clientDetail } from "@/lib/metrics";
import { loadClients, loadReferenceDate } from "@/lib/queries";
import { noteDto, sortTasks, taskDto } from "@/lib/tasks";

const { clients, clientNotes } = tables;

/** Visão interna completa do cliente: inclui ativos, tarefas e notas. */
export const GET = protectedRoute<IdContext>(async (_req, ctx) => {
  const id = await idParam(ctx);
  const db = getDb();

  const [[client], refDate, tarefas, notas] = await Promise.all([
    loadClients(db, id, { withPositions: true }),
    loadReferenceDate(db),
    db.select().from(tables.tasks).where(eq(tables.tasks.clientId, id)),
    db
      .select()
      .from(clientNotes)
      .where(eq(clientNotes.clientId, id))
      .orderBy(desc(sql`coalesce(${clientNotes.occurredOn}, ${clientNotes.createdAt}::date)`), desc(clientNotes.createdAt)),
  ]);
  if (!client) throw notFound("Cliente");

  return Response.json({
    ...clientDetail(client, refDate),
    tarefas: sortTasks(tarefas.map((t) => taskDto(t))),
    notas: notas.map(noteDto),
  });
});

const updateClientSchema = z
  .object({
    nome: z.string().trim().min(1, "Informe o nome.").max(200),
    codigo: z
      .string()
      .trim()
      .regex(/^\d{1,20}$/, "O código deve ter só números."),
    suitability: z.string().trim().max(60).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Envie ao menos um campo para alterar.");

/** Edita nome, código ou suitability do cliente. */
export const PATCH = protectedRoute<IdContext>(async (req, ctx) => {
  const id = await idParam(ctx);
  const input = updateClientSchema.parse(await jsonBody(req));
  const db = getDb();
  const codigo = input.codigo === undefined ? undefined : String(Number(input.codigo));
  if (codigo !== undefined) {
    const [dup] = await db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.code, codigo), ne(clients.id, id)));
    if (dup) throw new HttpError(409, `Já existe um cliente com o código ${codigo}.`);
  }
  const [row] = await db
    .update(clients)
    .set({
      ...(input.nome !== undefined && { name: input.nome }),
      ...(codigo !== undefined && { code: codigo }),
      ...(input.suitability !== undefined && { suitability: input.suitability || null }),
      updatedAt: sql`now()`,
    })
    .where(eq(clients.id, id))
    .returning();
  if (!row) throw notFound("Cliente");
  return Response.json({ id: row.id, nome: row.name, codigo: row.code, suitability: row.suitability });
});

/** Exclui o cliente e tudo que é dele (saldos, ativos, tarefas e notas). */
export const DELETE = protectedRoute<IdContext>(async (_req, ctx) => {
  const id = await idParam(ctx);
  const deleted = await getDb().delete(clients).where(eq(clients.id, id)).returning({ id: clients.id });
  if (deleted.length === 0) throw notFound("Cliente");
  return new Response(null, { status: 204 });
});
