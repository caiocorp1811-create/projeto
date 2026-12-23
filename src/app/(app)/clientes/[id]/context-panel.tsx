"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { IconPlus, IconTrash } from "@/components/icons";
import ui from "@/components/ui/ui.module.css";
import { ApiError, api } from "@/lib/api/client";
import type { Note } from "@/lib/api/types";
import { data as fmtData, hojeSP } from "@/lib/format";
import styles from "./cliente.module.css";

/**
 * "Histórico e Contexto": reuniões, ligações e anotações sobre o cliente,
 * com título e data. Só o assessor vê (nunca vai para o modo apresentação).
 */
export function ContextPanel({ clienteId, notas }: { clienteId: string; notas: Note[] }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(notas.length === 0);
  const [titulo, setTitulo] = useState("");
  const [data, setData] = useState(hojeSP());
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  const falhou = (e: unknown) => {
    if (e instanceof ApiError && e.unauthorized) router.push("/login");
    else setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
  };

  const salvar = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!texto.trim()) return;
    setErro(null);
    startTransition(async () => {
      try {
        await api.clients.addNote(clienteId, { texto: texto.trim(), titulo: titulo.trim() || null, data: data || null });
        setTexto("");
        setTitulo("");
        setData(hojeSP());
        setAberto(false);
        router.refresh();
      } catch (e) {
        falhou(e);
      }
    });
  };

  const excluir = (n: Note) => {
    if (!confirm(`Excluir o registro${n.titulo ? ` "${n.titulo}"` : ""}?`)) return;
    startTransition(async () => {
      try {
        await api.notes.remove(n.id);
        router.refresh();
      } catch (e) {
        falhou(e);
      }
    });
  };

  return (
    <>
      <div className={ui.cardHead}>
        <h2 className={ui.cardTitle}>Histórico e Contexto</h2>
        <button type="button" className={`${ui.ghostBtn} press`} style={{ height: 38 }} onClick={() => setAberto((a) => !a)} aria-expanded={aberto}>
          <IconPlus size={15} strokeWidth={2.2} /> Registro
        </button>
      </div>

      {aberto && (
        <form onSubmit={salvar} className={styles.notaForm}>
          <div className={styles.notaLinha}>
            <label>
              <span className="sr-only">Título</span>
              <input className={ui.input} placeholder="Título (ex.: Reunião de alinhamento)" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />
            </label>
            <label>
              <span className="sr-only">Data</span>
              <input className={ui.input} type="date" value={data} max={hojeSP()} onChange={(e) => setData(e.target.value)} />
            </label>
          </div>
          <label htmlFor="novo-contexto" className="sr-only">
            O que aconteceu
          </label>
          <textarea
            id="novo-contexto"
            rows={3}
            placeholder="O que foi conversado, decisões, pendências…"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={10000}
          />
          {erro && (
            <p role="alert" className={styles.erro}>
              {erro}
            </p>
          )}
          <button type="submit" className={`${ui.inkBtn} press`} disabled={pendente || !texto.trim()}>
            {pendente ? "Salvando…" : "Salvar registro"}
          </button>
        </form>
      )}

      {notas.length === 0 ? (
        <p className={ui.muted}>Nenhum registro ainda. Anote reuniões e conversas para o assistente usar.</p>
      ) : (
        <ul className={styles.contexto}>
          {notas.map((n) => (
            <li key={n.id} className="rv">
              <span className={styles.contextoTopo}>
                <strong>{n.titulo || "Anotação"}</strong>
                <span className={ui.muted}>{fmtData(n.data)}</span>
                <button type="button" className={`${styles.notaLixo} press`} onClick={() => excluir(n)} aria-label="Excluir registro">
                  <IconTrash size={15} />
                </button>
              </span>
              <span className={styles.notaTexto}>{n.texto}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
