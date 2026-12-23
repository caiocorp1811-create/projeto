import ExcelJS from "exceljs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { WorkbookFormatError } from "./cells";
import { allocationFromPositions, classify, liquidityOf, parseCarteira, parseDiversificacao, rateFromText } from "./parse-hub";

async function xlsx(rows: ExcelJS.CellValue[][], titulo = true): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Relatório");
  // os relatórios do HUB têm linhas de título antes do cabeçalho
  if (titulo) {
    ws.addRow(["Relatório gerado em 19/11/2026"]);
    ws.addRow([]);
  }
  for (const r of rows) ws.addRow(r);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("parseCarteira (Minha carteira)", () => {
  it("lê conta, nome, patrimônio, disponível, suitability e última movimentação", async () => {
    const data = await xlsx([
      ["Conta", "Saldo disponível", "Cliente", "Patrimônio XP", "Suitability", "Data/hr da últ. mov."],
      [15395974, "R$ 8.450,20", "YASMIN KAORI", "R$ 201.171,75", "Moderado", "18/11/2026 14:32"],
      [123, 0, "ANA", 1000.5, "Conservador", new Date("2026-11-01T12:00:00Z")],
      ["Total", null, null, 202172.25, null, null],
    ]);
    const r = await parseCarteira(data);
    expect(r.warnings).toEqual([]);
    expect(r.clients).toHaveLength(2);
    expect(r.clients[0]).toMatchObject({
      code: "15395974",
      name: "YASMIN KAORI",
      balance: 201171.75,
      available: 8450.2,
      suitability: "Moderado",
      lastMovementAt: "2026-11-18T17:32:00.000Z",
    });
    expect(r.clients[1]).toMatchObject({ code: "123", available: 0, lastMovementAt: "2026-11-01T12:00:00.000Z" });
  });

  it("aceita relatório só com a coluna Cliente como conta", async () => {
    const r = await parseCarteira(await xlsx([["Cliente", "Patrimônio XP"], [42, 10]], false));
    expect(r.clients[0]).toMatchObject({ code: "42", name: "Conta 42", balance: 10, available: null, suitability: null });
  });

  it("avisa linhas sem conta, repetidas ou sem patrimônio", async () => {
    const r = await parseCarteira(
      await xlsx([
        ["Conta", "Cliente", "Patrimônio XP"],
        [null, "SEM CONTA", 10],
        [1, "A", 10],
        [1, "A DE NOVO", 20],
        [2, "B", null],
      ]),
    );
    expect(r.clients.map((c) => c.code)).toEqual(["1"]);
    expect(r.warnings.map((w) => w.message)).toEqual([
      'Cliente "SEM CONTA" sem conta válida: linha ignorada.',
      "Conta 1 repetida: linha ignorada.",
      "Conta 2 sem Patrimônio XP: linha ignorada.",
    ]);
  });

  it("recusa arquivo de outro formato", async () => {
    await expect(parseCarteira(await xlsx([["Nome", "Telefone"], ["x", 1]]))).rejects.toBeInstanceOf(WorkbookFormatError);
  });
});

