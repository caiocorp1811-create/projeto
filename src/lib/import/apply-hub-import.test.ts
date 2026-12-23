import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Database } from "@/db";
import { attentionPoints } from "@/lib/attention";
import { clientDetail, dashboard } from "@/lib/metrics";
import { loadClients } from "@/lib/queries";
import { applyHubImport } from "./apply-hub-import";
import type { CarteiraResult, DiversificacaoResult, ParsedPosition } from "./parse-hub";

async function freshDb() {
  const client = new PGlite();
  const dir = path.resolve(import.meta.dirname, "../../../drizzle");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(path.join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (stmt.trim()) await client.exec(stmt);
    }
  }
  const db = drizzle(client, { schema });
  Object.assign(db, {
    batch: async (stmts: PromiseLike<unknown>[]) => {
      for (const s of stmts) await s;
    },
  });
  return db as unknown as Database & typeof db;
}

const carteira = (balance = 1000, available: number | null = 50_000): CarteiraResult => ({
  clients: [
    { code: "101", name: "ANA SOUZA", suitability: "Moderado", lastMovementAt: "2026-11-01T12:00:00.000Z", balance, available, row: 2 },
    { code: "102", name: "BIA", suitability: null, lastMovementAt: null, balance: 500, available: 0, row: 3 },
  ],
  warnings: [],
});

const pos = (over: Partial<ParsedPosition>): ParsedPosition => ({
  code: "101",
  clientName: null,
  assetClass: "rf",
  product: null,
  subProduct: null,
  name: "CDB",
  issuer: null,
  maturity: null,
  quantity: null,
  value: 100,
  profitability: null,
  rateLabel: null,
  liquidity: null,
  liquidityDays: null,
  ...over,
});

const div = (list: ParsedPosition[] = [
  pos({ name: "PETR4", assetClass: "rv", value: 600, profitability: 0.124 }),
  pos({ name: "CDB X", value: 400, maturity: "2026-11-20", profitability: 0.13 }),
  pos({ code: "999", name: "ÓRFÃO", value: 1 }),
]): DiversificacaoResult => ({ positions: list, warnings: [] });

let db: Awaited<ReturnType<typeof freshDb>>;
beforeEach(async () => {
  db = await freshDb();
});

