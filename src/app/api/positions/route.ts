import { getDb } from "@/db";
import { protectedRoute } from "@/lib/api/route";
import { positionDto } from "@/lib/metrics";
import { loadClients } from "@/lib/queries";

/** Todos os ativos (foto mais recente de cada cliente), para a busca e os filtros globais. */
export const GET = protectedRoute(async () => {
  const clients = await loadClients(getDb(), undefined, { withPositions: true });
  return Response.json({
    ativos: clients.flatMap((c) =>
      (c.positions ?? []).map((p) => ({ ...positionDto(p), cliente_id: c.id, cliente_nome: c.name, data: c.positionsAsOf })),
    ),
  });
});
