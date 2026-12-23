import { describe, expect, it } from "vitest";
import { crescimento, crescimentoAnterior, filtrar, intervalo, mesAMes } from "./periodo";

const pts = [
  { data: "2026-01-10", valor: 100 },
  { data: "2026-03-10", valor: 120 },
  { data: "2026-06-10", valor: 150 },
  { data: "2026-06-20", valor: 160 },
  { data: "2026-09-10", valor: 200 },
];

describe("periodo", () => {
  it("intervalos ancorados na última data", () => {
    expect(intervalo("3m", pts)).toEqual({ de: "2026-06-10", ate: "2026-09-10" });
    expect(intervalo("ano", pts)).toEqual({ de: "2026-01-01", ate: "2026-09-10" });
    expect(intervalo("custom", pts, { de: "2026-03-01" })).toEqual({ de: "2026-03-01", ate: "2026-09-10" });
    expect(intervalo("tudo", [])).toBeNull();
  });

  it("filtra levando o ponto anterior como base", () => {
    expect(filtrar(pts, "2026-05-01", "2026-09-10").map((p) => p.data)).toEqual([
      "2026-03-10",
      "2026-06-10",
      "2026-06-20",
      "2026-09-10",
    ]);
    expect(filtrar(pts, "2026-06-10", "2026-09-10")[0].data).toBe("2026-06-10");
  });

  it("mês a mês fica com o último ponto de cada mês", () => {
    expect(mesAMes(pts).map((p) => p.valor)).toEqual([100, 120, 160, 200]);
  });

  it("crescimento e comparação com o período anterior", () => {
    expect(crescimento(filtrar(pts, "2026-06-10", "2026-09-10"))).toMatchObject({ abs: 50, pct: 1 / 3 });
    expect(crescimentoAnterior(pts, "2026-06-10", "2026-09-10")).toMatchObject({ inicio: 120, fim: 150, abs: 30 });
    expect(crescimento([pts[0]])).toBeNull();
  });
});