describe("parseDiversificacao", () => {
  it("lê os ativos, classifica e deduz liquidez e taxa", async () => {
    const data = await xlsx([
      ["Assessor", "Cliente", "Produto", "Sub Produto", "Ativo", "Emissor", "Data de Vencimento", "Quantidade", "NET"],
      ["A1", 15395974, "Renda Variável", "Ações", "PETR4", null, null, 1000, 28450],
      ["A1", 15395974, "Renda Fixa", "Crédito Privado", "CDB BANCO MASTER - DEZ/2026 - 13,5%", "Banco Master", "05/12/2026", 32, "32.000,00"],
      ["A1", 15395974, "Renda Fixa", "Títulos Públicos", "TESOURO IPCA+ 2035", null, new Date("2035-05-15T00:00:00Z"), 2, 5000],
      ["A1", 15395974, "Fundos de Investimentos", "Internacional", "XP GLOBAL FIA IE", null, null, 10, 9000],
      ["A1", 15395974, "Renda Fixa", "CDB", "CDB XP LIQUIDEZ DIARIA 100% CDI", null, "10/10/2028", 1, 1000],
      [null, "Total", null, null, null, null, null, null, 75450],
    ]);
    const r = await parseDiversificacao(data);
    expect(r.warnings).toEqual([]);
    expect(r.positions.map((p) => [p.name, p.assetClass, p.liquidity, p.liquidityDays])).toEqual([
      ["PETR4", "rv", "dias", 2],
      ["CDB BANCO MASTER - DEZ/2026 - 13,5%", "rf", "vencimento", null],
      ["TESOURO IPCA+ 2035", "rf", "dias", 1],
      ["XP GLOBAL FIA IE", "int", null, null],
      ["CDB XP LIQUIDEZ DIARIA 100% CDI", "rf", "diaria", 0],
    ]);
    expect(r.positions[1]).toMatchObject({ code: "15395974", maturity: "2026-12-05", value: 32000, profitability: 0.135, issuer: "Banco Master" });
    expect(r.positions[4]).toMatchObject({ profitability: null, rateLabel: "100% do CDI" });
  });

  it("usa colunas de rentabilidade e liquidez quando existem", async () => {
    const r = await parseDiversificacao(
      await xlsx([
        ["Conta", "Nome", "Ativo", "Valor", "Rentabilidade", "Liquidez"],
        [7, "ANA", "FUNDO X", 100, "12,4%", "D+30"],
        [7, "ANA", "VALE3", 50, -0.018, "D+2"],
      ]),
    );
    expect(r.positions[0]).toMatchObject({ clientName: "ANA", profitability: 0.124, liquidity: "dias", liquidityDays: 30 });
    expect(r.positions[1]).toMatchObject({ assetClass: "rv", profitability: -0.018 });
  });
});

/** Reescreve o .xlsx como o HUB XP gera: XML com prefixo "x:" e metadados com campos extras. */
async function comoHub(data: Uint8Array): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(data);
  for (const nome of Object.keys(zip.files).filter((n) => /^xl\/(workbook|sharedStrings|styles|worksheets\/.*)\.xml$/.test(n))) {
    const xml = await zip.file(nome)!.async("string");
    zip.file(
      nome,
      xml
        .replace(/<(\/?)(?![?!])([A-Za-z])/g, "<$1x:$2")
        .replace('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'),
    );
  }
  zip.file("docProps/core.xml", '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><cp:naoExiste/></cp:coreProperties>');
  return zip.generateAsync({ type: "uint8array" });
}

