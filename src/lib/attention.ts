/**
 * Pontos de atenção da visão geral. Funções puras: recebem os dados já
 * carregados e devolvem a lista ordenada (mais urgentes primeiro).
 */
import { brl, brlCompacto, diaMes, nomeProprio, pct } from "@/lib/format";
import type { ClientData } from "@/lib/metrics";
import { clientSummary } from "@/lib/metrics";

/** Ativos que vencem em até X dias entram na lista. */
export const VENCIMENTO_DIAS = 30;
/** Vencimento em até X dias conta como urgente. */
export const VENCIMENTO_URGENTE_DIAS = 7;
/** Saldo disponível parado a partir deste valor vira ponto de atenção. */
export const LIQUIDEZ_MINIMA = 10_000;
/** Sem registro de contexto/reunião há mais de X dias: follow-up. */
export const FOLLOWUP_DIAS = 45;

export type TipoAtencao = "tarefa" | "desatualizado" | "desenquadrado" | "vencimento" | "liquidez" | "followup";

export type PontoAtencao = {
  id: string;
  tipo: TipoAtencao;
  urgente: boolean;
  cliente_id: string | null;
  cliente_nome: string | null;
  titulo: string;
  detalhe: string;
  selo: string;
  href: string;
};

type TarefaAtrasada = {
  id: string;
  titulo: string;
  data_limite: string | null;
  atrasada: boolean;
  status: string;
  cliente_id: string | null;
  cliente_nome: string | null;
};

const ORDEM: TipoAtencao[] = ["tarefa", "desenquadrado", "vencimento", "liquidez", "desatualizado", "followup"];

export function diasEntre(de: string, ate: string) {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
}

export function attentionPoints(input: {
  clients: ClientData[];
  tarefas: TarefaAtrasada[];
  /** Data (AAAA-MM-DD) do registro de contexto mais recente de cada cliente. */
  ultimoContexto: Map<string, string>;
  hoje: string;
}): PontoAtencao[] {
  const { clients, tarefas, ultimoContexto, hoje } = input;
  const refDate = clients.reduce<string | null>((m, c) => {
    const d = c.snapshots.at(-1)?.asOf ?? null;
    return d && (!m || d > m) ? d : m;
  }, null);
  const pontos: PontoAtencao[] = [];

  for (const t of tarefas) {
    if (t.status !== "open" || !t.atrasada || !t.data_limite) continue;
    pontos.push({
      id: `t-${t.id}`,
      tipo: "tarefa",
      urgente: true,
      cliente_id: t.cliente_id,
      cliente_nome: t.cliente_nome,
      titulo: t.cliente_nome ? nomeProprio(t.cliente_nome) : "Tarefa geral",
      detalhe: `${t.titulo} · venceu em ${diaMes(t.data_limite)}`,
      selo: "Atrasada",
      href: t.cliente_id ? `/clientes/${t.cliente_id}` : "/tarefas",
    });
  }

  for (const c of clients) {
    const s = clientSummary(c, refDate);
    const nome = nomeProprio(c.name);
    const href = `/clientes/${c.id}`;
    const base = { cliente_id: c.id, cliente_nome: c.name, titulo: nome, href };

    if (s.saldo_desatualizado) {
      pontos.push({
        ...base,
        id: `d-${c.id}`,
        tipo: "desatualizado",
        urgente: false,
        detalhe: `Fora da última importação · último saldo em ${s.data_saldo ? diaMes(s.data_saldo) : "—"}`,
        selo: "Desatualizado",
      });
      // sem saldo atual, os outros avisos do cliente não fazem sentido
      continue;
    }
    if (!s.ativo) continue;

    if (s.aderencia.desenquadrado) {
      const e = s.aderencia.excessos[0];
      pontos.push({
        ...base,
        id: `s-${c.id}`,
        tipo: "desenquadrado",
        urgente: true,
        detalhe: `${e.nome} em ${pct(e.atual)} (limite do perfil: ${pct(e.limite)})`,
        selo: "Desenquadrado",
      });
    }

    for (const p of c.positions ?? []) {
      if (!p.maturity || p.maturity < hoje) continue;
      const dias = diasEntre(hoje, p.maturity);
      if (dias > VENCIMENTO_DIAS) continue;
      pontos.push({
        ...base,
        id: `v-${p.id}`,
        tipo: "vencimento",
        urgente: dias <= VENCIMENTO_URGENTE_DIAS,
        detalhe: `${p.name} vence ${dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`} (${brlCompacto(p.value)})`,
        selo: "Vencimento",
      });
    }

    if (s.saldo_disponivel !== null && s.saldo_disponivel >= LIQUIDEZ_MINIMA) {
      const parado = s.ultima_movimentacao ? diasEntre(s.ultima_movimentacao.slice(0, 10), hoje) : null;
      pontos.push({
        ...base,
        id: `l-${c.id}`,
        tipo: "liquidez",
        urgente: false,
        detalhe: `Saldo parado: ${brl(s.saldo_disponivel)}${parado !== null && parado > 0 ? ` há ${parado} ${parado === 1 ? "dia" : "dias"}` : ""}`,
        selo: "Liquidez",
      });
    }

    const ultimo = ultimoContexto.get(c.id);
    if (ultimo) {
      const dias = diasEntre(ultimo, hoje);
      if (dias > FOLLOWUP_DIAS) {
        pontos.push({
          ...base,
          id: `f-${c.id}`,
          tipo: "followup",
          urgente: false,
          detalhe: `${dias} dias sem revisão de carteira`,
          selo: "Follow-up",
        });
      }
    }
  }

  return pontos.sort(
    (a, b) => Number(b.urgente) - Number(a.urgente) || ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo),
  );
}
