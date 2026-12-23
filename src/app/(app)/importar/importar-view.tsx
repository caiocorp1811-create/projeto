"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useRef, useState } from "react";
import { IconAlert, IconArrowRight, IconCheck, IconFile, IconPie, IconUpload, IconWallet, IconX } from "@/components/icons";
import ui from "@/components/ui/ui.module.css";
import { ApiError, api } from "@/lib/api/client";
import type { ImportSummary } from "@/lib/api/types";
import { data, dataHora, hojeSP } from "@/lib/format";
import styles from "./importar.module.css";

type Envio = { id: string; arquivo: string; tipo?: string; enviado_em: string; resumo: ImportSummary };

type Estado =
  | { tipo: "parado" }
  | { tipo: "enviando"; arquivo: string }
  | { tipo: "ok"; resumo: ImportSummary }
  | { tipo: "erro"; mensagem: string; tentativa: number };

const MAX = 5 * 1024 * 1024;

function validar(arquivo: File): string | null {
  if (!arquivo.name.toLowerCase().endsWith(".xlsx")) return "Envie uma planilha no formato .xlsx.";
  if (arquivo.size === 0 || arquivo.size > MAX) return "O arquivo está vazio ou passa de 5 MB.";
  return null;
}

/** Cartão de um relatório: clique ou arraste o arquivo; fica "aguardando envio" até executar. */
function CartaoArquivo({
  titulo,
  descricao,
  icone,
  arquivo,
  onArquivo,
  desabilitado,
  delay,
}: {
  titulo: string;
  descricao: string;
  icone: ReactNode;
  arquivo: File | null;
  onArquivo: (f: File | null) => void;
  desabilitado: boolean;
  delay: number;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);

  return (
    <div className={`${styles.cartaoArquivo} rv`} style={{ animationDelay: `${delay}ms` }} data-pronto={arquivo ? true : undefined}>
      <label
        htmlFor={id}
        className={styles.cartaoAlvo}
        data-arrastando={arrastando || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          const f = e.dataTransfer.files[0];
          if (f && !desabilitado) onArquivo(f);
        }}
      >
        <input
          ref={input}
          id={id}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={desabilitado}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onArquivo(f);
            e.target.value = "";
          }}
        />
        <span className={styles.cartaoIcone}>{icone}</span>
        <span className={styles.cartaoTitulo}>{titulo}</span>
        <span className={ui.muted} style={{ fontSize: 14, textAlign: "center", maxWidth: 280 }}>
          {arrastando ? "Pode soltar" : descricao}
        </span>
      </label>
      {arquivo ? (
        <div className={styles.arquivoEscolhido}>
          <span className={styles.arquivoIcone}>
            <IconFile size={18} />
          </span>
          <span className={styles.tlTexto}>
            <strong>{arquivo.name}</strong>
            <span className={ui.chip}>Aguardando envio</span>
          </span>
          <button
            type="button"
            className={`${styles.limpar} press`}
            aria-label={`Remover ${arquivo.name}`}
            disabled={desabilitado}
            onClick={() => onArquivo(null)}
          >
            <IconX size={15} strokeWidth={2.2} />
          </button>
        </div>
      ) : (
        <span className={styles.semArquivo}>Clique ou arraste o .xlsx aqui</span>
      )}
    </div>
  );
}

