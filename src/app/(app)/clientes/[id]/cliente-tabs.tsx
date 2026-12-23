"use client";

import { type ReactNode, useState } from "react";
import ui from "@/components/ui/ui.module.css";

const ABAS = [
  { id: "geral", rotulo: "Visão geral" },
  { id: "historico", rotulo: "Histórico de fechamentos" },
  { id: "contexto", rotulo: "Contexto" },
] as const;

type Aba = (typeof ABAS)[number]["id"];

/** Abas da tela do cliente. Os painéis já vêm prontos do servidor. */
export function ClienteTabs({ paineis }: { paineis: Record<Aba, ReactNode> }) {
  const [aba, setAba] = useState<Aba>("geral");

  return (
    <>
      <div role="tablist" aria-label="Seções do cliente" className={`${ui.segmented} rv`} style={{ alignSelf: "flex-start", animationDelay: "300ms" }}>
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            id={`aba-${a.id}`}
            aria-controls={`painel-${a.id}`}
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      {ABAS.map((a) => (
        <div key={a.id} role="tabpanel" id={`painel-${a.id}`} aria-labelledby={`aba-${a.id}`} hidden={aba !== a.id}>
          {/* o painel geral fica montado (mantém filtros); os outros só quando abertos */}
          {(a.id === "geral" || aba === a.id) && paineis[a.id]}
        </div>
      ))}
    </>
  );
}
