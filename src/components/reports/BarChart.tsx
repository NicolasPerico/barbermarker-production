/**
 * Colunas de uma série só (sem legenda: o título da seção nomeia a série).
 * Barras finas com topo arredondado de 4px, 2px de espaço entre elas, grade discreta.
 * Cada coluna mostra o valor ao passar o mouse ou ao focar pelo teclado; a tabela oculta serve a leitores de tela.
 */
export function BarChart({
  data,
  caption,
  height = 160,
}: {
  data: { label: string; value: number; display: string; tick?: boolean }[];
  caption: string;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="mt-4">
      <div className="relative" style={{ height }}>
        <div aria-hidden className="absolute inset-x-0 top-0 border-t border-dashed border-ink-700" />
        <div aria-hidden className="absolute inset-x-0 top-1/2 border-t border-dashed border-ink-700" />
        <div aria-hidden className="flex h-full items-end gap-[2px] border-b border-ink-600">
          {data.map((d) => (
            <div key={d.label} tabIndex={0} className="group relative flex h-full flex-1 items-end outline-none">
              <div
                className="w-full rounded-t-[4px] bg-brass/80 transition-colors group-hover:bg-brass-300 group-focus:bg-brass-300"
                style={{ height: d.value > 0 ? `max(2px, ${(d.value / max) * 100}%)` : 0 }}
              />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-bone shadow group-hover:block group-focus:block">
                {d.label}: {d.display}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-1 flex gap-[2px] text-[11px] text-neutral-500">
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center">{d.tick === false ? "" : d.label}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <th scope="row">{d.label}</th>
              <td>{d.display}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
