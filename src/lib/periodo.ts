/**
 * Filtro de período dos gráficos de patrimônio e comparação com o período
 * anterior de mesmo tamanho. Funções puras (servidor e navegador).
 */
import { somaDias } from "@/lib/format";

export type Ponto = { data: string; valor: number };
export type PeriodoId = "3m" | "6m" | "12m" | "ano" | "tudo" | "custom";

export const PERIODOS: { id: PeriodoId; rotulo: string }[] = [
  { id: "3m", rotulo: "3M" },
  { id: "6m", rotulo: "6M" },
  { id: "12m", rotulo: "12M" },
  { id: "ano", rotulo: "No ano" },
  { id: "tudo", rotulo: "Tudo" },
  { id: "custom", rotulo: "Período" },
];

function menosMeses(iso: string, meses: number) {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1 - meses, 1));
  const ultimoDia = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, ultimoDia));
  return dt.toISOString().slice(0, 10);
}

/** Intervalo [de, ate] do período, ancorado na última data com dado. */
export function intervalo(
  periodo: PeriodoId,
  pontos: Ponto[],
  custom: { de?: string; ate?: string } = {},
): { de: string; ate: string } | null {
  if (pontos.length === 0) return null;
  const primeira = pontos[0].data;
  const ultima = pontos[pontos.length - 1].data;
  switch (periodo) {
    case "3m":
      return { de: menosMeses(ultima, 3), ate: ultima };
    case "6m":
      return { de: menosMeses(ultima, 6), ate: ultima };
    case "12m":
      return { de: menosMeses(ultima, 12), ate: ultima };
    case "ano":
      return { de: `${ultima.slice(0, 4)}-01-01`, ate: ultima };
    case "custom":
      return { de: custom.de || primeira, ate: custom.ate || ultima };
    default:
      return { de: primeira, ate: ultima };
  }
}

/** Pontos dentro do intervalo. Inclui o último ponto antes do início como base de comparação. */
export function filtrar(pontos: Ponto[], de: string, ate: string): Ponto[] {
  const dentro = pontos.filter((p) => p.data >= de && p.data <= ate);
  const antes = pontos.filter((p) => p.data < de).at(-1);
  return antes && dentro.length > 0 && dentro[0].data !== de ? [antes, ...dentro] : dentro;
}

/** Um ponto por mês (o último de cada mês): a visão "mês a mês". */
export function mesAMes(pontos: Ponto[]): Ponto[] {
  const porMes = new Map<string, Ponto>();
  for (const p of pontos) porMes.set(p.data.slice(0, 7), p);
  return [...porMes.values()];
}

export type Crescimento = { de: string; ate: string; inicio: number; fim: number; abs: number; pct: number | null };

export function crescimento(pontos: Ponto[]): Crescimento | null {
  if (pontos.length < 2) return null;
  const a = pontos[0];
  const b = pontos[pontos.length - 1];
  return { de: a.data, ate: b.data, inicio: a.valor, fim: b.valor, abs: b.valor - a.valor, pct: a.valor > 0 ? (b.valor - a.valor) / a.valor : null };
}

/** Crescimento no período anterior de mesmo tamanho (para comparar). */
export function crescimentoAnterior(pontos: Ponto[], de: string, ate: string): Crescimento | null {
  const dias = Math.max(1, Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000));
  const deAnt = somaDias(de, -dias);
  return crescimento(filtrar(pontos, deAnt, de));
}
