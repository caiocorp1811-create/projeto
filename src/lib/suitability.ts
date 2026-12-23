/**
 * Aderência da carteira ao perfil de investidor (suitability).
 *
 * Cada perfil tem um teto de exposição às classes de risco (renda variável e
 * internacional). Só avisamos o desenquadramento EXCESSIVO: quando a exposição
 * passa do teto mais a faixa de tolerância. Estar dentro do perfil não gera aviso.
 *
 * Tetos e tolerância informados pelo Caio em 12/2026 (a XP não publica um limite
 * oficial; seguem as carteiras recomendadas). Ajuste aqui, num lugar só.
 */
import type { Distribution } from "@/lib/metrics";

export type Perfil = "conservador" | "moderado" | "arrojado";

/** Faixa de erro, em pontos percentuais (0.05 = 5 p.p.) acima do teto. */
export const TOLERANCIA = 0.05;

/** Teto de cada classe de risco, em fração do patrimônio. */
export const LIMITES: Record<Perfil, { rv: number; int: number }> = {
  conservador: { rv: 0.1, int: 0.05 },
  moderado: { rv: 0.3, int: 0.15 },
  arrojado: { rv: 0.6, int: 0.2 },
};

export const NOME_PERFIL: Record<Perfil, string> = {
  conservador: "Conservador",
  moderado: "Moderado",
  arrojado: "Agressivo",
};

const NOME_CLASSE = { rv: "Renda variável", int: "Internacional" } as const;

/** Texto do HUB ("Moderado", "PERFIL AGRESSIVO", "Sofisticado"...) -> perfil. */
export function normalizarPerfil(texto: string | null | undefined): Perfil | null {
  if (!texto) return null;
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/conserv|baixo/.test(t)) return "conservador";
  if (/moder|medio|balanc/.test(t)) return "moderado";
  if (/arroj|agress|sofistic|alto|dinamic|ousad/.test(t)) return "arrojado";
  return null;
}

export type Excesso = { classe: "rv" | "int"; nome: string; atual: number; limite: number };

export type Aderencia = {
  perfil: Perfil | null;
  /** true só quando alguma classe passa do teto + tolerância. */
  desenquadrado: boolean;
  excessos: Excesso[];
  /** Teto de cada classe de risco para o perfil (para mostrar na tela). */
  limites: { rv: number; int: number } | null;
};

export function avaliarAderencia(suitability: string | null, dist: Distribution | null): Aderencia {
  const perfil = normalizarPerfil(suitability);
  if (!perfil) return { perfil: null, desenquadrado: false, excessos: [], limites: null };
  const limites = LIMITES[perfil];
  if (!dist) return { perfil, desenquadrado: false, excessos: [], limites };
  const excessos: Excesso[] = [];
  for (const classe of ["rv", "int"] as const) {
    if (dist[classe] > limites[classe] + TOLERANCIA + 1e-9) {
      excessos.push({ classe, nome: NOME_CLASSE[classe], atual: dist[classe], limite: limites[classe] });
    }
  }
  return { perfil, desenquadrado: excessos.length > 0, excessos, limites };
}
