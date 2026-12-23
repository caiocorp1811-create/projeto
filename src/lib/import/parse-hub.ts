/**
 * Leitura dos dois relatórios baixados do HUB XP:
 *
 * - "Minha carteira": uma linha por cliente (Conta, Cliente, Saldo disponível,
 *   Patrimônio XP, Suitability, Data/hr da últ. mov.). Vira o saldo do cliente
 *   na data da importação.
 * - "Diversificação": uma linha por ativo de cada cliente (Assessor, Cliente,
 *   Produto, Sub Produto, CNPJ Fundo, Fator de Risco, Ativo, Emissor, Data de
 *   Vencimento, Quantidade, NET e Data). "Cliente" é o número da conta. Vira a
 *   lista de ativos e a distribuição por classe.
 *
 * O Patrimônio XP não soma a conta internacional (produtos INVESTMENTS e Disney),
 * que só aparece na Diversificação.
 *
 * As colunas são achadas pelo nome do cabeçalho (com sinônimos), não pela
 * posição: o HUB muda a ordem e às vezes coloca linhas de título no topo.
 */
import {
  cleanText,
  findHeader,
  loadWorkbook,
  plain,
  round2,
  toCode,
  toIsoDate,
  toNumber,
  toTimestamp,
  WorkbookFormatError,
} from "./cells";
import type { ParseWarning } from "./parse-workbook";

export type AssetClass = "rf" | "rv" | "ci" | "int";

export type CarteiraClient = {
  code: string;
  name: string;
  suitability: string | null;
  lastMovementAt: string | null;
  balance: number;
  available: number | null;
  row: number;
};

export type CarteiraResult = { clients: CarteiraClient[]; warnings: ParseWarning[] };

export type ParsedPosition = {
  code: string;
  /** Nome do cliente, se o relatório trouxer (para criar quem não está na carteira). */
  clientName: string | null;
  assetClass: AssetClass;
  product: string | null;
  subProduct: string | null;
  name: string;
  issuer: string | null;
  maturity: string | null;
  quantity: number | null;
  value: number;
  profitability: number | null;
  rateLabel: string | null;
  liquidity: "diaria" | "dias" | "vencimento" | null;
  liquidityDays: number | null;
};

export type DiversificacaoResult = {
  positions: ParsedPosition[];
  warnings: ParseWarning[];
  /** Data de referência do relatório (coluna "Data"), se houver. */
  asOf?: string | null;
};

// --- Minha carteira --------------------------------------------------------

const CARTEIRA = {
  conta: { sinonimos: ["CONTA", "CONTAXP", "CODIGO", "CODCLIENTE", "CODIGOCLIENTE", "CODIGODOCLIENTE", "NCONTA", "NUMERODACONTA"] },
  cliente: { sinonimos: ["CLIENTE", "NOME", "NOMECLIENTE", "NOMEDOCLIENTE"] },
  patrimonio: {
    sinonimos: ["PATRIMONIOXP", "PATRIMONIO", "PATRIMONIOTOTAL", "NET", "NETTOTAL", "SALDOTOTAL", "PL", "PLTOTAL"],
  },
  disponivel: {
    sinonimos: ["SALDODISPONIVEL", "DISPONIVEL", "SALDOEMCONTA", "SALDOCC", "SALDOCONTACORRENTE", "SALDOD0", "SALDO"],
  },
  suitability: { sinonimos: ["SUITABILITY", "PERFIL", "PERFILDOINVESTIDOR", "PERFILSUITABILITY", "PERFILDERISCO"] },
  ultimaMov: {
    sinonimos: ["DATAHRDAULTMOV", "DATAHORADAULTIMAMOVIMENTACAO", "ULTIMAMOVIMENTACAO", "DATAULTIMAMOVIMENTACAO", "ULTMOV"],
    prefixos: ["DATAHRDAULT", "DATAHORADAULT", "DTULT"],
  },
};

