import { describe, expect, it } from "vitest";
import { avaliarAderencia, normalizarPerfil } from "./suitability";

describe("suitability", () => {
  it("normaliza os textos do HUB", () => {
    expect(normalizarPerfil("CONSERVADOR")).toBe("conservador");
    expect(normalizarPerfil("Perfil Moderado")).toBe("moderado");
    expect(normalizarPerfil("Agressivo")).toBe("arrojado");
    expect(normalizarPerfil("Sofisticado")).toBe("arrojado");
    expect(normalizarPerfil("Não preenchido")).toBeNull();
    expect(normalizarPerfil(null)).toBeNull();
  });

  it("só avisa quando passa do teto mais a tolerância", () => {
    const dist = (rv: number, int = 0) => ({ rf: 1 - rv - int, rv, ci: 0, int });
    // moderado: teto de RV 30%, tolerância 5 p.p.
    expect(avaliarAderencia("Moderado", dist(0.33)).desenquadrado).toBe(false);
    expect(avaliarAderencia("Moderado", dist(0.35)).desenquadrado).toBe(false);
    const fora = avaliarAderencia("Moderado", dist(0.48));
    expect(fora).toMatchObject({ desenquadrado: true, excessos: [{ classe: "rv", atual: 0.48, limite: 0.3 }] });
    expect(avaliarAderencia("Conservador", dist(0, 0.2)).excessos.map((e) => e.classe)).toEqual(["int"]);
    // agressivo: RV 60%, internacional 20%
    expect(avaliarAderencia("Agressivo", dist(0.65, 0.25)).desenquadrado).toBe(false);
    expect(avaliarAderencia("Agressivo", dist(0.66, 0.26)).excessos.map((e) => e.classe)).toEqual(["rv", "int"]);
    expect(avaliarAderencia("DESATUALIZADO", dist(0.9)).perfil).toBeNull();
    expect(avaliarAderencia(null, dist(0.9)).desenquadrado).toBe(false);
    expect(avaliarAderencia("Arrojado", null)).toMatchObject({ perfil: "arrojado", desenquadrado: false });
  });
});
