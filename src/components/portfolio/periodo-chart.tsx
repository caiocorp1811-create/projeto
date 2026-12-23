"use client";

import { useMemo, useState } from "react";
import { EvolutionChart } from "@/components/ui/evolution-chart";
import ui from "@/components/ui/ui.module.css";
import { brlSinal, data as fmtData, pctSinal } from "@/lib/format";
import { crescimento, crescimentoAnterior, filtrar, intervalo, mesAMes, PERIODOS, type PeriodoId, type Ponto } from "@/lib/periodo";
import styles from "./portfolio.module.css";

/**
 * Gráfico de evolução com filtro de período (3M, 6M, 12M, no ano, tudo ou
 * datas escolhidas), visão mês a mês e comparação com o período anterior.
 */
export function PeriodoChart({
  pontos,
  descricao,
  altura = 220,
  referencia,
  rotulo = "patrimônio",
}: {
  pontos: Ponto[];
  descricao: string;
  altura?: number;
  referencia?: number;
  rotulo?: string;
}) {
  const [periodo, setPeriodo] = useState<PeriodoId>("tudo");
  const [custom, setCustom] = useState<{ de?: string; ate?: string }>({});
  const [mensal, setMensal] = useState(false);

  const { visiveis, atual, anterior } = useMemo(() => {
    const base = mensal ? mesAMes(pontos) : pontos;
    const iv = intervalo(periodo, base, custom);
    if (!iv) return { visiveis: [], atual: null, anterior: null };
    const v = filtrar(base, iv.de, iv.ate);
    return {
      visiveis: v,
      atual: crescimento(v),
      anterior: periodo === "tudo" ? null : crescimentoAnterior(base, iv.de, iv.ate),
    };
  }, [pontos, periodo, custom, mensal]);

  const primeira = pontos[0]?.data;
  const ultima = pontos.at(-1)?.data;

  return (
    <div className={styles.periodo}>
      <div className={styles.periodoBarra}>
        <div role="group" aria-label="Período do gráfico" className={styles.chips}>
          {PERIODOS.map((p) => (
            <button key={p.id} type="button" className="press" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>
              {p.rotulo}
            </button>
          ))}
        </div>
        <label className={styles.mensal}>
          <input type="checkbox" checked={mensal} onChange={(e) => setMensal(e.target.checked)} />
          Mês a mês
        </label>
      </div>

      {periodo === "custom" && (
        <div className={styles.datas}>
          <label>
            <span className={ui.muted}>De</span>
            <input
              type="date"
              className={ui.input}
              min={primeira}
              max={custom.ate || ultima}
              value={custom.de ?? ""}
              onChange={(e) => setCustom((c) => ({ ...c, de: e.target.value }))}
            />
          </label>
          <label>
            <span className={ui.muted}>Até</span>
            <input
              type="date"
              className={ui.input}
              min={custom.de || primeira}
              max={ultima}
              value={custom.ate ?? ""}
              onChange={(e) => setCustom((c) => ({ ...c, ate: e.target.value }))}
            />
          </label>
        </div>
      )}

      {atual && (
        <p className={styles.comparacao} aria-live="polite">
          <span>
            Crescimento do {rotulo} de {fmtData(atual.de)} a {fmtData(atual.ate)}:{" "}
            <strong className={atual.abs >= 0 ? styles.pos : styles.neg}>
              {brlSinal(atual.abs)}
              {atual.pct !== null && ` (${pctSinal(atual.pct)})`}
            </strong>
          </span>
          {anterior && (
            <span className={ui.muted}>
              Período anterior: {brlSinal(anterior.abs)}
              {anterior.pct !== null && ` (${pctSinal(anterior.pct)})`}
              {atual.pct !== null && anterior.pct !== null && (
                <> · {atual.pct >= anterior.pct ? "cresceu mais" : "cresceu menos"} que no período anterior</>
              )}
            </span>
          )}
        </p>
      )}

      {visiveis.length === 0 && pontos.length > 0 ? (
        <p className={`${ui.muted} ${styles.vazio}`}>Nenhuma importação neste período.</p>
      ) : (
        <EvolutionChart key={`${periodo}-${mensal}-${custom.de}-${custom.ate}`} pontos={visiveis} referencia={referencia} altura={altura} descricao={descricao} />
      )}
    </div>
  );
}