export async function parseCarteira(data: ArrayBuffer | Uint8Array): Promise<CarteiraResult> {
  const workbook = await loadWorkbook(data);
  const h = findHeader(workbook, CARTEIRA, [
    ["conta", "patrimonio"],
    ["cliente", "patrimonio"],
  ]);
  if (!h) {
    throw new WorkbookFormatError(
      'Não reconheci o relatório "Minha carteira": ele precisa ter as colunas "Conta" (ou "Cliente") e "Patrimônio XP".',
    );
  }
  const { ws, headerRow, cols } = h;

  // Em alguns relatórios a coluna "Cliente" é o número da conta e não há "Conta".
  let codeCol = cols.conta ?? 0;
  let nameCol = cols.cliente ?? 0;
  if (!codeCol && nameCol) {
    codeCol = nameCol;
    nameCol = 0;
  }

  const result: CarteiraResult = { clients: [], warnings: [] };
  const warn = (row: number | null, message: string) => result.warnings.push({ row, message });
  const seen = new Set<string>();

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cell = (col: number | undefined) => (col ? plain(row.getCell(col).value) : null);
    const code = toCode(cell(codeCol));
    const name = cleanText(cell(nameCol)) || null;
    if (!code) {
      if (name && !/^total/i.test(name)) warn(r, `Cliente "${name}" sem conta válida: linha ignorada.`);
      continue;
    }
    if (seen.has(code)) {
      warn(r, `Conta ${code} repetida: linha ignorada.`);
      continue;
    }
    const patrimonio = toNumber(cell(cols.patrimonio));
    if (patrimonio === null) {
      warn(r, `Conta ${code} sem Patrimônio XP: linha ignorada.`);
      continue;
    }
    if (patrimonio < 0) {
      warn(r, `Patrimônio negativo na conta ${code}: linha ignorada.`);
      continue;
    }
    seen.add(code);
    const disponivel = toNumber(cell(cols.disponivel));
    const suitability = cleanText(cell(cols.suitability)) || null;
    result.clients.push({
      code,
      // sem coluna de nome, o código serve de nome até alguém editar
      name: name ?? `Conta ${code}`,
      suitability,
      lastMovementAt: toTimestamp(cell(cols.ultimaMov)),
      balance: round2(patrimonio),
      available: disponivel === null ? null : round2(disponivel),
      row: r,
    });
  }

  if (result.clients.length === 0) throw new WorkbookFormatError("Nenhum cliente encontrado no relatório Minha carteira.");
  return result;
}

// --- Diversificação --------------------------------------------------------

const DIVERSIFICACAO = {
  conta: { sinonimos: ["CONTA", "CONTAXP", "CODIGO", "CODCLIENTE", "CODIGOCLIENTE", "CODIGODOCLIENTE", "NCONTA"] },
  cliente: { sinonimos: ["CLIENTE"] },
  nome: { sinonimos: ["NOME", "NOMECLIENTE", "NOMEDOCLIENTE"] },
  produto: { sinonimos: ["PRODUTO", "CLASSE", "CLASSEDEATIVO", "CLASSEDOATIVO", "TIPO", "TIPODEATIVO", "MERCADO", "CATEGORIA"] },
  subProduto: { sinonimos: ["SUBPRODUTO", "SUBCLASSE", "SUBCATEGORIA", "SUBTIPO", "ESTRATEGIA"] },
  fator: { sinonimos: ["FATORDERISCO", "FATOR"] },
  data: { sinonimos: ["DATA", "DATAREFERENCIA", "DATADEREFERENCIA", "DATAPOSICAO"] },
  ativo: { sinonimos: ["ATIVO", "PAPEL", "NOMEDOATIVO", "DESCRICAO", "TICKER", "ATIVOPRODUTO", "TITULO"] },
  emissor: { sinonimos: ["EMISSOR", "EMISSORA", "INSTITUICAO", "GESTOR"] },
  vencimento: { sinonimos: ["DATADEVENCIMENTO", "VENCIMENTO", "DATAVENCIMENTO", "DTVENCIMENTO"] },
  quantidade: { sinonimos: ["QUANTIDADE", "QTD", "QTDE"] },
  valor: {
    sinonimos: ["NET", "VALOR", "VALORBRUTO", "SALDOBRUTO", "SALDO", "POSICAO", "VALORATUAL", "FINANCEIRO", "VALORLIQUIDO", "POSICAOBRUTA"],
  },
  rentabilidade: {
    sinonimos: ["RENTABILIDADE", "RENTAB", "RENT", "RENTABILIDADEPERC", "RENTABILIDADEACUMULADA", "RENTABILIDADETOTAL", "RETORNO"],
    prefixos: ["RENTABILIDADE"],
  },
  taxa: { sinonimos: ["TAXA", "TAXADECOMPRA", "TAXACOMPRA", "INDEXADOR", "TAXAINDEXADOR", "REMUNERACAO"] },
  liquidez: { sinonimos: ["LIQUIDEZ", "PRAZODELIQUIDEZ", "PRAZODERESGATE", "RESGATE", "COTIZACAO", "LIQUIDACAO"] },
};

