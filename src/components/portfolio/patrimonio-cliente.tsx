"use client";

import { useState } from "react";
import { IconArrowDown, IconArrowUp } from "@/components/icons";
import ui from "@/components/ui/ui.module.css";
import { brl, brlCompacto, brlSinal, data as fmtData, pctSinal } from "@/lib/format";
import { PeriodoChart } from "./periodo-chart";
import styles from "./portfolio.module.css";

type Destaque = { nome: string; rentabilidade: number | null } | null;

export type PatrimonioClienteProps = {
  nome: string;
  historico: { data: string; saldo: number }[];
  saldoAtual: number | null;
  dataSaldo: string | null;
  variacao: number | null;
  variacaoPct: number | null;
  saldoAnterior: number | null;
  dataAnterior: string | null;
  saldoDisponivel: number | null;
  destaques: { maior: Destaque; menor: Destaque } | null;
  desatualizado?: boolean;
  /** Na apresentação o gráfico é maior. */
  altura?: number;
};

/** Patrimônio do cliente com duas visões: evolução (gráfico) e posição atual (saldos e destaques). */
export function PatrimonioCliente(p: PatrimonioClienteProps) {
  const [visao, setVisao] = useState<"evolucao" | "posicao">("evolucao");
  const primeiro = p.historico[0];
  const temVariacao = p.variacao !== null && !p.desatualizado;

  return (
    <>
      <div className={ui.cardHead}>
        <div className={styles.tituloBloco}>
          <h2 className={ui.cardTitle}>{visao === "evolucao" ? "Evolução do patrimônio" : "Posição atual"}</h2>
          {visao === "evolucao" && primeiro && p.saldoAtual !== null && p.dataSaldo && (
            <span className={ui.muted}>
              De {brl(primeiro.saldo)} em {fmtData(primeiro.data)} para {brl(p.saldoAtual)} em {fmtData(p.dataSaldo)}
            </span>
          )}
        </div>
        <div role="tablist" aria-label="Visão do patrimônio" className={ui.segmented}>
          <button type="button" role="tab" aria-selected={visao === "evolucao"} onClick={() => setVisao("evolucao")}>
            Evolução
          </button>
          <button type="button" role="tab" aria-selected={visao === "posicao"} onClick={() => setVisao("posicao")}>
            Posição atual
          </button>
        </div>
      </div>

      {visao === "evolucao" ? (
        <PeriodoChart
          altura={p.altura}
          pontos={p.historico.map((h) => ({ data: h.data, valor: h.saldo }))}
          descricao={`Saldo de ${p.nome} por importação${p.saldoAtual !== null ? `; último: ${brlCompacto(p.saldoAtual)}` : ""}.`}
          rotulo="saldo"
        />
      ) : (
        <div className={styles.posicao}>
          <div className={`${styles.saldoCarteira} lift rv`}>
            <span className={styles.saldoValor}>
              <span>Saldo da carteira</span>
              <strong>{p.saldoAtual === null ? "—" : brl(p.saldoAtual)}</strong>
              <span className={ui.muted}>{p.dataSaldo ? `em ${fmtData(p.dataSaldo)}` : "sem saldo informado"}</span>
            </span>
            <span className={styles.saldoVariacao} data-neg={(p.variacao ?? 0) < 0 || undefined}>
              {temVariacao ? (
                <>
                  <strong>{p.variacaoPct !== null ? `${pctSinal(p.variacaoPct)} no período` : "Variação"}</strong>
                  <span>({brlSinal(p.variacao!)})</span>
                  {p.dataAnterior && <small>desde {fmtData(p.dataAnterior)}</small>}
                </>
              ) : (
                <small>{p.desatualizado ? "Fora da última importação" : "Primeira importação"}</small>
              )}
            </span>
          </div>

          <div className={`${styles.linhaSaldo} rv`} style={{ animationDelay: "60ms" }}>
            <span>Saldo disponível</span>
            <strong>{p.saldoDisponivel === null ? "—" : brl(p.saldoDisponivel)}</strong>
          </div>

          <div className={`${styles.destaques} rv`} style={{ animationDelay: "120ms" }}>
            <h3>Destaques de rentabilidade</h3>
            {p.destaques ? (
              <div className={styles.destaquesGrade}>
                <div>
                  <span className={ui.muted}>Maior rentabilidade</span>
                  <span className={styles.destaqueLinha}>
                    <IconArrowUp size={20} className={styles.pos} />
                    <strong>{p.destaques.maior?.nome}</strong>
                    <span className={styles.pos}>{pctSinal(p.destaques.maior?.rentabilidade ?? 0)}</span>
                  </span>
                </div>
                {p.destaques.menor && (
                  <div>
                    <span className={ui.muted}>Menor rentabilidade</span>
                    <span className={styles.destaqueLinha}>
                      <IconArrowDown size={20} className={p.destaques.menor.rentabilidade! < 0 ? styles.neg : styles.pos} />
                      <strong>{p.destaques.menor.nome}</strong>
                      <span className={p.destaques.menor.rentabilidade! < 0 ? styles.neg : styles.pos}>
                        {pctSinal(p.destaques.menor.rentabilidade ?? 0)}
                      </span>
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className={ui.muted}>O relatório de diversificação não trouxe rentabilidade ou taxa dos ativos.</p>
            )}
          </div>

          {p.saldoAnterior !== null && p.dataAnterior && (
            <p className={ui.muted}>
              Saldo anterior: {brl(p.saldoAnterior)} em {fmtData(p.dataAnterior)}. A variação inclui aportes e resgates; não é
              rentabilidade.
            </p>
          )}
        </div>
      )}
    </>
  );
}
