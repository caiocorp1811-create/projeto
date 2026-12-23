import ExcelJS from "exceljs";
import JSZip from "jszip";

/** Erro que invalida o arquivo inteiro (layout fora do esperado). */
export class WorkbookFormatError extends Error {}

/** "Código" -> "CODIGO", "INT." -> "INT", "Data/hr da últ. mov." -> "DATAHRDAULTMOV". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Resolve fórmulas, rich text e erros do Excel para um valor simples. */
export function plain(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined || value instanceof Date) {
    return value ?? null;
  }
  if (typeof value === "object") {
    if ("error" in value) return null;
    if ("result" in value) return plain(value.result as ExcelJS.CellValue);
    if ("richText" in value) return value.richText.map((t) => t.text).join("");
    if ("text" in value) return String(value.text);
    return null;
  }
  return value;
}

export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const cleaned = value.replace(/[R$\s%]/g, "").replace(/^\((.*)\)$/, "-$1");
    if (cleaned === "" || cleaned === "-") return null;
    // pt-BR: "1.234,56" -> 1234.56
    const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Date do Excel, "dd/mm/aaaa" ou "aaaa-mm-dd" -> "aaaa-mm-dd". */
export function toIsoDate(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    const br = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (br) {
      const ano = br[3].length === 2 ? `20${br[3]}` : br[3];
      const iso = `${ano}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
      return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
    }
    const iso = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  return null;
}

/** Date do Excel, "dd/mm/aaaa hh:mm" ou "dd/mm/aaaa 18h48" (HUB) -> ISO com horário (fuso de São Paulo para texto). */
export function toTimestamp(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === "string") {
    const m = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2})[:h](\d{2})(?::(\d{2}))?)?/i);
    if (m) {
      const [, d, mes, a, h = "00", mi = "00", s = "00"] = m;
      const iso = `${a}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}T${h.padStart(2, "0")}:${mi}:${s}-03:00`;
      const t = new Date(iso);
      return Number.isNaN(t.getTime()) ? null : t.toISOString();
    }
  }
  return null;
}

export function toCode(value: unknown): string | null {
  if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) {
    const n = Number(value.trim());
    return n > 0 ? String(n) : null;
  }
  const n = toNumber(value);
  if (n === null || !Number.isInteger(n) || n <= 0) return null;
  return String(n);
}

export function cleanText(value: unknown): string {
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

const PREFIXO = /xmlns:([\w.-]+)="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/;

/**
 * O HUB XP gera o XML com prefixo (<x:workbook>, <x:row>...), que é válido mas
 * o exceljs não entende. Tira o prefixo e descarta os metadados do documento
 * (docProps), que também quebram a leitura e não são usados.
 */
async function simplificarXml(data: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(data);
  for (const nome of Object.keys(zip.files)) {
    if (nome.startsWith("docProps/")) {
      zip.remove(nome);
      continue;
    }
    if (!/^xl\/.*\.xml$/.test(nome)) continue;
    const xml = await zip.file(nome)!.async("string");
    const prefixo = xml.match(PREFIXO)?.[1];
    if (!prefixo) continue;
    const p = prefixo.replace(/[.]/g, "\\.");
    zip.file(nome, xml.replace(new RegExp(`(</?)${p}:`, "g"), "$1").replace(`xmlns:${prefixo}=`, "xmlns="));
  }
  return zip.generateAsync({ type: "uint8array" });
}

export async function loadWorkbook(data: ArrayBuffer | Uint8Array): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load((await simplificarXml(data)) as unknown as ExcelJS.Buffer);
  } catch {
    throw new WorkbookFormatError("O arquivo não é um .xlsx válido.");
  }
  return workbook;
}

/** Colunas procuradas por nome: a primeira coluna cujo cabeçalho bate com algum sinônimo. */
export type ColumnSpec = Record<string, { sinonimos: string[]; prefixos?: string[] }>;

export type HeaderMatch<K extends string> = {
  ws: ExcelJS.Worksheet;
  headerRow: number;
  cols: Partial<Record<K, number>>;
};

/**
 * Procura, em todas as abas e nas primeiras 20 linhas, a linha de cabeçalho
 * que tem todas as colunas obrigatórias. Os relatórios do HUB costumam ter
 * linhas de título antes do cabeçalho.
 */
export function findHeader<K extends string>(
  workbook: ExcelJS.Workbook,
  spec: Record<K, { sinonimos: string[]; prefixos?: string[] }>,
  obrigatorias: NoInfer<K>[][],
): HeaderMatch<K> | null {
  for (const ws of workbook.worksheets) {
    for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
      const cols: Partial<Record<K, number>> = {};
      ws.getRow(r).eachCell((cell, col) => {
        const v = plain(cell.value);
        if (typeof v !== "string") return;
        const key = normalize(v);
        if (!key) return;
        for (const campo of Object.keys(spec) as K[]) {
          if (cols[campo]) continue;
          const { sinonimos, prefixos = [] } = spec[campo];
          if (sinonimos.includes(key) || prefixos.some((p) => key.startsWith(p))) {
            cols[campo] = col;
            break;
          }
        }
      });
      // basta um dos grupos de obrigatórias estar completo
      if (obrigatorias.some((grupo) => grupo.every((c) => cols[c]))) return { ws, headerRow: r, cols };
    }
  }
  return null;
}
