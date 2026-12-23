import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { type Database, tables } from "@/db";
import type { ImportSummary } from "./apply-import";
import { allocationFromPositions, type CarteiraResult, type DiversificacaoResult } from "./parse-hub";

const { clients, imports, balanceSnapshots, allocationSnapshots, positions } = tables;

/** Lotes de linhas por INSERT, para não passar do limite de parâmetros do Postgres. */
const CHUNK = 500;
const chunks = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/**
 * Grava a importação do HUB XP (Minha carteira + Diversificação) como uma foto
 * da carteira na data `asOf` (o dia do download). Cada importação vira um
 * ponto no histórico do cliente: não é preciso manter uma coluna por mês.
 *
 * - Clientes: cria os novos e atualiza nome, suitability e última movimentação.
 * - Saldo: Patrimônio XP e saldo disponível na data (reimportar no mesmo dia substitui).
 * - Ativos: a lista do dia substitui a anterior do mesmo dia, cliente a cliente.
 * - Distribuição por classe: calculada dos ativos.
 *
 * Tudo em um único lote atômico.
 */
export async function applyHubImport(
  db: Database,
  carteira: CarteiraResult,
  diversificacao: DiversificacaoResult,
  opts: { asOf: string; files: string[]; hash: string },
): Promise<ImportSummary> {
  const { asOf } = opts;
  const avisos = [
    ...carteira.warnings.map((w) => ({ linha: w.row, mensagem: `Minha carteira: ${w.message}` })),
    ...diversificacao.warnings.map((w) => ({ linha: w.row, mensagem: `Diversificação: ${w.message}` })),
  ];

  // o relatório costuma ser do dia útil anterior ao download; mais que isso é arquivo antigo
  if (diversificacao.asOf) {
    const dias = Math.abs(Date.parse(asOf) - Date.parse(diversificacao.asOf)) / 86_400_000;
    if (dias > 4) {
      const [a, m, d] = diversificacao.asOf.split("-");
      avisos.push({ linha: null, mensagem: `Diversificação é de ${d}/${m}/${a}, longe da data da posição escolhida. Confira os arquivos.` });
    }
  }

  const carteiraCodes = new Set(carteira.clients.map((c) => c.code));
  const divCodes = [...new Set(diversificacao.positions.map((p) => p.code))];
  const allCodes = [...new Set([...carteiraCodes, ...divCodes])];

  const existing = await db
    .select({ id: clients.id, code: clients.code })
    .from(clients)
    .where(inArray(clients.code, allCodes));
  const idByCode = new Map(existing.map((c) => [c.code, c.id]));
  const novos = carteira.clients.filter((c) => !idByCode.has(c.code)).length;
  for (const c of carteira.clients) if (!idByCode.has(c.code)) idByCode.set(c.code, randomUUID());

  // Ativos de quem não está na carteira nem no banco: sem saldo não dá para usar.
  const semCliente = divCodes.filter((c) => !idByCode.has(c));
  for (const code of semCliente) {
    avisos.push({ linha: null, mensagem: `Diversificação: conta ${code} não está em Minha carteira nem no cadastro; ativos ignorados.` });
  }
  const positionsOk = diversificacao.positions.filter((p) => idByCode.has(p.code));
  const divClientIds = [...new Set(positionsOk.map((p) => idByCode.get(p.code)!))];

  // contagem de saldos novos/alterados/iguais
  const existingIds = existing.map((c) => c.id);
  const before = existingIds.length
    ? await db
        .select({ clientId: balanceSnapshots.clientId, balance: balanceSnapshots.balance })
        .from(balanceSnapshots)
        .where(and(inArray(balanceSnapshots.clientId, existingIds), eq(balanceSnapshots.asOf, asOf)))
    : [];
  const prev = new Map(before.map((b) => [b.clientId, Number(b.balance)]));
  let saldosNovos = 0;
  let saldosAlterados = 0;
  let saldosInalterados = 0;
  for (const c of carteira.clients) {
    const p = prev.get(idByCode.get(c.code)!);
    if (p === undefined) saldosNovos++;
    else if (p !== c.balance) saldosAlterados++;
    else saldosInalterados++;
  }

  const [sameFile] = await db.select({ id: imports.id }).from(imports).where(eq(imports.fileHash, opts.hash)).limit(1);

  // distribuição por cliente a partir dos ativos
  const byClient = new Map<string, typeof positionsOk>();
  for (const p of positionsOk) {
    const id = idByCode.get(p.code)!;
    byClient.set(id, [...(byClient.get(id) ?? []), p]);
  }
  const allocations = [...byClient.entries()]
    .map(([clientId, list]) => ({ clientId, dist: allocationFromPositions(list) }))
    .filter((a): a is { clientId: string; dist: NonNullable<typeof a.dist> } => a.dist !== null);

  const importId = randomUUID();
  const summary: ImportSummary = {
    importacao_id: importId,
    arquivo: opts.files.join(" + "),
    tipo: "hub",
    ja_importado: Boolean(sameFile),
    datas_fechamento: [asOf],
    clientes: { na_planilha: carteira.clients.length, novos, atualizados: carteira.clients.length - novos },
    saldos: { novos: saldosNovos, alterados: saldosAlterados, inalterados: saldosInalterados },
    diversificacoes: allocations.length,
    ativos: positionsOk.length,
    avisos,
  };

  const statements: BatchItem<"pg">[] = [
    db.insert(imports).values({ id: importId, filename: summary.arquivo, fileHash: opts.hash, kind: "hub", summary }),
    db
      .insert(clients)
      .values(
        carteira.clients.map((c) => ({
          id: idByCode.get(c.code)!,
          code: c.code,
          name: c.name,
          suitability: c.suitability,
          lastMovementAt: c.lastMovementAt ? new Date(c.lastMovementAt) : null,
        })),
      )
      .onConflictDoUpdate({
        target: clients.code,
        set: {
          name: sql`excluded.name`,
          // não apaga o que já se sabe se a célula vier vazia
          suitability: sql`coalesce(excluded.suitability, ${clients.suitability})`,
          lastMovementAt: sql`coalesce(excluded.last_movement_at, ${clients.lastMovementAt})`,
          updatedAt: sql`now()`,
        },
      }),
    db
      .insert(balanceSnapshots)
      .values(
        carteira.clients.map((c) => ({
          clientId: idByCode.get(c.code)!,
          asOf,
          balance: c.balance.toFixed(2),
          available: c.available === null ? null : c.available.toFixed(2),
          importId,
        })),
      )
      .onConflictDoUpdate({
        target: [balanceSnapshots.clientId, balanceSnapshots.asOf],
        set: { balance: sql`excluded.balance`, available: sql`excluded.available`, importId: sql`excluded.import_id` },
      }),
  ];

  if (divClientIds.length > 0) {
    statements.push(
      db.delete(positions).where(and(eq(positions.asOf, asOf), inArray(positions.clientId, divClientIds))),
    );
    for (const part of chunks(positionsOk)) {
      statements.push(
        db.insert(positions).values(
          part.map((p) => ({
            clientId: idByCode.get(p.code)!,
            asOf,
            assetClass: p.assetClass,
            product: p.product,
            subProduct: p.subProduct,
            name: p.name,
            issuer: p.issuer,
            maturity: p.maturity,
            quantity: p.quantity === null ? null : String(p.quantity),
            value: p.value.toFixed(2),
            profitability: p.profitability === null ? null : String(Math.round(p.profitability * 1e6) / 1e6),
            rateLabel: p.rateLabel,
            liquidity: p.liquidity,
            liquidityDays: p.liquidityDays,
            importId,
          })),
        ),
      );
    }
  }
  for (const part of chunks(allocations)) {
    statements.push(
      db
        .insert(allocationSnapshots)
        .values(
          part.map((a) => ({
            clientId: a.clientId,
            asOf,
            rf: String(a.dist.rf),
            rv: String(a.dist.rv),
            ci: String(a.dist.ci),
            intl: String(a.dist.intl),
            importId,
          })),
        )
        .onConflictDoUpdate({
          target: [allocationSnapshots.clientId, allocationSnapshots.asOf],
          set: {
            rf: sql`excluded.rf`,
            rv: sql`excluded.rv`,
            ci: sql`excluded.ci`,
            intl: sql`excluded.intl`,
            importId: sql`excluded.import_id`,
          },
        }),
    );
  }

  await db.batch(statements as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  return summary;
}
