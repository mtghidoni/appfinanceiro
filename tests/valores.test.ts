import { describe, expect, it } from "vitest";
import { parseBrl } from "@/lib/utils";
import { parseOFX, parseValor } from "@/lib/importacao";

describe("valores digitados em formato brasileiro", () => {
  it.each([
    ["1.500", 1500], ["12.000", 12000], ["1.234.567", 1234567], ["R$ 1.500", 1500],
    ["1.500,00", 1500], ["1500", 1500], ["1,500.00", 1500], ["1,5", 1.5],
    ["1.5", 1.5], ["0.500", 0.5], ["10.50", 10.5], ["", 0], ["abc", 0],
  ])("parseBrl(%j) = %d", (entrada, esperado) => {
    expect(parseBrl(entrada)).toBe(esperado);
  });

  it("parseValor trata ponto de milhar também com sinal", () => {
    expect(parseValor("-1.500")).toBe(-1500);
  });
});

describe("OFX usa ponto ou vírgula decimal, nunca milhar", () => {
  const ofx = (v: string) => `<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>${v}<MEMO>x</STMTTRN>`;
  it.each([["-45.000", -45], ["1.500", 1.5], ["-12,50", -12.5], ["+100.00", 100]])(
    "TRNAMT %s = %d", (v, esperado) => {
      expect(parseOFX(ofx(v)).linhas[0].valor).toBe(esperado);
    });
});
