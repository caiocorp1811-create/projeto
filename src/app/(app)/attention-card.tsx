"use client";

import Link from "next/link";
import { useState } from "react";
import ui from "@/components/ui/ui.module.css";
import type { PontoAtencao, TipoAtencao } from "@/lib/attention";
import { corAvatar } from "@/lib/avatar";
import { iniciais } from "@/lib/format";
import styles from "./visao-geral.module.css";

type Filtro = "todos" | "urgentes" | "vencimentos" | "desenquadrados" | "liquidez";

const SELO: Record<TipoAtencao, string> = {
  tarefa: ui.chipTomato,
  desenquadrado: ui.chipTomato,
  vencimento: ui.chipPine,
  liquidez: ui.chipButter,
  desatualizado: "",
  followup: "",
};

const MAX = 6;

/** Pontos de atenção com filtros (todos, mais urgentes, vencimentos, desenquadrados, liquidez). */
export function AttentionCard({ pontos }: { pontos: PontoAtencao[] }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [todos, setTodos] = useState(false);

  const filtros: { id: Filtro; rotulo: string; n: number }[] = [
    { id: "todos", rotulo: "Todos", n: pontos.length },
    { id: "urgentes", rotulo: "Mais urgentes", n: pontos.filter((p) => p.urgente).length },
    { id: "vencimentos", rotulo: "Vencimentos", n: pontos.filter((p) => p.tipo === "vencimento").length },
    { id: "desenquadrados", rotulo: "Desenquadrados", n: pontos.filter((p) => p.tipo === "desenquadrado").length },
    { id: "liquidez", rotulo: "Liquidez", n: pontos.filter((p) => p.tipo === "liquidez").length },
  ];

  const lista = pontos.filter((p) =>
    filtro === "todos"
      ? true
      : filtro === "urgentes"
        ? p.urgente
        : filtro === "vencimentos"
          ? p.tipo === "vencimento"
          : filtro === "desenquadrados"
            ? p.tipo === "desenquadrado"
            : p.tipo === "liquidez",
  );
  const visiveis = todos ? lista : lista.slice(0, MAX);

  return (
    <>
      <div className={ui.cardHead}>
        <h2 className={ui.cardTitle}>
          Pontos de atenção {pontos.length > 0 && <span className={styles.contador}>{pontos.length}</span>}
        </h2>
      </div>
      {pontos.length === 0 ? (
        <p className={ui.empty}>
          Tudo em dia.
          <span>Nenhuma tarefa atrasada, desenquadramento, vencimento próximo ou saldo parado.</span>
        </p>
      ) : (
        <>
          <div role="group" aria-label="Filtrar pontos de atenção" className={styles.filtrosAtencao}>
            {filtros
              .filter((f) => f.id === "todos" || f.id === "urgentes" || f.id === "vencimentos" || f.n > 0)
              .map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="press"
                  aria-pressed={filtro === f.id}
                  onClick={() => {
                    setFiltro(f.id);
                    setTodos(false);
                  }}
                >
                  {f.rotulo}
                  {f.id === "todos" ? ` (${f.n})` : ""}
                </button>
              ))}
          </div>
          <div className={styles.lista}>
            {visiveis.map((p) => (
              <Link key={p.id} href={p.href} className={ui.listRow}>
                <span className={ui.avatar} style={{ ...(p.cliente_id ? corAvatar(p.cliente_id) : { background: "var(--well)" }), width: 44, height: 44, fontSize: 14 }}>
                  {p.cliente_nome ? iniciais(p.cliente_nome) : "!"}
                </span>
                <span className={styles.textoLinha}>
                  <strong>{p.titulo}</strong>
                  <span className={ui.muted}>{p.detalhe}</span>
                </span>
                <span className={`${ui.chip} ${SELO[p.tipo]}`}>{p.selo}</span>
              </Link>
            ))}
            {lista.length > MAX && (
              <button type="button" className={styles.mais} onClick={() => setTodos((t) => !t)}>
                {todos ? "Mostrar menos" : `e mais ${lista.length - MAX}`}
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
