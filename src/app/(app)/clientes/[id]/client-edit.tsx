"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { IconPencil, IconTrash, IconX } from "@/components/icons";
import ui from "@/components/ui/ui.module.css";
import { ApiError, api } from "@/lib/api/client";
import styles from "./cliente.module.css";

const PERFIS = ["Conservador", "Moderado", "Agressivo"];

/** Editar nome, código e suitability do cliente, ou excluí-lo. */
export function ClientEdit({ cliente }: { cliente: { id: string; nome: string; codigo: string; suitability: string | null } }) {
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [nome, setNome] = useState(cliente.nome);
  const [codigo, setCodigo] = useState(cliente.codigo);
  const [suitability, setSuitability] = useState(cliente.suitability ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  const abrir = () => {
    setNome(cliente.nome);
    setCodigo(cliente.codigo);
    setSuitability(cliente.suitability ?? "");
    setErro(null);
    dialogo.current?.showModal();
  };

  const falhou = (e: unknown) => {
    if (e instanceof ApiError && e.unauthorized) router.push("/login");
    else setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
  };

  const salvar = (ev: React.FormEvent) => {
    ev.preventDefault();
    setErro(null);
    startTransition(async () => {
      try {
        await api.clients.update(cliente.id, { nome: nome.trim(), codigo: codigo.trim(), suitability: suitability.trim() || null });
        dialogo.current?.close();
        router.refresh();
      } catch (e) {
        falhou(e);
      }
    });
  };

  const excluir = () => {
    if (
      !confirm(
        `Excluir ${cliente.nome} (código ${cliente.codigo})? Saldos, ativos, tarefas e registros de contexto dele também serão apagados. Isso não pode ser desfeito. Se ele vier na próxima importação, será criado de novo.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      try {
        await api.clients.remove(cliente.id);
        router.push("/clientes");
        router.refresh();
      } catch (e) {
        falhou(e);
      }
    });
  };

  return (
    <>
      <button type="button" className={`${ui.ghostBtn} press`} style={{ height: 48 }} onClick={abrir}>
        <IconPencil size={16} /> Editar
      </button>
      <dialog ref={dialogo} className={styles.dialogo} aria-labelledby="editar-titulo">
        <form onSubmit={salvar} className={styles.dialogoForm}>
          <div className={ui.cardHead}>
            <h2 id="editar-titulo" className={ui.cardTitle}>
              Editar cliente
            </h2>
            <button type="button" className={`${styles.notaLixo} press`} aria-label="Fechar" onClick={() => dialogo.current?.close()}>
              <IconX size={16} />
            </button>
          </div>
          <label>
            <span className={ui.muted}>Nome</span>
            <input className={ui.input} value={nome} maxLength={200} required onChange={(e) => setNome(e.target.value)} />
          </label>
          <label>
            <span className={ui.muted}>Código (conta XP)</span>
            <input className={ui.input} value={codigo} inputMode="numeric" pattern="\d+" required onChange={(e) => setCodigo(e.target.value)} />
          </label>
          <label>
            <span className={ui.muted}>Suitability (perfil de investidor)</span>
            <input className={ui.input} list="perfis" value={suitability} maxLength={60} placeholder="Não informado" onChange={(e) => setSuitability(e.target.value)} />
            <datalist id="perfis">
              {PERFIS.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <p className={ui.muted}>A próxima importação do HUB pode atualizar o nome e o suitability.</p>
          {erro && (
            <p role="alert" className={styles.erro}>
              {erro}
            </p>
          )}
          <div className={styles.dialogoAcoes}>
            <button type="button" className={`${styles.excluir} press`} onClick={excluir} disabled={pendente}>
              <IconTrash size={16} /> Excluir cliente
            </button>
            <button type="submit" className={`${ui.inkBtn} press`} disabled={pendente || !nome.trim() || !/^\d+$/.test(codigo.trim())}>
              {pendente ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
