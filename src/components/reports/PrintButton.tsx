"use client";

/** Abre a impressão do navegador; "Salvar como PDF" gera o arquivo. A folha de impressão esconde menus e filtros. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-ghost no-print">
      Imprimir ou salvar PDF
    </button>
  );
}
