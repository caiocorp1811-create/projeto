import { desc } from "drizzle-orm";
import { getDb, tables } from "@/db";
import { HttpError, protectedRoute } from "@/lib/api/route";
import { applyHubImport } from "@/lib/import/apply-hub-import";
import { applyImport, fileHash } from "@/lib/import/apply-import";
import { parseCarteira, parseDiversificacao } from "@/lib/import/parse-hub";
import { parseWorkbook } from "@/lib/import/parse-workbook";
import { todayInSaoPaulo } from "@/lib/tasks";

const MAX_BYTES = 5 * 1024 * 1024;

async function readXlsx(form: FormData, field: string, rotulo: string) {
  const file = form.get(field);
  if (!(file instanceof File)) throw new HttpError(400, `Envie o relatório ${rotulo} (campo \`${field}\`).`);
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    throw new HttpError(400, `${rotulo}: envie uma planilha no formato .xlsx.`);
  }
  if (file.size === 0 || file.size > MAX_BYTES) throw new HttpError(400, `${rotulo}: arquivo vazio ou maior que 5 MB.`);
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/**
 * Importação. Dois formatos:
 * - HUB XP: campos `carteira` (Minha carteira) e `diversificacao` (Diversificação),
 *   os dois obrigatórios, e `data` opcional (AAAA-MM-DD; padrão: hoje).
 * - Planilha consolidada antiga: campo `arquivo` (colunas de saldo por data).
 */
export const POST = protectedRoute(async (req) => {
  const form = await req.formData().catch(() => {
    throw new HttpError(400, "Envie os arquivos como multipart/form-data.");
  });

  if (form.has("carteira") || form.has("diversificacao")) {
    const carteira = await readXlsx(form, "carteira", '"Minha carteira"');
    const diversificacao = await readXlsx(form, "diversificacao", '"Diversificação"');
    const rawData = form.get("data");
    const asOf = typeof rawData === "string" && rawData ? rawData : todayInSaoPaulo();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(Date.parse(`${asOf}T00:00:00Z`))) {
      throw new HttpError(400, "Data da posição inválida (use AAAA-MM-DD).");
    }
    if (asOf > todayInSaoPaulo()) throw new HttpError(400, "A data da posição não pode estar no futuro.");

    const [parsedCarteira, parsedDiv] = await Promise.all([
      parseCarteira(carteira.bytes),
      parseDiversificacao(diversificacao.bytes),
    ]);
    const summary = await applyHubImport(getDb(), parsedCarteira, parsedDiv, {
      asOf,
      files: [carteira.name, diversificacao.name],
      hash: `${fileHash(carteira.bytes)}:${fileHash(diversificacao.bytes)}:${asOf}`,
    });
    return Response.json(summary, { status: 201 });
  }

  const file = await readXlsx(form, "arquivo", "da planilha");
  const parsed = await parseWorkbook(file.bytes);
  const summary = await applyImport(getDb(), parsed, { name: file.name, hash: fileHash(file.bytes) });
  return Response.json(summary, { status: 201 });
});

/** Histórico dos últimos uploads. */
export const GET = protectedRoute(async () => {
  const rows = await getDb()
    .select()
    .from(tables.imports)
    .orderBy(desc(tables.imports.createdAt))
    .limit(50);
  return Response.json({
    importacoes: rows.map((r) => ({
      id: r.id,
      arquivo: r.filename,
      tipo: r.kind,
      enviado_em: r.createdAt.toISOString(),
      resumo: r.summary,
    })),
  });
});
