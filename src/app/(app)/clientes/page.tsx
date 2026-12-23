import type { Metadata } from "next";
import Link from "next/link";
import { IconTrend, IconUsers } from "@/components/icons";
import { HeaderStat, PageHeader } from "@/components/page-header";
import { AtivosTabela } from "@/components/portfolio/ativos-tabela";
import ui from "@/components/ui/ui.module.css";
import { getAllPositions, getClientList } from "@/lib/data";
import { data } from "@/lib/format";
import styles from "./clientes.module.css";
import { ClientesView, type Situacao } from "./clientes-view";

export const metadata: Metadata = { title: "Clientes" };

const SITUACOES: Situacao[] = ["todos", "ativos", "desatualizados", "zerados"];

export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  const { situacao, visao } = await searchParams;
  const verAtivos = visao === "ativos";
  // sem filtro na URL, abre nos clientes ativos (com saldo no último fechamento)
  const inicial = SITUACOES.includes(situacao as Situacao) ? (situacao as Situacao) : "ativos";
  const [lista, posicoes] = await Promise.all([getClientList(), verAtivos ? getAllPositions() : Promise.resolve([])]);
  const ativos = lista.clientes.filter((c) => c.ativo && !c.saldo_desatualizado).length;
  const desatualizados = lista.clientes.filter((c) => c.saldo_desatualizado).length;

  return (
    <>
      <PageHeader linhas={["Seus", "clientes"]}>
        <HeaderStat
          icon={<IconUsers />}
          valor={lista.total}
          selo={desatualizados > 0 && <span className={`${ui.chip} ${ui.chipButter}`}>{desatualizados} desatualizados</span>}
          legenda="Clientes na carteira"
        />
        <HeaderStat
          icon={<IconTrend />}
          delay={280}
          valor={ativos}
          legenda={lista.data_referencia ? `Ativos no fechamento de ${data(lista.data_referencia)}` : "Ativos"}
        />
      </PageHeader>
      <nav aria-label="Visão" className={`${ui.segmented} rv`} style={{ alignSelf: "flex-start", animationDelay: "200ms" }}>
        <Link href="/clientes" aria-current={verAtivos ? undefined : "page"} className={`${styles.aba} press`}>
          Clientes
        </Link>
        <Link href="/clientes?visao=ativos" aria-current={verAtivos ? "page" : undefined} className={`${styles.aba} press`}>
          Ativos de todos os clientes
        </Link>
      </nav>
      {verAtivos ? (
        <section className={`${ui.card} rv`} style={{ animationDelay: "260ms" }}>
          <div className={ui.cardHead}>
            <h2 className={ui.cardTitle}>Ativos da carteira</h2>
            <span className={ui.muted}>
              {posicoes.length} {posicoes.length === 1 ? "ativo" : "ativos"} da última Diversificação de cada cliente
            </span>
          </div>
          {posicoes.length > 0 ? (
            <AtivosTabela ativos={posicoes} mostrarCliente />
          ) : (
            <p className={ui.empty}>
              Nenhum ativo importado ainda.
              <span>Os ativos vêm do relatório Diversificação, em Importar dados.</span>
            </p>
          )}
        </section>
      ) : (
        <ClientesView clientes={lista.clientes} situacaoInicial={inicial} />
      )}
    </>
  );
}