describe("formato real do HUB XP", () => {
  it("abre o XML com prefixo e lê a Minha carteira", async () => {
    const data = await comoHub(
      await xlsx([
        ["Conta", "Cliente", "Suitability", "Investidor", "Segmento", "Saldo disponível", "Patrimônio XP", "Data/hr da últ. mov."],
        [101, "ANA", "SEM PERFIL", "Regular", "Digital", 10.5, 1000, "16/12/2026 18h48"],
      ]),
    );
    expect((await parseCarteira(data)).clients).toEqual([
      { code: "101", name: "ANA", suitability: "SEM PERFIL", lastMovementAt: "2026-12-16T21:48:00.000Z", balance: 1000, available: 10.5, row: 4 },
    ]);
  });

  it("usa o fator de risco, separa conta internacional e saldo, e ignora posições zeradas", async () => {
    const d = new Date("2026-12-17T00:00:00Z");
    const ne = "NÃO ENCONTRADO";
    const r = await parseDiversificacao(
      await comoHub(
        await xlsx(
          [
            ["Assessor", "Cliente", "Produto", "Sub Produto", "CNPJ Fundo", "Fator de Risco", "Ativo", "Emissor", "Data de Vencimento", "Quantidade", "NET", "Data"],
            ["1", "101", "Disney", ne, ne, "", ne, ne, "", 2, 50, d],
            ["1", "101", "INVESTMENTS", "DIGITAL - FLU", "", "", "Cash", "", "", 1, 10, d],
            ["1", "101", "INVESTMENTS", "DIGITAL - FLU", "", "", "Cash", "", "", 0, 0, d],
            ["1", "101", "Somente Financeiro", "Saldo em Conta", "", "", "Saldo em Conta", "", "", 1, 20, d],
            ["1", "101", "Renda Variável", "Ação", "", "Renda Variável Global", "IVVB11", "", "", 1, 30, d],
            ["1", "101", "Renda Variável", "Fundo Imobiliário", "", "Fundos Listados", "MXRF11", "", "", 1, 40, d],
            ["1", "101", "Fundos", "Multimercado", "", "Multimercados", "FUNDO HEDGE FIM", "", "", 1, 60, d],
            ["1", "101", "Fundos", "Renda Fixa", "", "Pós-Fixado", "TREND DI FIC RF SIMPLES RL", "", "", 1, 70, d],
            ["1", "101", "Renda Fixa", "Produto Estruturado", "", "Multimercados", "COE XP0122F5CQU", "", new Date("2027-06-01T00:00:00Z"), 1, 80, d],
          ],
          false,
        ),
      ),
    );
    expect(r.warnings).toEqual([]);
    expect(r.asOf).toBe("2026-12-17");
    expect(r.positions.map((p) => [p.name, p.assetClass, p.liquidity, p.liquidityDays])).toEqual([
      ["Disney", "int", null, null],
      ["Cash", "int", "diaria", 0],
      ["Saldo em Conta", "ci", "diaria", 0],
      ["IVVB11", "int", "dias", 2],
      ["MXRF11", "rv", "dias", 2],
      ["FUNDO HEDGE FIM", "rv", null, null],
      ["TREND DI FIC RF SIMPLES RL", "rf", "diaria", 0],
      ["COE XP0122F5CQU", "rf", "vencimento", null],
    ]);
    expect(r.positions[0]).toMatchObject({ code: "101", issuer: null, subProduct: null });
  });
});

describe("regras de classificação", () => {
  it("classify", () => {
    expect(classify("Renda Fixa", null, "LCA BANCO X")).toBe("rf");
    expect(classify("Fundos", "Fundos Imobiliários", "XPML11")).toBe("rv");
    expect(classify(null, null, "BOVA11")).toBe("rv");
    expect(classify("Previdência", null, "XP PREV")).toBe("rf");
    expect(classify("Internacional", null, "AAPL34")).toBe("int");
  });

  it("rateFromText", () => {
    expect(rateFromText("IPCA + 6,2%")).toEqual({ label: "IPCA + 6,2%", value: 0.062 });
    expect(rateFromText("110% CDI")).toEqual({ label: "110% do CDI", value: null });
    expect(rateFromText("CDI + 1,5%")).toEqual({ label: "CDI + 1,5%", value: null });
    expect(rateFromText("LCI 2027")).toEqual({ label: null, value: null });
  });

  it("liquidityOf", () => {
    expect(liquidityOf("Diária", "rf", "", null)).toEqual({ liquidity: "diaria", liquidityDays: 0 });
    expect(liquidityOf("No vencimento", "rf", "", null)).toEqual({ liquidity: "vencimento", liquidityDays: null });
    expect(liquidityOf(null, "rf", "FUNDO MULTIMERCADO", null)).toEqual({ liquidity: null, liquidityDays: null });
  });

  it("allocationFromPositions", () => {
    expect(
      allocationFromPositions([
        { assetClass: "rf", value: 50 },
        { assetClass: "rv", value: 30 },
        { assetClass: "int", value: 20 },
      ]),
    ).toEqual({ rf: 0.5, rv: 0.3, ci: 0, intl: 0.2 });
    expect(allocationFromPositions([])).toBeNull();
  });
});
