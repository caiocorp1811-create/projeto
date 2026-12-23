"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import {
  IconArrowUpRight,
  IconBuilding,
  IconCalendar,
  IconChart,
  IconCheck,
  IconGlobe,
  IconLink,
  IconMail,
  IconMap,
  IconPencil,
  IconPlus,
  IconTrash,
  IconUsers,
  IconX,
} from "@/components/icons";
import ui from "@/components/ui/ui.module.css";
import { ApiError, api } from "@/lib/api/client";
import type { QuickLink } from "@/lib/api/types";
import styles from "./visao-geral.module.css";

const ICONES: Record<string, (p: { size?: number }) => ReactNode> = {
  globe: IconGlobe,
  mail: IconMail,
  users: IconUsers,
  map: IconMap,
  building: IconBuilding,
  link: IconLink,
  chart: IconChart,
  calendar: IconCalendar,
};

type Edicao = { id: string | null; campo: "url" | "nome" | "novo"; nome: string; url: string; icone: string };

/** "Acessos": atalhos clicáveis, com edição do endereço (lápis) e do nome (Aa). */
export function LinksCard({ links }: { links: QuickLink[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<Edicao | null>(null);
  const [gerenciar, setGerenciar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  const falhou = (e: unknown) => {
    if (e instanceof ApiError && e.unauthorized) router.push("/login");
    else setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
  };

  const salvar = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!editando) return;
    setErro(null);
    const e = editando;
    startTransition(async () => {
      try {
        if (e.campo === "novo") await api.links.create({ nome: e.nome, url: e.url, icone: e.icone });
        else if (e.campo === "url") await api.links.update(e.id!, { url: e.url });
        else await api.links.update(e.id!, { nome: e.nome });
        setEditando(null);
        router.refresh();
      } catch (err) {
        falhou(err);
      }
    });
  };

  const excluir = (l: QuickLink) => {
    if (!confirm(`Remover o acesso "${l.nome}"?`)) return;
    startTransition(async () => {
      try {
        await api.links.remove(l.id);
        router.refresh();
      } catch (err) {
        falhou(err);
      }
    });
  };

  const formulario = (e: Edicao) => (
    <form onSubmit={salvar} className={styles.linkForm}>
      {(e.campo === "nome" || e.campo === "novo") && (
        <input
          className={ui.input}
          aria-label="Nome do acesso"
          placeholder="Nome"
          value={e.nome}
          maxLength={60}
          autoFocus
          onChange={(ev) => setEditando({ ...e, nome: ev.target.value })}
        />
      )}
      {(e.campo === "url" || e.campo === "novo") && (
        <input
          className={ui.input}
          aria-label="Endereço do acesso"
          placeholder="https://…"
          value={e.url}
          autoFocus={e.campo === "url"}
          onChange={(ev) => setEditando({ ...e, url: ev.target.value })}
        />
      )}
      {e.campo === "novo" && (
        <select className={ui.input} aria-label="Ícone" value={e.icone} onChange={(ev) => setEditando({ ...e, icone: ev.target.value })}>
          {Object.keys(ICONES).map((k) => (
            <option key={k} value={k}>
              {{ globe: "Globo", mail: "E-mail", users: "Pessoas", map: "Mapa", building: "Prédio", link: "Link", chart: "Gráfico", calendar: "Agenda" }[k]}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className={`${styles.iconeBtn} ${styles.iconeOk} press`} aria-label="Salvar" disabled={pendente}>
        <IconCheck size={17} strokeWidth={2.4} />
      </button>
      <button type="button" className={`${styles.iconeBtn} press`} aria-label="Cancelar" onClick={() => setEditando(null)}>
        <IconX size={16} strokeWidth={2.2} />
      </button>
    </form>
  );

  return (
    <>
      <div className={ui.cardHead}>
        <h2 className={ui.cardTitle}>Acessos</h2>
        <button
          type="button"
          className={`${ui.roundBtn} press`}
          aria-label={gerenciar ? "Concluir edição dos acessos" : "Editar acessos"}
          aria-pressed={gerenciar}
          onClick={() => {
            setGerenciar((g) => !g);
            setEditando(null);
          }}
        >
          {gerenciar ? <IconCheck size={18} strokeWidth={2.2} /> : <IconArrowUpRight size={18} />}
        </button>
      </div>
      {erro && (
        <p role="alert" className={styles.erroLink}>
          {erro}
        </p>
      )}
      <ul className={styles.acessos}>
        {links.map((l) => {
          const Icone = ICONES[l.icone] ?? IconLink;
          const emEdicao = editando?.id === l.id;
          return (
            <li key={l.id}>
              {emEdicao ? (
                formulario(editando!)
              ) : (
                <>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className={styles.acesso} title={l.url}>
                    <span className={styles.acessoIcone}>
                      <Icone size={26} />
                    </span>
                    {l.nome}
                  </a>
                  <button
                    type="button"
                    className={`${styles.iconeBtn} press`}
                    aria-label={`Editar endereço de ${l.nome}`}
                    title="Editar endereço"
                    onClick={() => setEditando({ id: l.id, campo: "url", nome: l.nome, url: l.url, icone: l.icone })}
                  >
                    <IconPencil size={17} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconeBtn} press`}
                    aria-label={`Renomear ${l.nome}`}
                    title="Renomear"
                    onClick={() => setEditando({ id: l.id, campo: "nome", nome: l.nome, url: l.url, icone: l.icone })}
                  >
                    <span className={styles.aa}>Aa</span>
                  </button>
                  {gerenciar && (
                    <button type="button" className={`${styles.iconeBtn} press`} aria-label={`Remover ${l.nome}`} onClick={() => excluir(l)}>
                      <IconTrash size={16} />
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
        {editando?.campo === "novo" ? (
          <li>{formulario(editando)}</li>
        ) : (
          gerenciar && (
            <li>
              <button
                type="button"
                className={`${ui.ghostBtn} press`}
                onClick={() => setEditando({ id: null, campo: "novo", nome: "", url: "", icone: "link" })}
              >
                <IconPlus size={15} strokeWidth={2.2} /> Novo acesso
              </button>
            </li>
          )
        )}
      </ul>
      {links.length === 0 && !gerenciar && <p className={ui.muted}>Nenhum acesso. Clique no botão acima para adicionar.</p>}
    </>
  );
}
