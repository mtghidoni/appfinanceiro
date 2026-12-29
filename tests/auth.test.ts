import { describe, expect, it } from "vitest";
import { caminhoInterno, erroDeAuth } from "@/lib/auth";

describe("caminhoInterno", () => {
  it.each(["@evil.com", "//evil.com", "/\\evil.com", "https://evil.com", ".evil.com", "/\t/evil.com", null])(
    "recusa %j", next => expect(caminhoInterno(next)).toBe("/lancamento"));
  it("aceita caminho do próprio app", () => expect(caminhoInterno("/nova-senha")).toBe("/nova-senha"));
});

describe("erroDeAuth", () => {
  it("traduz os erros comuns", () => {
    expect(erroDeAuth({ code: "invalid_credentials", message: "x" })).toBe("E-mail ou senha incorretos.");
    expect(erroDeAuth({ message: "algo novo" })).toBe("Não foi possível concluir. Tente de novo.");
  });
});
