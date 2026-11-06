// CSV que o Excel em português abre direto: separador ";", BOM UTF-8, vírgula decimal.

export type Cell = string | number | null | undefined;

function escape(v: Cell): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "number" ? String(v).replace(".", ",") : v;
  // Evita injeção de fórmula ao abrir no Excel (=, +, -, @ no início de texto).
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(escape).join(";")).join("\r\n") + "\r\n";
}

/** Centavos → "35,50" (número, sem símbolo, para a planilha somar). */
export function centsCell(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
