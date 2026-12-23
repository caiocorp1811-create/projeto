import "server-only";
import { z } from "zod";
import { brl, data as fmtData, nomeProprio, pct } from "@/lib/format";
import { CLASSES } from "@/lib/classes";
import type { ClientDetailData } from "@/lib/data";
import type { PontoAtencao } from "@/lib/attention";
import { NOME_PERFIL } from "@/lib/suitability";

/** Modelo padrão; troque por GEMINI_MODEL se quiser outro. */
const MODEL = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

type GeminiResposta = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
};

export const assistantSchema = z.object({
  mensagens: z
    .array(
      z.object({
        papel: z.enum(["usuario", "assistente"]),
        texto: z.string().trim().min(1).max(8000),
      }),
    )
    .min(1)
    .max(40)
    .refine((m) => m[0].papel === "usuario" && m[m.length - 1].papel === "usuario", "A conversa deve começar e terminar com uma mensagem sua."),
  cliente_id: z.uuid().nullish(),
});

export type AssistantInput = z.infer<typeof assistantSchema>;

/** Erro com mensagem que pode ir para a tela (sem detalhes internos). */
export class AssistantError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const INSTRUCOES = `Você é o assistente do "Hub do Caio", a ferramenta de um assessor de investimentos da XP.
Seu papel é apoiar o assessor no atendimento aos clientes e na organização da rotina: resumir históricos e reuniões,
listar pendências, preparar pautas de reunião, priorizar o dia e apontar riscos na carteira.

Regras:
- Responda em português do Brasil, direto e em tópicos curtos. Nada de introdução longa.
- Use apenas os dados que estão em "Dados do sistema". Se faltar informação, diga o que falta; não invente números, datas ou fatos.
- A "variação de saldo" mistura aportes e resgates com rendimento: não a chame de rentabilidade.
- Você não substitui a análise do assessor: sugira pontos para ele avaliar, sem prometer retorno.
- Valores em reais no formato R$ 1.234,56 e datas no formato dd/mm/aaaa.
- Se a mensagem for só uma saudação ou não pedir nada, responda em uma frase e pergunte como ajudar. Não despeje o resumo.
- Quantidades: use os totais informados em "Dados do sistema"; não conte itens por conta própria.
- Nos desenquadramentos, o percentual é quanto o cliente TEM na classe, não quanto passou do limite.`;

function linhasCliente(c: ClientDetailData): string {
  const l: string[] = [];
  l.push(`Cliente: ${nomeProprio(c.nome)} (código ${c.codigo})`);
  l.push(
    `Perfil de investidor: ${c.perfil ? NOME_PERFIL[c.perfil] : c.suitability ? `${c.suitability} (não reconhecido)` : "não informado"}`,
  );
  if (c.aderencia.desenquadrado) {
    l.push(`Desenquadrado: ${c.aderencia.excessos.map((e) => `${e.nome} em ${pct(e.atual)} (limite ${pct(e.limite)})`).join("; ")}`);
  } else if (c.aderencia.perfil) {
    l.push("Carteira dentro do perfil de investidor.");
  }
  l.push(`Saldo atual: ${c.saldo_atual === null ? "sem saldo" : `${brl(c.saldo_atual)} em ${fmtData(c.data_saldo!)}`}`);
  if (c.saldo_disponivel !== null) l.push(`Saldo disponível em conta: ${brl(c.saldo_disponivel)}`);
  if (c.ultima_movimentacao) l.push(`Última movimentação: ${fmtData(c.ultima_movimentacao)}`);
  if (c.saldo_desatualizado) l.push("Atenção: o cliente não veio na última importação (saldo desatualizado).");
  if (c.historico.length > 0) {
    l.push("Histórico de saldos:");
    for (const h of c.historico.slice(-24)) l.push(`- ${fmtData(h.data)}: ${brl(h.saldo)}`);
  }
  if (c.distribuicao) {
    l.push(`Distribuição: ${CLASSES.map((k) => `${k.nome} ${pct(c.distribuicao![k.key])}`).join(", ")}`);
  }
  if (c.ativos.length > 0) {
    l.push(`Ativos (${c.data_ativos ? fmtData(c.data_ativos) : ""}):`);
    for (const a of c.ativos.slice(0, 150)) {
      const extras = [
        a.taxa ?? (a.rentabilidade !== null ? pct(a.rentabilidade, 1) : null),
        a.vencimento ? `vence ${fmtData(a.vencimento)}` : null,
        a.liquidez === "diaria" ? "liquidez diária" : a.liquidez === "dias" ? `D+${a.liquidez_dias}` : a.liquidez === "vencimento" ? "liquidez no vencimento" : null,
      ].filter(Boolean);
      l.push(`- ${a.nome} [${CLASSES.find((k) => k.key === a.classe)?.nome}]: ${brl(a.valor)}${extras.length ? ` (${extras.join(", ")})` : ""}`);
    }
  }
  if (c.notas.length > 0) {
    l.push("Histórico e contexto (reuniões e anotações, mais recentes primeiro):");
    for (const n of c.notas.slice(0, 50)) l.push(`- ${fmtData(n.data)}${n.titulo ? ` · ${n.titulo}` : ""}: ${n.texto}`);
  }
  if (c.tarefas.length > 0) {
    l.push("Tarefas:");
    for (const t of c.tarefas.slice(0, 50)) {
      l.push(`- [${t.status === "done" ? "concluída" : t.atrasada ? "ATRASADA" : "aberta"}] ${t.titulo}${t.data_limite ? ` (até ${fmtData(t.data_limite)})` : ""}`);
    }
  }
  return l.join("\n");
}