describe("applyHubImport", () => {
  it("cria clientes, saldo na data, ativos e distribuição; ignora conta desconhecida", async () => {
    const s = await applyHubImport(db, carteira(), div(), { asOf: "2026-11-19", files: ["c.xlsx", "d.xlsx"], hash: "h1" });
    expect(s).toMatchObject({
      tipo: "hub",
      arquivo: "c.xlsx + d.xlsx",
      clientes: { na_planilha: 2, novos: 2 },
      saldos: { novos: 2 },
      diversificacoes: 1,
      ativos: 2,
    });
    expect(s.avisos.map((a) => a.mensagem)).toEqual([
      "Diversificação: conta 999 não está em Minha carteira nem no cadastro; ativos ignorados.",
    ]);
    const [ana] = (await loadClients(db, undefined, { withPositions: true })).filter((c) => c.code === "101");
    expect(ana).toMatchObject({ suitability: "Moderado", allocation: { rf: 0.4, rv: 0.6, ci: 0, int: 0 }, positionsAsOf: "2026-11-19" });
    expect(ana.snapshots).toEqual([{ asOf: "2026-11-19", balance: 1000, available: 50000 }]);
    expect(ana.positions!.map((p) => p.name)).toEqual(["PETR4", "CDB X"]);

    const d = clientDetail(ana, "2026-11-19");
    expect(d.saldo_disponivel).toBe(50000);
    expect(d.aderencia).toMatchObject({ perfil: "moderado", desenquadrado: true });
    expect(d.destaques?.maior.nome).toBe("CDB X");
    expect(d.destaques?.menor?.nome).toBe("PETR4");
  });

  it("importação em outro dia vira histórico; no mesmo dia substitui", async () => {
    await applyHubImport(db, carteira(1000), div(), { asOf: "2026-10-09", files: ["a", "b"], hash: "h1" });
    await applyHubImport(db, carteira(1100), div([pos({ name: "NOVO", value: 1100 })]), { asOf: "2026-11-19", files: ["a", "b"], hash: "h2" });
    const s = await applyHubImport(db, carteira(1200), div([pos({ name: "NOVO 2", value: 1200 })]), { asOf: "2026-11-19", files: ["a", "b"], hash: "h3" });
    expect(s.saldos).toEqual({ novos: 0, alterados: 1, inalterados: 1 });

    const [ana] = (await loadClients(db, undefined, { withPositions: true })).filter((c) => c.code === "101");
    expect(ana.snapshots.map((x) => [x.asOf, x.balance])).toEqual([
      ["2026-10-09", 1000],
      ["2026-11-19", 1200],
    ]);
    expect(ana.positions!.map((p) => p.name)).toEqual(["NOVO 2"]);
    expect((await db.select({ n: count() }).from(schema.positions))[0].n).toBe(3); // 2 de outubro + 1 de hoje
  });

  it("valores por classe somam os ativos, com a conta internacional fora do Patrimônio XP", async () => {
    const lista = [pos({ name: "CDB", value: 1000 }), pos({ name: "Cash", assetClass: "int", value: 3000 })];
    await applyHubImport(db, carteira(1000), div(lista), { asOf: "2026-11-19", files: ["a", "b"], hash: "h1" });
    const todos = await loadClients(db, undefined, { withPositions: true });
    const d = clientDetail(todos.find((c) => c.code === "101")!, "2026-11-19");
    expect(d.saldo_atual).toBe(1000);
    expect(d.total_distribuido).toBe(4000);
    expect(d.valor_por_classe).toEqual({ rf: 1000, rv: 0, ci: 0, int: 3000 });
    expect(dashboard(todos)).toMatchObject({ valor_por_classe: { rf: 1000, int: 3000 }, distribuicao: { rf: 0.25, int: 0.75 } });
  });

  it("cliente zerado perde os ativos antigos", async () => {
    await applyHubImport(db, carteira(1000), div(), { asOf: "2026-11-19", files: ["a", "b"], hash: "h1" });
    await applyHubImport(db, carteira(0), div([pos({ code: "102", value: 500 })]), { asOf: "2026-12-18", files: ["a", "b"], hash: "h2" });
    const ana = (await loadClients(db, undefined, { withPositions: true })).find((c) => c.code === "101")!;
    expect(ana.positions).toEqual([]);
  });

  it("avisa quando a Diversificação é de outra época", async () => {
    const s = await applyHubImport(db, carteira(), { ...div([pos({})]), asOf: "2026-11-01" }, { asOf: "2026-11-19", files: ["a", "b"], hash: "h1" });
    expect(s.avisos[0].mensagem).toContain("Diversificação é de 01/11/2026");
    const ok = await applyHubImport(db, carteira(), { ...div([pos({})]), asOf: "2026-11-18" }, { asOf: "2026-11-19", files: ["a", "b"], hash: "h2" });
    expect(ok.avisos).toEqual([]);
  });

  it("suitability vazio não apaga o perfil já conhecido", async () => {
    await applyHubImport(db, carteira(), div(), { asOf: "2026-11-19", files: ["a", "b"], hash: "h1" });
    const sem = carteira();
    sem.clients[0].suitability = null;
    await applyHubImport(db, sem, div(), { asOf: "2026-11-20", files: ["a", "b"], hash: "h2" });
    const [ana] = (await loadClients(db)).filter((c) => c.code === "101");
    expect(ana.suitability).toBe("Moderado");
  });

  it("os dados importados geram os pontos de atenção", async () => {
    await applyHubImport(db, carteira(), div(), { asOf: "2026-11-19", files: ["a", "b"], hash: "h1" });
    const clients = await loadClients(db, undefined, { withPositions: true });
    const pontos = attentionPoints({
      clients,
      tarefas: [],
      ultimoContexto: new Map([[clients.find((c) => c.code === "101")!.id, "2026-09-01"]]),
      hoje: "2026-11-19",
    });
    expect(pontos.map((p) => [p.tipo, p.urgente])).toEqual([
      ["desenquadrado", true],
      ["vencimento", true], // vence amanhã
      ["liquidez", false],
      ["followup", false],
    ]);
    expect(pontos.find((p) => p.tipo === "desenquadrado")!.detalhe).toBe("Renda variável em 60% (limite do perfil: 30%)");
    expect(pontos.find((p) => p.tipo === "vencimento")!.detalhe).toBe("CDB X vence amanhã (R$ 400)");
    expect(pontos.find((p) => p.tipo === "liquidez")!.detalhe).toBe("Saldo parado: R$ 50.000,00 há 18 dias");
    expect(pontos.find((p) => p.tipo === "followup")!.detalhe).toBe("79 dias sem revisão de carteira");
  });
});
