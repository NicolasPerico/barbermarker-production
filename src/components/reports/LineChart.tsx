/**
 * Linha de uma série só, com área suave por baixo e o pico destacado.
 * A curva é SVG esticado (traço sem distorção); os pontos são HTML por cima, para continuarem redondos,
 * e mostram o valor ao passar o mouse ou focar pelo teclado. A tabela oculta serve a leitores de tela.
 */
export function LineChart({
  data,
  caption,
  height = 180,
}: {
  data: { label: string; value: number; display: string; tick?: boolean }[];
  caption: string;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const n = data.length;
  const W = 1000;
  const H = 1000;
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / max) * H * 0.9; // 10% de folga no topo para o rótulo do pico
  const pts = data.map((d, i) => [x(i), y(d.value)] as const);

  // Curva com controles no meio do intervalo: suave e sem passar do valor real entre dois pontos.
  let line = "";
  pts.forEach(([px, py], i) => {
    if (i === 0) line = `M${px},${py}`;
    else {
      const [qx, qy] = pts[i - 1];
      const mx = (qx + px) / 2;
      line += ` C${mx},${qy} ${mx},${py} ${px},${py}`;
    }
  });
  const area = n ? `${line} L${pts[n - 1][0]},${H} L${pts[0][0]},${H} Z` : "";
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);

  return (
    <figure className="mt-4">
      <div className="relative" style={{ height }}>
        <div aria-hidden className="absolute inset-x-0 top-[10%] border-t border-dashed border-ink-700" />
        <div aria-hidden className="absolute inset-x-0 top-[55%] border-t border-dashed border-ink-700" />
        <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id="bm-line-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D9A441" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#D9A441" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#bm-line-fill)" />
          <path d={line} fill="none" stroke="#D9A441" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          <line x1="0" x2={W} y1={H} y2={H} stroke="#2A2A31" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <div aria-hidden className="absolute inset-0">
          {data.map((d, i) => {
            const isPeak = i === peak && d.value > 0;
            return (
              <div
                key={d.label}
                tabIndex={0}
                className="group absolute -translate-x-1/2 -translate-y-1/2 p-2 outline-none"
                style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(d.value) / H) * 100}%` }}
              >
                <span
                  className={`block rounded-full border-2 border-ink transition-transform group-hover:scale-150 group-focus:scale-150 ${
                    isPeak ? "h-3.5 w-3.5 bg-brass-300 shadow-[0_0_12px_rgba(232,194,122,.9)]" : "h-2.5 w-2.5 bg-brass"
                  }`}
                />
                {isPeak && (
                  <span className={`pointer-events-none absolute bottom-full mb-1 whitespace-nowrap rounded-full bg-brass/15 px-2 py-0.5 text-[11px] font-semibold text-brass-300 group-hover:hidden group-focus:hidden ${
                      i > n * 0.8 ? "right-0" : i < n * 0.2 ? "left-0" : "left-1/2 -translate-x-1/2"
                    }`}>
                    pico {d.label}
                  </span>
                )}
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-bone shadow group-hover:block group-focus:block">
                  {d.label}: {d.display}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div aria-hidden className="relative mt-2 h-4 text-[11px] text-neutral-500">
        {data.map((d, i) =>
          d.tick === false ? null : (
            <span key={d.label} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(x(i) / W) * 100}%` }}>
              {d.label}
            </span>
          ),
        )}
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