const temPalavra = (texto: string, re: RegExp) => re.test(texto);
const semAcento = (s: string | null) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

/** O HUB preenche células sem informação com estes textos. */
const semInfo = (s: string) => (/^(NAO ENCONTRADO|NAO APLICAVEL|-)$/.test(semAcento(s)) ? "" : s);

/**
 * Classe do ativo. Vale primeiro o produto (saldo em conta, conta internacional,
 * renda fixa e tesouro), depois o "Fator de Risco" do HUB e, sem ele,
 * palavras-chave no produto, sub produto e nome. O resto é renda fixa.
 *
 * - Renda Variável Global (BDR, ETF e fundo de ações no exterior) é internacional.
 * - Multimercados e alternativos (FIP, ouro, cripto) contam como renda variável,
 *   para não esconder risco de um cliente conservador.
 */
export function classify(produto: string | null, sub: string | null, ativo: string, fator: string | null = null): AssetClass {
  const p = semAcento(produto);
  if (p === "SOMENTE FINANCEIRO" || semAcento(sub) === "SALDO EM CONTA") return "ci";
  if (p === "INVESTMENTS" || p === "DISNEY") return "int";
  if (p === "RENDA FIXA" || p === "TESOURO DIRETO") return "rf";
  const f = semAcento(fator);
  if (f === "RENDA VARIAVEL GLOBAL") return "int";
  if (/^(RENDA VARIAVEL|FUNDOS LISTADOS|MULTIMERCADOS?|ALTERNATIVOS?)$/.test(f)) return "rv";
  if (/^(POS-FIXADO|PRE-FIXADO|INFLACAO)$/.test(f)) return "rf";
  const t = ` ${[produto, sub, ativo].filter(Boolean).join(" ")} `
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();
  if (/^\s*(RF|RENDA FIXA)\s*$/.test(produto?.toUpperCase() ?? "")) return "rf";
  if (/^\s*(RV|RENDA VARIAVEL)\s*$/.test(produto?.toUpperCase() ?? "")) return "rv";
  if (/^\s*(INT|INTERNACIONAL)\.?\s*$/.test(produto?.toUpperCase() ?? "")) return "int";
  if (/^\s*CI\s*$/.test(produto?.toUpperCase() ?? "")) return "ci";
  if (temPalavra(t, /INTERNACIONA|GLOBAL|EXTERIOR|OFFSHORE|INVESTIMENTO NO EXTERIOR|\bUSD\b|DOLAR|\bBDR/)) return "int";
  if (
    temPalavra(
      t,
      /RENDA VARIAVEL|\bACOES\b|\bACAO\b|\bFII\b|FUNDOS? IMOBILIARIO|\bETF\b|OPCOES|OPCAO|\bTERMO\b|ALUGUEL|DERIVATIVO|FUTURO|\bFIAGRO\b|\b[A-Z]{4}(3|4|5|6|11)\b/,
    )
  ) {
    return "rv";
  }
  return "rf";
}

/** "13,5%" ou 13.5 -> 0.135. Números já fracionários (|n| <= 1 em célula numérica) ficam como estão. */
function parsePercent(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? (Math.abs(raw) <= 1 ? raw : raw / 100) : null;
  if (typeof raw === "string") {
    const m = raw.match(/-?\d+(?:[.,]\d+)?/);
    if (!m) return null;
    const n = toNumber(m[0]);
    return n === null ? null : n / 100;
  }
  return null;
}

