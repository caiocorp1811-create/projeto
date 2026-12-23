"use client";

import { useEffect, useState } from "react";
import { IconSparkle, IconX } from "@/components/icons";
import { AssistantChat } from "./assistant-chat";
import styles from "./assistant.module.css";

const SUGESTOES = [
  { rotulo: "Organizar meu dia", pergunta: "Monte uma lista priorizada do que eu devo fazer hoje, com base nas tarefas e nos pontos de atenção." },
  { rotulo: "Quem precisa de atenção?", pergunta: "Quais clientes precisam de atenção agora e por quê? Ordene do mais urgente ao menos." },
  { rotulo: "Resumo da carteira", pergunta: "Faça um resumo curto da carteira: patrimônio, clientes ativos, maiores carteiras e principais riscos." },
];

/** Botão flutuante do assistente de IA (canto inferior direito), em todas as telas internas. */
export function AssistantBubble() {
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [aberto]);

  return (
    <>
      {aberto && (
        <section className={`${styles.painel} rv`} role="dialog" aria-label="Assistente de IA">
          <header className={styles.painelTopo}>
            <span className={styles.titulo}>
              Assistente <span className={styles.ia}>IA</span>
            </span>
            <button type="button" className={`${styles.fechar} press`} aria-label="Fechar assistente" onClick={() => setAberto(false)}>
              <IconX size={16} strokeWidth={2.2} />
            </button>
          </header>
          <AssistantChat
            sugestoes={SUGESTOES}
            placeholder="Pergunte sobre a carteira, tarefas ou clientes…"
            vazio={
              <>
                <strong>Como posso ajudar?</strong>
                <span>Eu vejo a carteira, as tarefas e os pontos de atenção. Para falar de um cliente, use a aba Contexto dele.</span>
              </>
            }
          />
        </section>
      )}
      <button
        type="button"
        className={`${styles.bolha} press`}
        aria-label={aberto ? "Fechar assistente de IA" : "Abrir assistente de IA"}
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
      >
        {aberto ? <IconX size={24} strokeWidth={2} /> : <IconSparkle size={26} />}
      </button>
    </>
  );
}
