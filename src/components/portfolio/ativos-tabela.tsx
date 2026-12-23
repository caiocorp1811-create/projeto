"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconSearch } from "@/components/icons";
import ui from "@/components/ui/ui.module.css";
import { CLASSES } from "@/lib/classes";
import { brl, data as fmtData, hojeSP, nomeCurto, pct, somaDias } from "@/lib/format";
import type { Distribution } from "@/lib/metrics";
import styles from "./portfolio.module.css";

export type AtivoLinha = {
  id: string;
  classe: keyof Distribution;
  nome: string;
  produto?: string | null;
  emissor: string | null;
  vencimento: string | null;
  valor: number;
  rentabilidade: number | null;
  taxa: string | null;
  liquidez: "diaria" | "dias" | "vencimento" | null;
  liquidez_dias: number | null;
  cliente_id?: string;
  cliente_nome?: string;
};

type FiltroLiquidez = "todas" | "diaria" | "curta" | "longa" | "vencimento" | "sem";
type FiltroVenc = "todos" | "30" | "90" | "180" | "365" | "ate" | "sem";
type Ordem = "valor" | "rentabilidade" | "vencimento" | "nome";

export function textoLiquidez(a: Pick<AtivoLinha, "liquidez" | "liquidez_dias">) {
  if (a.liquidez === "diaria") return "Diária (D+0)";
  if (a.liquidez === "dias") return `D+${a.liquidez_dias}`;
  if (a.liquidez === "vencimento") return "No vencimento";
  return "—";
}

/**
 * Tabela de ativos com filtros por classe, rentabilidade (%), vencimento e
 * liquidez. Usada no cliente e na busca global (com a coluna de cliente).
 */
