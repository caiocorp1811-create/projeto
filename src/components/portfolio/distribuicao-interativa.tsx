"use client";

import { useState } from "react";
import ui from "@/components/ui/ui.module.css";
import { CLASSES } from "@/lib/classes";
import { brl, brlCompacto, pct, pctSinal } from "@/lib/format";
import type { Distribution } from "@/lib/metrics";
import styles from "./portfolio.module.css";

export type AtivoView = {
  id: string;
  classe: keyof Distribution;
  nome: string;
  valor: number;
  rentabilidade: number | null;
  taxa?: string | null;
};

/** Cores dos ativos dentro de uma classe (pontos da lista). */
const TONS = ["var(--pine)", "var(--tomato)", "var(--butter)", "var(--ink)", "#8aa79c", "#e39a7c"];

/**
 * "Como está distribuído": rosca por classe com o total no meio, abas por
 * classe (com %) e os principais ativos da classe escolhida. Pensado para o
 * modo apresentação: tudo responde ao clique.
 */
export function DistribuicaoInterativa({
  dist,
  total,
  ativos,
  maxItens = 3,
  onVerTodos,
}: {
  dist: Distribution;
  total: number | null;
  ativos: AtivoView[];
  maxItens?: number;
  onVerTodos?: () => void;
}) {
  const visiveis = CLASSES.filter((c) => dist[c.key] > 0);
  const [classe, setClasse] = useState<keyof Distribution>(
    [...visiveis].sort((a, b) => dist[b.key] - dist[a.key])[0]?.key ?? "rf",
  );
  const [expandido, setExpandido] = useState(false);

  // cada fatia começa onde a anterior terminou
  const fatias = visiveis.map((c, i) => ({
    ...c,
    tam: dist[c.key] * 100,
    inicio: visiveis.slice(0, i).reduce((soma, v) => soma + dist[v.key] * 100, 0),
    delay: 500 + i * 120,
  }));
  const respiro = fatias.length > 1 ? 1 : 0;

  const daClasse = ativos.filter((a) => a.classe === classe).sort((a, b) => b.valor - a.valor);
  const lista = expandido ? daClasse : daClasse.slice(0, maxItens);
  const valorClasse = total === null ? null : total * dist[classe];

  return (
    <div className={styles.distInterativa}>
      <div className={styles.rosca}>
        <svg role="img" aria-label={CLASSES.map((c) => `${c.nome} ${pct(dist[c.key])}`).join(", ")} viewBox="0 0 42 42">
          {fatias.map((f) => (
            <circle
              key={f.key}
              className="seg"
              cx="21"
              cy="21"
              r="15.915"
              fill="none"
              stroke={f.cor}
              strokeWidth={f.key === classe ? 6.6 : 5.2}
              strokeDasharray={`${Math.max(f.tam - respiro, 0.5)} ${100 - f.tam + respiro}`}
              strokeDashoffset={-f.inicio + 25}
              style={{ animationDelay: `${f.delay}ms`, cursor: "pointer", transition: "stroke-width .3s" }}
              onClick={() => {
                setClasse(f.key);
                setExpandido(false);
              }}
            />
          ))}
        </svg>
        <span className={styles.roscaCentro}>
          <span>{classe ? CLASSES.find((c) => c.key === classe)?.nome : "Total"}</span>
          <strong>{valorClasse === null ? "—" : brlCompacto(valorClasse)}</strong>
          <span>{total === null ? "" : `de ${brlCompacto(total)}`}</span>
        </span>
      </div>

      <div role="tablist" aria-label="Classes de ativos" className={styles.abasClasse}>
        {visiveis.map((c) => (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={classe === c.key}
            className="press"
            onClick={() => {
              setClasse(c.key);
              setExpandido(false);
            }}
            style={{ ["--cor" as string]: c.cor }}
          >
            <span>{c.nome}</span>
            <small>{pct(dist[c.key])}</small>
          </button>
        ))}
      </div>

      {daClasse.length === 0 ? (
        <p className={ui.muted} style={{ textAlign: "center" }}>
          {ativos.length === 0 ? "A lista de ativos vem do relatório Diversificação." : "Nenhum ativo nesta classe."}
        </p>
      ) : (
        <ul className={styles.listaAtivos}>
          {lista.map((a, i) => (
            <li key={a.id}>
              <span className={styles.pontoAtivo} style={{ background: TONS[i % TONS.length] }} />
              <span className={styles.ativoNome}>
                <strong>{a.nome}</strong>
                <span className={ui.muted}>{brl(a.valor)}</span>
              </span>
              <span
                className={
                  a.rentabilidade === null ? ui.muted : a.rentabilidade >= 0 ? styles.pos : styles.neg
                }
              >
                {a.rentabilidade !== null ? pctSinal(a.rentabilidade) : (a.taxa ?? "")}
              </span>
            </li>
          ))}
        </ul>
      )}

      {daClasse.length > maxItens && (
        <button
          type="button"
          className={styles.verTodos}
          onClick={() => {
            setExpandido((e) => !e);
            if (!expandido) onVerTodos?.();
          }}
        >
          {expandido ? "Ver menos" : `Ver todos (${daClasse.length})`}
        </button>
      )}
    </div>
  );
}