/**
 * Taxa a partir do texto (coluna de taxa ou nome do ativo): só prefixados e
 * "IPCA + x%" viram número; "% do CDI" fica só como texto, para não misturar
 * 110% do CDI com 13% ao ano no filtro.
 */
export function rateFromText(texto: string | null): { label: string | null; value: number | null } {
  if (!texto) return { label: null, value: null };
  const t = texto.toUpperCase();
  const cdi = t.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:DO\s+)?(?:CDI|DI)\b/);
  if (cdi) return { label: `${cdi[1].replace(".", ",")}% do CDI`, value: null };
  const spread = t.match(/(IPCA|CDI|DI|IGPM|SELIC)\s*\+\s*(\d+(?:[.,]\d+)?)\s*%?/);
  if (spread) {
    const n = toNumber(spread[2]);
    return { label: `${spread[1]} + ${spread[2].replace(".", ",")}%`, value: spread[1] === "IPCA" || spread[1] === "IGPM" ? (n ?? 0) / 100 : null };
  }
  const pre = t.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pre) {
    const n = toNumber(pre[1]);
    return { label: `${pre[1].replace(".", ",")}% a.a.`, value: n === null ? null : n / 100 };
  }
  return { label: null, value: null };
}

/**
 * Liquidez: usa a coluna do relatório quando existe; senão deduz pelo tipo do
 * ativo (ações, FIIs e ETFs D+2, tesouro D+1, saldo em conta e fundos RF Simples
 * no dia, títulos de crédito só no vencimento). Outros fundos e previdência ficam nulos.
 */
