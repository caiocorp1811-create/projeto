import { eq, max } from "drizzle-orm";
import { type Database, tables } from "@/db";
import type { ClientData, Distribution, Position } from "@/lib/metrics";

const { clients, balanceSnapshots, allocationSnapshots, positions } = tables;

/**
 * Carrega clientes com saldos (crescente por data), a diversificação mais
 * recente e, com `withPositions`, os ativos da importação mais recente de cada um.
 */
export async function loadClients(
  db: Database,
  onlyId?: string,
  opts: { withPositions?: boolean } = {},
): Promise<ClientData[]> {
  const rows = await db.select().from(clients).where(onlyId ? eq(clients.id, onlyId) : undefined);
  if (rows.length === 0) return [];

  const snapQuery = db
    .select({
      clientId: balanceSnapshots.clientId,
      asOf: balanceSnapshots.asOf,
      balance: balanceSnapshots.balance,
      available: balanceSnapshots.available,
    })
    .from(balanceSnapshots);
  const allocQuery = db.select().from(allocationSnapshots);
  const posQuery = db.select().from(positions);
  const [snaps, allocs, pos] = await Promise.all([
    onlyId ? snapQuery.where(eq(balanceSnapshots.clientId, onlyId)) : snapQuery,
    onlyId ? allocQuery.where(eq(allocationSnapshots.clientId, onlyId)) : allocQuery,
    opts.withPositions ? (onlyId ? posQuery.where(eq(positions.clientId, onlyId)) : posQuery) : Promise.resolve([]),
  ]);

  const snapsBy = new Map<string, ClientData["snapshots"]>();
  for (const s of snaps) {
    const list = snapsBy.get(s.clientId) ?? [];
    list.push({ asOf: s.asOf, balance: Number(s.balance), available: s.available === null ? null : Number(s.available) });
    snapsBy.set(s.clientId, list);
  }
  const latestAlloc = new Map<string, { asOf: string; dist: Distribution }>();
  for (const a of allocs) {
    const cur = latestAlloc.get(a.clientId);
    if (!cur || a.asOf > cur.asOf) {
      latestAlloc.set(a.clientId, {
        asOf: a.asOf,
        dist: { rf: Number(a.rf), rv: Number(a.rv), ci: Number(a.ci), int: Number(a.intl) },
      });
    }
  }

  // só a foto mais recente de ativos de cada cliente
  const latestPosDate = new Map<string, string>();
  for (const p of pos) {
    const cur = latestPosDate.get(p.clientId);
    if (!cur || p.asOf > cur) latestPosDate.set(p.clientId, p.asOf);
  }
  const posBy = new Map<string, Position[]>();
  for (const p of pos) {
    if (p.asOf !== latestPosDate.get(p.clientId)) continue;
    const list = posBy.get(p.clientId) ?? [];
    list.push({
      id: p.id,
      assetClass: p.assetClass as Position["assetClass"],
      product: p.product,
      subProduct: p.subProduct,
      name: p.name,
      issuer: p.issuer,
      maturity: p.maturity,
      quantity: p.quantity === null ? null : Number(p.quantity),
      value: Number(p.value),
      profitability: p.profitability === null ? null : Number(p.profitability),
      rateLabel: p.rateLabel,
      liquidity: p.liquidity as Position["liquidity"],
      liquidityDays: p.liquidityDays,
    });
    posBy.set(p.clientId, list);
  }

  // Cliente zerado some da Diversificação: os ativos antigos não são mais dele.
  for (const [id, snaps] of snapsBy) {
    const last = snaps.reduce((a, b) => (b.asOf > a.asOf ? b : a));
    const data = latestPosDate.get(id);
    if (last.balance <= 0 && data && data < last.asOf) {
      posBy.delete(id);
      latestPosDate.delete(id);
    }
  }

  return rows.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    openedOn: c.openedOn,
    suitability: c.suitability,
    lastMovementAt: c.lastMovementAt?.toISOString() ?? null,
    snapshots: (snapsBy.get(c.id) ?? []).sort((a, b) => a.asOf.localeCompare(b.asOf)),
    allocation: latestAlloc.get(c.id)?.dist ?? null,
    positions: (posBy.get(c.id) ?? []).sort((a, b) => b.value - a.value),
    positionsAsOf: latestPosDate.get(c.id) ?? null,
  }));
}

/** Fechamento mais recente de toda a base (referência para "saldo desatualizado"). */
export async function loadReferenceDate(db: Database): Promise<string | null> {
  const [row] = await db.select({ d: max(balanceSnapshots.asOf) }).from(balanceSnapshots);
  return row?.d ?? null;
}
