"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { IconSend } from "@/components/icons";
import { ApiError, api } from "@/lib/api/client";
import type { AssistantMessage } from "@/lib/api/types";
import styles from "./assistant.module.css";

/** Markdown mínimo da resposta: listas com "-" ou "1.", **negrito** e parágrafos. */
function Resposta({ texto }: { texto: string }) {
  const inline = (t: string): ReactNode[] =>
    t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
  const blocos: ReactNode[] = [];
  let lista: string[] = [];
  const fecharLista = () => {
    if (lista.length) blocos.push(<ul key={`l${blocos.length}`}>{lista.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    lista = [];
  };
  for (const linha of texto.split("\n")) {
    const item = linha.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (item) {
      lista.push(item[1]);
      continue;
    }
    fecharLista();
    const limpa = linha.replace(/^#+\s*/, "");
    if (limpa.trim()) blocos.push(<p key={`p${blocos.length}`}>{inline(limpa)}</p>);
  }
  fecharLista();
  return <>{blocos}</>;
}

/**
 * Conversa com o assistente de IA. Com `clienteId`, as respostas usam o
 * contexto do cliente; sem, a visão geral da carteira e das tarefas.
 * A conversa fica só na tela (não é salva).
 */
export function AssistantChat({
  clienteId,
  sugestoes,
  placeholder,
  vazio,
}: {
  clienteId?: string;
  sugestoes: { rotulo: string; pergunta: string }[];
  placeholder: string;
  vazio?: ReactNode;
}) {
  const router = useRouter();
  const [mensagens, setMensagens] = useState<AssistantMessage[]>([]);
  const [texto, setTexto] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [mensagens, carregando]);

  async function enviar(pergunta: string) {
    const p = pergunta.trim();
    if (!p || carregando) return;
    const nova: AssistantMessage[] = [...mensagens, { papel: "usuario", texto: p }];
    setMensagens(nova);
    setTexto("");
    setErro(null);
    setCarregando(true);
    try {
      const { resposta } = await api.assistant({ mensagens: nova.slice(-20), cliente_id: clienteId ?? null });
      setMensagens([...nova, { papel: "assistente", texto: resposta }]);
    } catch (e) {
      if (e instanceof ApiError && e.unauthorized) return router.push("/login");
      setErro(e instanceof Error ? e.message : "Não foi possível falar com o assistente.");
      // devolve a pergunta para o campo, para tentar de novo
      setMensagens(mensagens);
      setTexto(p);
    } finally {
      setCarregando(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void enviar(texto);
  };

  return (
    <div className={styles.chat}>
      <div className={styles.conversa} aria-live="polite">
        {mensagens.length === 0 && !carregando && <div className={styles.vazio}>{vazio}</div>}
        {mensagens.map((m, i) =>
          m.papel === "usuario" ? (
            <div key={i} className={styles.pergunta}>
              {m.texto}
            </div>
          ) : (
            <div key={i} className={styles.resposta}>
              <Resposta texto={m.texto} />
            </div>
          ),
        )}
        {carregando && (
          <div className={styles.pensando} role="status">
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <em>Pensando na sua resposta, Caio...</em>
          </div>
        )}
        <div ref={fim} />
      </div>

      {erro && (
        <p role="alert" className={styles.erro}>
          {erro}
        </p>
      )}

      <div className={styles.sugestoes}>
        {sugestoes.map((s) => (
          <button key={s.rotulo} type="button" className="press" disabled={carregando} onClick={() => void enviar(s.pergunta)}>
            {s.rotulo}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className={styles.campo}>
        <label className="sr-only" htmlFor={`pergunta-${clienteId ?? "geral"}`}>
          Pergunta para o assistente
        </label>
        <input
          id={`pergunta-${clienteId ?? "geral"}`}
          placeholder={placeholder}
          value={texto}
          maxLength={8000}
          onChange={(e) => setTexto(e.target.value)}
          disabled={carregando}
        />
        <button type="submit" aria-label="Enviar pergunta" className="press" disabled={carregando || !texto.trim()}>
          <IconSend size={18} strokeWidth={2} />
        </button>
      </form>
    </div>
  );
}
