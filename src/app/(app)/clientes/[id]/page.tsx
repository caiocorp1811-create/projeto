import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { IconArrowLeft, IconPlus, IconScreen, IconWarning } from "@/components/icons";
import { AtivosTabela } from "@/components/portfolio/ativos-tabela";
import { DistribuicaoInterativa } from "@/components/portfolio/distribuicao-interativa";
import { PatrimonioCliente } from "@/components/portfolio/patrimonio-cliente";
import { TaskItem } from "@/components/tasks/task-item";
import ui from "@/components/ui/ui.module.css";
import { corAvatar } from "@/lib/avatar";
import { CLASSES } from "@/lib/classes";
import { getClientDetail } from "@/lib/data";
import { brl, brlSinal, data, iniciais, nomeProprio, pct, pctSinal } from "@/lib/format";
import { NOME_PERFIL, TOLERANCIA } from "@/lib/suitability";
import { ClientEdit } from "./client-edit";
import { ClienteTabs } from "./cliente-tabs";
import { ContextPanel } from "./context-panel";
import styles from "./cliente.module.css";

export async function generateMetadata({ params }: PageProps<"/clientes/[id]">): Promise<Metadata> {
  const c = await getClientDetail((await params).id);
  return { title: c ? nomeProprio(c.nome) : "Cliente" };
}