export function ImportarView({ importacoes }: { importacoes: Envio[] }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>({ tipo: "parado" });
  const [carteira, setCarteira] = useState<File | null>(null);
  const [diversificacao, setDiversificacao] = useState<File | null>(null);
  const [dataPosicao, setDataPosicao] = useState(hojeSP());
  const legadoInput = useRef<HTMLInputElement>(null);

  // "Minha Carteira - ... - 2026-12-18.xlsx": o HUB põe a data do download no nome
  const escolherCarteira = (f: File | null) => {
    const doNome = f?.name.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if (doNome && !Number.isNaN(Date.parse(doNome)) && doNome <= hojeSP()) setDataPosicao(doNome);
    escolher(setCarteira)(f);
  };

  const falhar = (mensagem: string) =>
    setEstado((e) => ({ tipo: "erro", mensagem, tentativa: (e.tipo === "erro" ? e.tentativa : 0) + 1 }));

  const escolher = (set: (f: File | null) => void) => (f: File | null) => {
    if (f) {
      const erro = validar(f);
      if (erro) return falhar(erro);
    }
    if (estado.tipo === "erro" || estado.tipo === "ok") setEstado({ tipo: "parado" });
    set(f);
  };

  async function executar() {
    if (!carteira || !diversificacao) return;
    setEstado({ tipo: "enviando", arquivo: `${carteira.name} + ${diversificacao.name}` });
    try {
      const resumo = await api.imports.uploadHub(carteira, diversificacao, dataPosicao);
      setEstado({ tipo: "ok", resumo });
      setCarteira(null);
      setDiversificacao(null);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.unauthorized) return router.push("/login");
      falhar(e instanceof Error ? e.message : "Não foi possível importar.");
    }
  }

  async function enviarLegado(arquivo: File) {
    const erro = validar(arquivo);
    if (erro) return falhar(erro);
    setEstado({ tipo: "enviando", arquivo: arquivo.name });
    try {
      const resumo = await api.imports.upload(arquivo);
      setEstado({ tipo: "ok", resumo });
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.unauthorized) return router.push("/login");
      falhar(e instanceof Error ? e.message : "Não foi possível importar.");
    } finally {
      if (legadoInput.current) legadoInput.current.value = "";
    }
  }

  const enviando = estado.tipo === "enviando";
  const faltam = [!carteira && "Minha carteira", !diversificacao && "Diversificação"].filter(Boolean) as string[];

  return (
    <div className={styles.layout}>
      <div className={styles.principal}>
        <div className={styles.cartoes} key={estado.tipo === "erro" ? estado.tentativa : 0} data-erro={estado.tipo === "erro" || undefined}>
          <CartaoArquivo
            titulo="Minha carteira"
            descricao="Posição atual dos clientes: conta, saldo disponível, patrimônio XP e suitability."
            icone={<IconWallet size={26} />}
            arquivo={carteira}
            onArquivo={escolherCarteira}
            desabilitado={enviando}
            delay={240}
          />
          <CartaoArquivo
            titulo="Diversificação"
            descricao="Todos os ativos de cada cliente: renda fixa, renda variável e internacional."
            icone={<IconPie size={26} />}
            arquivo={diversificacao}
            onArquivo={escolher(setDiversificacao)}
            desabilitado={enviando}
            delay={300}
          />
        </div>

        <div className={`${styles.executar} rv`} style={{ animationDelay: "360ms" }}>
          <label className={styles.dataPosicao}>
            <span className={ui.muted}>Data da posição</span>
            <input
              type="date"
              className={ui.input}
              value={dataPosicao}
              max={hojeSP()}
              onChange={(e) => setDataPosicao(e.target.value)}
              disabled={enviando}
            />
          </label>
          <button
            type="button"
            className={`${styles.botaoExecutar} press`}
            disabled={enviando || faltam.length > 0 || !dataPosicao}
            onClick={executar}
          >
            {enviando ? "Importando…" : "Executar importação"}
          </button>
          <span className={ui.muted} role="status">
            {faltam.length > 0
              ? `Pendente: envie ${faltam.join(" e ")}.`
              : "Os dois relatórios estão prontos. Cada importação vira um ponto no histórico."}
          </span>
        </div>

        {estado.tipo === "enviando" && (
          <div className={`${styles.enviando} rv`} role="status">
            <span className={styles.enviandoTopo}>
              <strong>{estado.arquivo}</strong>
              <span className={ui.muted}>Lendo os relatórios…</span>
            </span>
            <span className={styles.trilho}>
              <span className={styles.listras} />
            </span>
          </div>
        )}

        {estado.tipo === "erro" && (
          <p role="alert" className={styles.erro}>
            <IconAlert size={20} strokeWidth={2} />
            <span>
              <strong>Não foi possível importar.</strong> {estado.mensagem}
            </span>
          </p>
        )}

        {estado.tipo === "ok" && <Resumo resumo={estado.resumo} />}

        <details className={`${styles.legado} rv`} style={{ animationDelay: "420ms" }}>
          <summary>Tenho a planilha consolidada antiga (saldos por mês)</summary>
          <p className={ui.muted}>
            Use uma vez para trazer o histórico de saldos que já existe. Depois disso, as importações do HUB montam o histórico
            sozinhas.
          </p>
          <label className={`${ui.ghostBtn} press`} style={{ alignSelf: "flex-start" }}>
            <IconUpload size={16} /> Escolher planilha antiga
            <input
              ref={legadoInput}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={enviando}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void enviarLegado(f);
              }}
            />
          </label>
        </details>
      </div>

      <section className={`${ui.card} ${styles.historico} rv`} style={{ animationDelay: "340ms" }}>
        <h2 className={ui.cardTitle}>Envios anteriores</h2>
        {importacoes.length === 0 ? (
          <p className={ui.muted}>Nenhuma importação ainda.</p>
        ) : (
          <ol className={styles.timeline}>
            {importacoes.map((imp, i) => (
              <li key={imp.id}>
                <span className={styles.tlIcone} data-ultimo={i === 0 || undefined}>
                  <IconFile size={17} />
                </span>
                <span className={styles.tlTexto}>
                  <strong>{imp.arquivo}</strong>
                  <span className={ui.muted}>
                    {dataHora(imp.enviado_em)} · {imp.resumo.clientes.novos} novos, {imp.resumo.clientes.atualizados} atualizados
                    {imp.resumo.ativos !== undefined && ` · ${imp.resumo.ativos} ativos`}
                  </span>
                  <span className={`${ui.chip} ${imp.resumo.avisos.length ? ui.chipButter : ""}`}>
                    {imp.resumo.ja_importado
                      ? "Arquivo repetido"
                      : imp.resumo.avisos.length
                        ? `${imp.resumo.avisos.length} ${imp.resumo.avisos.length === 1 ? "aviso" : "avisos"}`
                        : "Sem avisos"}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function Resumo({ resumo }: { resumo: ImportSummary }) {
  const datas = resumo.datas_fechamento;
  const hub = resumo.tipo === "hub";
  return (
    <section aria-label="Resumo da importação" className={styles.resumo}>
      <div className={`${styles.status} rv`}>
        <span className={styles.statusIcone} data-repetido={resumo.ja_importado || undefined}>
          <IconCheck size={20} strokeWidth={2.6} className="pop" />
        </span>
        <span className={styles.tlTexto}>
          <strong>
            {resumo.ja_importado
              ? "Estes arquivos já tinham sido enviados. Nada foi duplicado."
              : hub
                ? "Carteira atualizada"
                : "Planilha importada"}
          </strong>
          <span className={ui.muted}>
            {resumo.arquivo}
            {datas.length > 0 && ` · ${hub ? "posição de" : datas.length === 1 ? "fechamento de" : "fechamentos de"} ${datas.map(data).join(", ")}`}
          </span>
        </span>
        <Link href="/" className={`${ui.inkBtn} press`}>
          Ver visão geral <IconArrowRight size={15} strokeWidth={2.2} />
        </Link>
      </div>

      <div className={styles.tiles}>
        <div className={`${styles.tile} lift rv`} data-tom="ink" style={{ animationDelay: "80ms" }}>
          <span>Clientes</span>
          <strong>{resumo.clientes.na_planilha}</strong>
          <span>
            {resumo.clientes.novos} novos · {resumo.clientes.atualizados} atualizados
          </span>
        </div>
        <div className={`${styles.tile} lift rv`} data-tom="pine" style={{ animationDelay: "140ms" }}>
          <span>Saldos novos</span>
          <strong>{resumo.saldos.novos}</strong>
          <span>
            {resumo.saldos.alterados} alterados · {resumo.saldos.inalterados} iguais
          </span>
        </div>
        <div className={`${styles.tile} lift rv`} data-tom="butter" style={{ animationDelay: "200ms" }}>
          <span>{hub ? "Ativos" : "Diversificações"}</span>
          <strong>{hub ? (resumo.ativos ?? 0) : resumo.diversificacoes}</strong>
          <span>
            {hub
              ? `${resumo.diversificacoes} clientes com diversificação`
              : datas.length > 0
                ? `valem para ${data(datas[datas.length - 1])}`
                : "da data mais recente"}
          </span>
        </div>
        <div className={`${styles.tile} lift rv`} data-tom={resumo.avisos.length ? "tomato" : "glass"} style={{ animationDelay: "260ms" }}>
          <span>Avisos</span>
          <strong>{resumo.avisos.length}</strong>
          <span>{resumo.avisos.length ? "linhas para conferir" : "nenhuma linha com problema"}</span>
        </div>
      </div>

      {resumo.avisos.length > 0 && (
        <div className={`${ui.card} rv`} style={{ animationDelay: "320ms", padding: 8, gap: 0 }}>
          <span className={styles.avisosTitulo}>Linhas ignoradas ou suspeitas</span>
          {resumo.avisos.map((a, i) => (
            <div key={i} className={ui.listRow}>
              <span className={`${ui.chip} ${ui.chipButter}`}>{a.linha === null ? "Geral" : `Linha ${a.linha}`}</span>
              <span>{a.mensagem}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