type VisaoGeral = {
  hoje: string;
  patrimonio: number;
  dataReferencia: string | null;
  ativos: number;
  total: number;
  pontos: PontoAtencao[];
  tarefas: { titulo: string; data_limite: string | null; atrasada: boolean; status: string; cliente_nome: string | null }[];
  maiores: { nome: string; saldo_atual: number | null }[];
};

function linhasGerais(v: VisaoGeral): string {
  const l: string[] = [];
  l.push(`Hoje: ${fmtData(v.hoje)}`);
  l.push(`Patrimônio total da carteira: ${brl(v.patrimonio)}${v.dataReferencia ? ` em ${fmtData(v.dataReferencia)}` : ""}`);
  l.push(`Clientes ativos: ${v.ativos} de ${v.total}`);
  if (v.pontos.length) {
    const total = (tipo: PontoAtencao["tipo"]) => v.pontos.filter((p) => p.tipo === tipo).length;
    l.push(
      `Totais: ${total("tarefa")} tarefas atrasadas, ${total("desenquadrado")} clientes desenquadrados, ${total("vencimento")} vencimentos próximos, ${total("liquidez")} saldos parados, ${total("desatualizado")} desatualizados, ${total("followup")} sem revisão recente.`,
    );
    l.push("Pontos de atenção:");
    for (const p of v.pontos.slice(0, 60)) l.push(`- [${p.selo}${p.urgente ? ", urgente" : ""}] ${p.titulo}: ${p.detalhe}`);
  }
  const abertas = v.tarefas.filter((t) => t.status === "open");
  if (abertas.length) {
    l.push("Tarefas abertas:");
    for (const t of abertas.slice(0, 60)) {
      l.push(`- ${t.titulo}${t.cliente_nome ? ` (${nomeProprio(t.cliente_nome)})` : ""}${t.data_limite ? ` até ${fmtData(t.data_limite)}` : " sem prazo"}${t.atrasada ? " ATRASADA" : ""}`);
    }
  }
  if (v.maiores.length) {
    l.push("Maiores carteiras:");
    for (const c of v.maiores.slice(0, 10)) l.push(`- ${nomeProprio(c.nome)}: ${c.saldo_atual === null ? "—" : brl(c.saldo_atual)}`);
  }
  return l.join("\n");
}

export function contextoCliente(c: ClientDetailData) {
  return linhasCliente(c);
}

export function contextoGeral(v: VisaoGeral) {
  return linhasGerais(v);
}

/** Chama o Gemini com a conversa e os dados do sistema. Devolve o texto da resposta. */
export async function perguntar(mensagens: AssistantInput["mensagens"], contexto: string): Promise<string> {
  const chave = process.env.GEMINI_API_KEY;
  if (!chave) {
    throw new AssistantError(503, "O assistente de IA não está configurado: defina GEMINI_API_KEY no servidor.");
  }

  let resp: Response;
  try {
    resp = await fetch(`${ENDPOINT}/${encodeURIComponent(MODEL)}:generateContent`, {
      method: "POST",
      // a chave vai no cabeçalho, nunca na URL (URLs aparecem em logs)
      headers: { "content-type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${INSTRUCOES}\n\nDados do sistema:\n${contexto}` }] },
        contents: mensagens.map((m) => ({ role: m.papel === "usuario" ? "user" : "model", parts: [{ text: m.texto }] })),
        // pensamento baixo: aqui a resposta rápida vale mais que o raciocínio longo
        generationConfig: { maxOutputTokens: 8192, temperature: 0.4, thinkingConfig: { thinkingLevel: "low" } },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new AssistantError(502, "Não foi possível falar com o serviço de IA agora.");
  }

  const corpo = (await resp.json().catch(() => ({}))) as GeminiResposta;
  if (!resp.ok) {
    console.error("Erro da API de IA:", resp.status, corpo.error?.message);
    if (resp.status === 400 && /api key/i.test(corpo.error?.message ?? "")) {
      throw new AssistantError(503, "A chave da API de IA é inválida. Confira GEMINI_API_KEY.");
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new AssistantError(503, "A chave da API de IA foi recusada. Confira GEMINI_API_KEY.");
    }
    if (resp.status === 429) {
      throw new AssistantError(429, "Muitas perguntas seguidas. Espere alguns segundos e tente de novo.");
    }
    throw new AssistantError(502, "O serviço de IA respondeu com erro. Tente de novo em instantes.");
  }

  if (corpo.promptFeedback?.blockReason) {
    return "Não consigo ajudar com esse pedido. Tente reformular a pergunta.";
  }
  const texto = (corpo.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  return texto || "Não consegui gerar uma resposta. Tente de novo.";
}