export function liquidityOf(
  raw: string | null,
  assetClass: AssetClass,
  texto: string,
  maturity: string | null,
): { liquidity: ParsedPosition["liquidity"]; liquidityDays: number | null } {
  const t = (raw ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  if (t) {
    const d = t.match(/D\s*\+\s*(\d+)/);
    if (d) {
      const n = Number(d[1]);
      return n === 0 ? { liquidity: "diaria", liquidityDays: 0 } : { liquidity: "dias", liquidityDays: n };
    }
    if (/DIARI|IMEDIAT|D0|NO DIA/.test(t)) return { liquidity: "diaria", liquidityDays: 0 };
    if (/VENCIMENTO|CARENCIA|NAO HA|SEM LIQUIDEZ/.test(t)) return { liquidity: "vencimento", liquidityDays: null };
    const dias = t.match(/(\d+)\s*DIAS?/);
    if (dias) return { liquidity: "dias", liquidityDays: Number(dias[1]) };
  }

  const n = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  if (assetClass === "ci" || /\bCASH\b/.test(n)) return { liquidity: "diaria", liquidityDays: 0 };
  if (assetClass === "rv" || assetClass === "int") {
    // prazo de resgate de fundo varia de fundo para fundo: sem a informação, fica em branco
    const fundo = /\bFUNDOS?\b(?! IMOBILIARIO)|PREVIDENCIA|\bFI[ACFMP]\b|DISNEY/.test(n);
    return fundo ? { liquidity: null, liquidityDays: null } : { liquidity: "dias", liquidityDays: 2 };
  }
  if (/LIQUIDEZ DIARIA|LIQ\.? DIARIA|\bLD\b|POUPANCA|CONTA REMUNERADA|\bRF SIMPLES\b|FUNDO 24 HORAS/.test(n)) {
    return { liquidity: "diaria", liquidityDays: 0 };
  }
  if (/TESOURO|\bLFT\b|\bNTN|\bLTN\b/.test(n)) return { liquidity: "dias", liquidityDays: 1 };
  if (/\b(CDB|LCI|LCA|LC|LF|CRI|CRA|CPR|DEBENTURE|DEB|COE|LIG|CCB)\b/.test(n) && maturity) {
    return { liquidity: "vencimento", liquidityDays: null };
  }
  return { liquidity: null, liquidityDays: null };
}

export async function parseDiversificacao(data: ArrayBuffer | Uint8Array): Promise<DiversificacaoResult> {
  const workbook = await loadWorkbook(data);
  const h = findHeader(workbook, DIVERSIFICACAO, [
    ["conta", "valor", "ativo"],
    ["conta", "valor", "produto"],
    ["cliente", "valor", "ativo"],
    ["cliente", "valor", "produto"],
  ]);
  if (!h) {
    throw new WorkbookFormatError(
      'Não reconheci o relatório "Diversificação": ele precisa ter as colunas "Cliente" (ou "Conta"), "Ativo" (ou "Produto") e "NET" (ou "Valor").',
    );
  }
  const { ws, headerRow, cols } = h;
  // "Cliente" costuma ser o número da conta; se também houver "Conta", ele é o nome.
  const codeCol = cols.conta ?? cols.cliente;
  const nameCol = cols.nome ?? (cols.conta ? cols.cliente : undefined);
  const result: DiversificacaoResult = { positions: [], warnings: [], asOf: null };
  const warn = (row: number | null, message: string) => result.warnings.push({ row, message });

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cell = (col: number | undefined) => (col ? plain(row.getCell(col).value) : null);
    const code = toCode(cell(codeCol));
    const texto = (col: number | undefined) => semInfo(cleanText(cell(col))) || null;
    const produto = texto(cols.produto);
    const sub = texto(cols.subProduto);
    const ativo = texto(cols.ativo) || sub || produto;
    const rawValor = cell(cols.valor);

    if (!code) {
      if (ativo && rawValor !== null && !/^total/i.test(ativo) && !/^total/i.test(cleanText(cell(codeCol)))) {
        warn(r, `Ativo "${ativo}" sem conta de cliente: linha ignorada.`);
      }
      continue;
    }
    if (!ativo) {
      warn(r, `Linha da conta ${code} sem nome de ativo: ignorada.`);
      continue;
    }
    const valor = toNumber(rawValor);
    if (valor === null) {
      warn(r, `Valor inválido para "${ativo}" (conta ${code}): linha ignorada.`);
      continue;
    }
    if (valor < 0) {
      warn(r, `Valor negativo para "${ativo}" (conta ${code}): linha ignorada.`);
      continue;
    }

    const ref = toIsoDate(cell(cols.data));
    if (ref && (!result.asOf || ref > result.asOf)) result.asOf = ref;
    // o HUB lista contas e posições zeradas: não são ativos do cliente
    if (valor === 0) continue;

    const assetClass = classify(produto, sub, ativo, texto(cols.fator));
    const maturity = toIsoDate(cell(cols.vencimento));
    const taxaTexto = cleanText(cell(cols.taxa)) || null;
    const rentRaw = cell(cols.rentabilidade);
    const rentabilidade = rentRaw === null || rentRaw === "" ? null : parsePercent(rentRaw);
    const taxa = rateFromText(taxaTexto ?? ativo);
    const descricao = [produto, sub, ativo].filter(Boolean).join(" ");
    const quantidade = toNumber(cell(cols.quantidade));

    result.positions.push({
      code,
      clientName: cleanText(cell(nameCol)) || null,
      assetClass,
      product: produto,
      subProduct: sub,
      name: ativo,
      issuer: texto(cols.emissor),
      maturity,
      quantity: quantidade,
      value: round2(valor),
      profitability: rentabilidade ?? taxa.value,
      rateLabel: taxaTexto ?? taxa.label,
      ...liquidityOf(cleanText(cell(cols.liquidez)) || null, assetClass, descricao, maturity),
    });
  }

  if (result.positions.length === 0) throw new WorkbookFormatError("Nenhum ativo encontrado no relatório Diversificação.");
  return result;
}

/** Distribuição por classe (frações) a partir dos ativos de um cliente. */
export function allocationFromPositions(list: { assetClass: AssetClass; value: number }[]) {
  const total = list.reduce((s, p) => s + p.value, 0);
  const soma = { rf: 0, rv: 0, ci: 0, int: 0 };
  for (const p of list) soma[p.assetClass] += p.value;
  if (total <= 0) return null;
  const f = (n: number) => Math.round((n / total) * 1e6) / 1e6;
  return { rf: f(soma.rf), rv: f(soma.rv), ci: f(soma.ci), intl: f(soma.int) };
}
