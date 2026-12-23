import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowUpRight, IconX } from "@/components/icons";
import { DistribuicaoInterativa } from "@/components/portfolio/distribuicao-interativa";
import { PatrimonioCliente } from "@/components/portfolio/patrimonio-cliente";
import { CountUp } from "@/components/ui/count-up";
import { getPresentation } from "@/lib/data";
import { brl, brlSinal, data, nomeProprio, pctSinal } from "@/lib/format";
import styles from "./apresentacao.module.css";

export const metadata: Metadata = { title: "Apresentação" };

/**
 * Modo apresentação: tela limpa para mostrar ao cliente. Usa só o
 * presentationView (sem notas, tarefas ou código interno).
 */
export default async function ApresentacaoPage({ params }: PageProps<"/apresentacao/[id]">) {
  const { id } = await params;
  const p = await getPresentation(id);
  if (!p) notFound();

  const nome = nomeProprio(p.nome);
  const primeiroNome = nome.split(" ")[0];
  const historico = p.historico;
  const recentes = historico.slice(-5);
  const dist = p.distribuicao;
  const anterior = historico.length > 1 ? historico[historico.length - 2] : null;


  return (
    <div className={styles.page}>
      <div className={styles.wrap}>
        <header className={`${styles.topo} rv`}>
          <span className={styles.brand}>
            <span className={styles.logo}>H</span>
            hub do caio
          </span>
          <Link href={`/clientes/${p.id}`} className={`${styles.sair} press`}>
            <IconX size={15} strokeWidth={2.2} /> Sair da apresentação
          </Link>
        </header>

        <section className={styles.hero}>
          <h1 className={styles.titulo}>
            <span className="ln">
              <span className={styles.ola} style={{ animationDelay: "100ms" }}>
                Olá, {primeiroNome}.
              </span>
            </span>
            <span className="ln">
              <span style={{ animationDelay: "200ms" }}>Seu patrimônio,</span>
            </span>
            <span className="ln">
              <span style={{ animationDelay: "300ms" }}>mês a mês.</span>
            </span>
          </h1>
          <div className={`${styles.cartaoValor} lift rv`} style={{ animationDelay: "420ms" }}>
            <span className={styles.cartaoTopo}>
              <span>{p.data_saldo ? `Patrimônio em ${data(p.data_saldo)}` : "Patrimônio"}</span>
              <span className={styles.pontoButter} />
            </span>
            <span className={styles.valor}>
              {p.saldo_atual === null ? "—" : <CountUp value={p.saldo_atual} format="brl" delay={450} duration={1500} />}
            </span>
            {p.variacao_saldo !== null && (
              <span className={styles.variacao}>
                <span className={styles.variacaoChip} data-neg={p.variacao_saldo < 0 || undefined}>
                  <IconArrowUpRight size={14} strokeWidth={2.2} />
                  {brlSinal(p.variacao_saldo)}
                  {p.variacao_saldo_pct !== null && ` (${pctSinal(p.variacao_saldo_pct)})`}
                </span>
                {historico.length > 1 && <span>desde {data(historico[historico.length - 2].data)}</span>}
              </span>
            )}
          </div>
        </section>

        <div className={styles.linha}>
          <section className={`${styles.card} ${styles.grafico} rv`} style={{ animationDelay: "520ms" }}>
            <PatrimonioCliente
              nome={nome}
              historico={historico.map((h) => ({ data: h.data, saldo: h.saldo }))}
              saldoAtual={p.saldo_atual}
              dataSaldo={p.data_saldo}
              variacao={p.variacao_saldo}
              variacaoPct={p.variacao_saldo_pct}
              saldoAnterior={p.saldo_anterior}
              dataAnterior={anterior?.data ?? null}
              saldoDisponivel={p.saldo_disponivel}
              destaques={p.destaques}
              altura={280}
            />
          </section>

          <section className={`${styles.card} ${styles.dist} rv`} style={{ animationDelay: "600ms" }}>
            <div>
              <h2>Como está distribuído</h2>
              {p.data_ativos && <p className={styles.sub}>Posição de {data(p.data_ativos)}. {p.ativos.some((a) => a.classe === "int") && "Inclui a conta internacional. "}Toque numa classe para ver os ativos.</p>}
            </div>
            {dist ? (
              <DistribuicaoInterativa dist={dist} total={p.total_distribuido} ativos={p.ativos} maxItens={4} />
            ) : (
              <p className={styles.sub}>A distribuição por classe ainda não foi informada.</p>
            )}
          </section>
        </div>

        {recentes.length > 0 && (
          <section className={styles.fechamentos}>
            <h2 className="rv" style={{ animationDelay: "680ms" }}>
              Últimos fechamentos
            </h2>
            <div className={styles.tiles}>
              {recentes.map((h, i) => {
                const ultimo = i === recentes.length - 1;
                return (
                  <div
                    key={h.data}
                    className={`${styles.tile} lift rv`}
                    data-ultimo={ultimo || undefined}
                    style={{ animationDelay: `${760 + i * 70}ms` }}
                  >
                    <span className={styles.tileData}>{data(h.data)}</span>
                    <span className={styles.tileValor}>{brl(h.saldo)}</span>
                    <span className={styles.tileChip} data-neg={(h.variacao_saldo ?? 0) < 0 || undefined}>
                      {h.variacao_saldo === null
                        ? "Primeiro registro"
                        : `${brlSinal(h.variacao_saldo)}${h.variacao_saldo_pct !== null ? ` (${pctSinal(h.variacao_saldo_pct)})` : ""}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <p className={`${styles.nota} rv`} style={{ animationDelay: "900ms" }}>
          A variação mostra a diferença de saldo entre fechamentos e inclui aportes e resgates. Ela não representa a
          rentabilidade dos investimentos.
        </p>
      </div>
    </div>
  );
}