export default async function ClientePage({ params }: PageProps<"/clientes/[id]">) {
  const { id } = await params;
  const c = await getClientDetail(id);
  if (!c) notFound();

  const nome = nomeProprio(c.nome);
  const primeiroNome = nome.split(" ")[0];
  const situacao = c.saldo_desatualizado
    ? { texto: "Saldo desatualizado", classe: ui.chipTomato }
    : c.ativo
      ? { texto: "Ativo", classe: ui.chipPine }
      : { texto: "Zerado", classe: "" };
  const historico = c.historico;
  const abertas = c.tarefas.filter((t) => t.status === "open");
  const ad = c.aderencia;

  const geral = (
    <div className={styles.painel}>
      {c.saldo_desatualizado && c.data_saldo && (
        <p className={`${styles.aviso} rv`}>
          <IconWarning size={18} strokeWidth={2} />
          Este cliente não veio na última importação. O saldo mostrado é o de {data(c.data_saldo)}.
        </p>
      )}

      <div className={ui.row}>
        <section className={`${ui.card} ${styles.patrimonio} rv`} style={{ animationDelay: "340ms" }}>
          <PatrimonioCliente
            nome={nome}
            historico={historico}
            saldoAtual={c.saldo_atual}
            dataSaldo={c.data_saldo}
            variacao={c.variacao_saldo}
            variacaoPct={c.variacao_saldo_pct}
            saldoAnterior={c.saldo_anterior}
            dataAnterior={c.data_saldo_anterior}
            saldoDisponivel={c.saldo_disponivel}
            destaques={c.destaques}
            desatualizado={c.saldo_desatualizado}
          />
        </section>

        <section className={`${ui.card} ${styles.dist} rv`} style={{ animationDelay: "420ms" }}>
          <div className={ui.cardHead}>
            <h2 className={ui.cardTitle}>Como está distribuído</h2>
            {c.data_ativos && <span className={ui.muted}>ativos de {data(c.data_ativos)}</span>}
          </div>
          {c.distribuicao ? (
            <>
              <DistribuicaoInterativa dist={c.distribuicao} total={c.total_distribuido} ativos={c.ativos} />
              {c.ativos.some((a) => a.classe === "int") && (
                <p className={ui.muted}>Inclui a conta internacional, que o HUB não soma no Patrimônio XP.</p>
              )}
            </>
          ) : (
            <p className={ui.empty}>
              Sem diversificação informada.
              <span>Ela vem do relatório Diversificação, na importação.</span>
            </p>
          )}
        </section>
      </div>

      <div className={ui.row}>
        <section className={`${ui.card} ${styles.terco} rv`} style={{ animationDelay: "500ms" }}>
          <div className={ui.cardHead}>
            <h2 className={ui.cardTitle}>Aderência ao perfil</h2>
            {ad.perfil ? (
              <span className={`${ui.chip} ${ad.desenquadrado ? ui.chipTomato : ui.chipPine}`}>
                {ad.desenquadrado ? "Desenquadrado" : "Dentro do perfil"}
              </span>
            ) : (
              <span className={`${ui.chip} ${ui.chipButter}`}>Sem suitability</span>
            )}
          </div>
          {ad.perfil && ad.limites ? (
            <div className={styles.aderencia}>
              <p className={ui.muted}>
                Perfil <strong>{NOME_PERFIL[ad.perfil]}</strong>. Só avisamos quando uma classe passa do limite em mais de{" "}
                {pct(TOLERANCIA)} (faixa de tolerância).
              </p>
              {(["rv", "int"] as const).map((k) => {
                const classe = CLASSES.find((x) => x.key === k)!;
                const atual = c.distribuicao?.[k] ?? 0;
                const limite = ad.limites![k];
                const fora = ad.excessos.some((e) => e.classe === k);
                return (
                  <div key={k} className={styles.barraRisco}>
                    <span className={styles.barraRiscoTopo}>
                      <span>{classe.nome}</span>
                      <strong className={fora ? styles.neg : ""}>
                        {c.distribuicao ? pct(atual) : "—"} <span className={ui.muted}>/ limite {pct(limite)}</span>
                      </strong>
                    </span>
                    <span className={styles.trilhoRisco}>
                      <span className="grow" style={{ width: `${Math.min(atual, 1) * 100}%`, background: fora ? "var(--tomato)" : classe.cor }} />
                      <i style={{ left: `${limite * 100}%` }} title={`Limite ${pct(limite)}`} />
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={ui.empty}>
              {c.suitability ? `No HUB: ${c.suitability.toLowerCase()}.` : "Perfil de investidor não informado."}
              <span>
                {c.suitability
                  ? "Sem um perfil válido não dá para avaliar a aderência. Atualize o suitability do cliente na XP."
                  : "Ele vem do relatório Minha carteira; também dá para preencher em Editar."}
              </span>
            </p>
          )}
        </section>

        <section className={`${ui.card} ${styles.terco} rv`} style={{ animationDelay: "560ms" }}>
          <div className={ui.cardHead}>
            <h2 className={ui.cardTitle}>Tarefas</h2>
            <Link href={`/tarefas?cliente=${c.id}`} className={`${ui.inkBtn} press`} style={{ height: 40 }}>
              <IconPlus size={15} strokeWidth={2.2} /> Nova
            </Link>
          </div>
          {c.tarefas.length > 0 ? (
            <ul className={styles.lista}>
              {c.tarefas.map((t) => (
                <TaskItem key={t.id} tarefa={t} mostrarCliente={false} podeExcluir />
              ))}
            </ul>
          ) : (
            <p className={ui.empty}>
              Nenhuma tarefa para este cliente.
              <span>Crie uma para lembrar da próxima conversa.</span>
            </p>
          )}
        </section>
      </div>

      <section id="ativos" className={`${ui.card} rv`} style={{ animationDelay: "620ms" }}>
        <div className={ui.cardHead}>
          <h2 className={ui.cardTitle}>Ativos da carteira</h2>
          {c.data_ativos && <span className={ui.muted}>Diversificação de {data(c.data_ativos)}</span>}
        </div>
        <AtivosTabela ativos={c.ativos} />
      </section>
    </div>
  );

  const tabelaHistorico = (
    <div className={`${styles.tabelaBox} rv`}>
      {historico.length === 0 ? (
        <p className={ui.empty}>Nenhum fechamento para este cliente.</p>
      ) : (
        <table className={styles.tabela}>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Saldo</th>
              <th scope="col">Variação</th>
              <th scope="col">Variação %</th>
            </tr>
          </thead>
          <tbody>
            {[...historico].reverse().map((h) => (
              <tr key={h.data}>
                <td>{data(h.data)}</td>
                <td>
                  <strong>{brl(h.saldo)}</strong>
                </td>
                <td className={h.variacao_saldo === null ? "" : h.variacao_saldo >= 0 ? styles.pos : styles.neg}>
                  {h.variacao_saldo === null ? "—" : brlSinal(h.variacao_saldo)}
                </td>
                <td>
                  {h.variacao_saldo_pct === null ? (
                    "—"
                  ) : (
                    <span className={`${ui.chip} ${h.variacao_saldo_pct >= 0 ? ui.chipPine : ui.chipTomato}`}>
                      {pctSinal(h.variacao_saldo_pct)}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  const contexto = (
    <div className={styles.contextoGrid}>
      <section className={`${ui.card} ${styles.contextoLado} rv`}>
        <ContextPanel clienteId={c.id} notas={c.notas} />
        <h3 className={styles.subtitulo}>Tarefas vinculadas</h3>
        {abertas.length > 0 ? (
          <ul className={styles.lista}>
            {abertas.map((t) => (
              <TaskItem key={t.id} tarefa={t} mostrarCliente={false} />
            ))}
          </ul>
        ) : (
          <p className={ui.muted}>Nenhuma tarefa aberta.</p>
        )}
      </section>
      <section className={`${ui.card} ${styles.contextoChat} rv`} style={{ animationDelay: "80ms" }}>
        <div className={ui.cardHead}>
          <h2 className={`${ui.cardTitle} ${styles.tituloIa}`}>
            Assistente de Contexto <span>IA</span>
          </h2>
        </div>
        <AssistantChat
          clienteId={c.id}
          placeholder={`Pergunte sobre o contexto ou reuniões de ${primeiroNome}…`}
          sugestoes={[
            { rotulo: "Resumir histórico", pergunta: `Resuma os principais pontos das últimas reuniões com ${primeiroNome} e o que ficou pendente.` },
            { rotulo: "Listar pendências", pergunta: `Liste as pendências e próximos passos com ${primeiroNome}, com prazos quando houver.` },
            {
              rotulo: "Preparar pauta",
              pergunta: `Prepare uma pauta para a próxima reunião com ${primeiroNome}: carteira, aderência ao perfil, vencimentos, saldo parado e pendências.`,
            },
          ]}
          vazio={
            <>
              <strong>Pronto para a reunião com {primeiroNome}?</strong>
              <span>Eu uso os registros de contexto, as tarefas, a carteira e o perfil do cliente.</span>
            </>
          }
        />
      </section>
    </div>
  );

  return (
    <>
      <Link href="/clientes" className={`${styles.voltar} rv press`}>
        <IconArrowLeft size={16} strokeWidth={2} /> Clientes
      </Link>

      <div className={styles.cabecalho}>
        <div className={styles.identidade}>
          <span className={`${ui.avatar} ${styles.avatar}`} style={corAvatar(c.id)}>
            {iniciais(c.nome)}
          </span>
          <div className={styles.nomeBloco}>
            <div className={styles.nomeLinha}>
              <h1 className={styles.nome}>
                <span className="ln">
                  <span style={{ animationDelay: "60ms" }}>{nome}</span>
                </span>
              </h1>
              <span className={`${ui.chip} ${situacao.classe} rv`} style={{ animationDelay: "300ms" }}>
                {situacao.texto}
              </span>
            </div>
            <p className={`${ui.muted} rv`} style={{ fontSize: 15, animationDelay: "220ms" }}>
              Cód. {c.codigo}
              {c.perfil && ` · ${NOME_PERFIL[c.perfil]}`}
              {!c.perfil && c.suitability && ` · ${c.suitability}`}
              {c.data_abertura && ` · cliente desde ${data(c.data_abertura)}`}
            </p>
          </div>
        </div>
        <div className={`${styles.acoes} rv`} style={{ animationDelay: "260ms" }}>
          <ClientEdit cliente={{ id: c.id, nome: c.nome, codigo: c.codigo, suitability: c.suitability }} />
          <Link href={`/apresentacao/${c.id}`} className={`${ui.inkBtn} press`} style={{ height: 48, fontSize: 15 }}>
            <IconScreen size={17} strokeWidth={2} /> Modo apresentação
          </Link>
        </div>
      </div>

      <ClienteTabs paineis={{ geral, historico: tabelaHistorico, contexto }} />
    </>
  );
}