export function AtivosTabela({ ativos, mostrarCliente = false }: { ativos: AtivoLinha[]; mostrarCliente?: boolean }) {
  const [q, setQ] = useState("");
  const [classe, setClasse] = useState<"todas" | keyof Distribution>("todas");
  const [rentMin, setRentMin] = useState("");
  const [rentMax, setRentMax] = useState("");
  const [venc, setVenc] = useState<FiltroVenc>("todos");
  const [vencAte, setVencAte] = useState("");
  const [liq, setLiq] = useState<FiltroLiquidez>("todas");
  const [ordem, setOrdem] = useState<Ordem>("valor");

  const visiveis = useMemo(() => {
    const busca = q.trim().toLowerCase();
    const hoje = hojeSP();
    const min = rentMin === "" ? null : Number(rentMin.replace(",", ".")) / 100;
    const max = rentMax === "" ? null : Number(rentMax.replace(",", ".")) / 100;
    const limiteVenc = venc === "ate" ? vencAte || null : ["30", "90", "180", "365"].includes(venc) ? somaDias(hoje, Number(venc)) : null;

    return ativos
      .filter((a) => classe === "todas" || a.classe === classe)
      .filter(
        (a) =>
          !busca ||
          a.nome.toLowerCase().includes(busca) ||
          (a.emissor ?? "").toLowerCase().includes(busca) ||
          (a.cliente_nome ?? "").toLowerCase().includes(busca),
      )
      .filter((a) => {
        if (min === null && max === null) return true;
        if (a.rentabilidade === null) return false;
        return (min === null || a.rentabilidade >= min - 1e-9) && (max === null || a.rentabilidade <= max + 1e-9);
      })
      .filter((a) => {
        if (venc === "todos") return true;
        if (venc === "sem") return a.vencimento === null;
        if (!a.vencimento || !limiteVenc) return venc === "ate" && !vencAte ? a.vencimento !== null : false;
        return a.vencimento >= hoje && a.vencimento <= limiteVenc;
      })
      .filter((a) => {
        switch (liq) {
          case "diaria":
            return a.liquidez === "diaria";
          case "curta":
            return a.liquidez === "dias" && (a.liquidez_dias ?? 99) <= 30;
          case "longa":
            return a.liquidez === "dias" && (a.liquidez_dias ?? 0) > 30;
          case "vencimento":
            return a.liquidez === "vencimento";
          case "sem":
            return a.liquidez === null;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        if (ordem === "rentabilidade") return (b.rentabilidade ?? -Infinity) - (a.rentabilidade ?? -Infinity);
        if (ordem === "vencimento") return (a.vencimento ?? "9999").localeCompare(b.vencimento ?? "9999");
        if (ordem === "nome") return a.nome.localeCompare(b.nome, "pt-BR");
        return b.valor - a.valor;
      });
  }, [ativos, q, classe, rentMin, rentMax, venc, vencAte, liq, ordem]);

  const total = visiveis.reduce((s, a) => s + a.valor, 0);
  const filtrando = q || classe !== "todas" || rentMin || rentMax || venc !== "todos" || liq !== "todas";

  const limpar = () => {
    setQ("");
    setClasse("todas");
    setRentMin("");
    setRentMax("");
    setVenc("todos");
    setVencAte("");
    setLiq("todas");
  };

  if (ativos.length === 0) {
    return (
      <p className={ui.empty}>
        Nenhum ativo importado ainda.
        <span>A lista vem do relatório Diversificação do HUB XP, na tela Importar.</span>
      </p>
    );
  }

  return (
    <div className={styles.ativos}>
      <div className={styles.filtros}>
        <label className={styles.busca}>
          <IconSearch size={16} strokeWidth={2} />
          <span className="sr-only">Buscar ativo{mostrarCliente ? " ou cliente" : ""}</span>
          <input
            type="search"
            className={ui.input}
            placeholder={mostrarCliente ? "Ativo, emissor ou cliente…" : "Buscar ativo ou emissor…"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <label>
          <span className={ui.muted}>Classe</span>
          <select className={ui.input} value={classe} onChange={(e) => setClasse(e.target.value as typeof classe)}>
            <option value="todas">Todas</option>
            {CLASSES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
        <fieldset className={styles.faixa}>
          <legend className={ui.muted}>Rentabilidade / taxa (%)</legend>
          <input
            className={ui.input}
            inputMode="decimal"
            placeholder="mín."
            aria-label="Rentabilidade mínima em %"
            value={rentMin}
            onChange={(e) => setRentMin(e.target.value.replace(/[^\d,.-]/g, ""))}
          />
          <input
            className={ui.input}
            inputMode="decimal"
            placeholder="máx."
            aria-label="Rentabilidade máxima em %"
            value={rentMax}
            onChange={(e) => setRentMax(e.target.value.replace(/[^\d,.-]/g, ""))}
          />
        </fieldset>
        <label>
          <span className={ui.muted}>Vencimento</span>
          <select className={ui.input} value={venc} onChange={(e) => setVenc(e.target.value as FiltroVenc)}>
            <option value="todos">Qualquer</option>
            <option value="30">Próximos 30 dias</option>
            <option value="90">Próximos 90 dias</option>
            <option value="180">Próximos 6 meses</option>
            <option value="365">Próximos 12 meses</option>
            <option value="ate">Até uma data…</option>
            <option value="sem">Sem vencimento</option>
          </select>
        </label>
        {venc === "ate" && (
          <label>
            <span className={ui.muted}>Vence até</span>
            <input type="date" className={ui.input} value={vencAte} onChange={(e) => setVencAte(e.target.value)} />
          </label>
        )}
        <label>
          <span className={ui.muted}>Liquidez</span>
          <select className={ui.input} value={liq} onChange={(e) => setLiq(e.target.value as FiltroLiquidez)}>
            <option value="todas">Todas</option>
            <option value="diaria">Diária</option>
            <option value="curta">Até D+30</option>
            <option value="longa">Acima de D+30</option>
            <option value="vencimento">Só no vencimento</option>
            <option value="sem">Sem informação</option>
          </select>
        </label>
        <label>
          <span className={ui.muted}>Ordenar</span>
          <select className={ui.input} value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
            <option value="valor">Maior valor</option>
            <option value="rentabilidade">Maior rentabilidade</option>
            <option value="vencimento">Vencimento mais próximo</option>
            <option value="nome">Nome (A–Z)</option>
          </select>
        </label>
      </div>

      <div className={styles.resumoFiltro}>
        <span>
          {visiveis.length} de {ativos.length} {ativos.length === 1 ? "ativo" : "ativos"} · {brl(total)}
        </span>
        {filtrando && (
          <button type="button" className={styles.limparFiltros} onClick={limpar}>
            Limpar filtros
          </button>
        )}
      </div>

      {visiveis.length === 0 ? (
        <p className={ui.empty}>
          Nenhum ativo com esses filtros.
          <span>Ativos sem rentabilidade informada não entram no filtro de %.</span>
        </p>
      ) : (
        <div className={styles.tabelaBox}>
          <table className={styles.tabela}>
            <thead>
              <tr>
                {mostrarCliente && <th scope="col">Cliente</th>}
                <th scope="col">Ativo</th>
                <th scope="col">Classe</th>
                <th scope="col" className={styles.num}>
                  Valor
                </th>
                <th scope="col" className={styles.num}>
                  Rent. / taxa
                </th>
                <th scope="col">Vencimento</th>
                <th scope="col">Liquidez</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((a) => {
                const c = CLASSES.find((k) => k.key === a.classe)!;
                return (
                  <tr key={a.id}>
                    {mostrarCliente && (
                      <td>
                        {a.cliente_id ? (
                          <Link href={`/clientes/${a.cliente_id}`} className={styles.linkCliente}>
                            {nomeCurto(a.cliente_nome ?? "")}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td>
                      <strong>{a.nome}</strong>
                      {a.emissor && <span className={ui.muted}>{a.emissor}</span>}
                    </td>
                    <td>
                      <span className={styles.classeTag}>
                        <span style={{ background: c.cor }} />
                        {c.nome}
                      </span>
                    </td>
                    <td className={styles.num}>
                      <strong>{brl(a.valor)}</strong>
                    </td>
                    <td className={styles.num}>
                      {a.rentabilidade !== null ? (
                        <span className={a.rentabilidade < 0 ? styles.neg : ""}>{pct(a.rentabilidade, 2)}</span>
                      ) : (
                        <span className={ui.muted}>{a.taxa ?? "—"}</span>
                      )}
                      {a.rentabilidade !== null && a.taxa && <span className={ui.muted}>{a.taxa}</span>}
                    </td>
                    <td>{a.vencimento ? fmtData(a.vencimento) : <span className={ui.muted}>—</span>}</td>
                    <td>{textoLiquidez(a)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className={ui.muted}>
        Liquidez e taxa vêm do relatório quando ele traz essas colunas; se não, são deduzidas pelo tipo do ativo (ações D+2,
        tesouro D+1, CDB/LCI/LCA no vencimento, “liquidez diária” no nome). Fundos sem a informação ficam como “—”.
      </p>
    </div>
  );
}
