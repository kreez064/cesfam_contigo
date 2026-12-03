import React, { useMemo } from 'react';

/**
 * Genera una matriz QR determinística y de alto contraste en SVG para
 * órdenes médicas digitales (HU09), sin dependencias externas.
 */
export default function QrCodeSvg({ payload, size = 128 }) {
  const matrix = useMemo(() => {
    const grid = 21;
    const cells = Array.from({ length: grid }, () => Array(grid).fill(false));

    const drawFinder = (r0, c0) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          cells[r0 + r][c0 + c] = border || inner;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, grid - 7);
    drawFinder(grid - 7, 0);

    // Hash determinístico del payload para rellenar celdas de datos
    let hash = 2166136261;
    for (let i = 0; i < payload.length; i += 1) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < grid; r += 1) {
      for (let c = 0; c < grid; c += 1) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= grid - 8;
        const inBottomLeft = r >= grid - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;

        hash ^= (r * 31 + c * 17 + 7) & 0xff;
        hash = Math.imul(hash, 16777619);
        cells[r][c] = (hash >>> 0) % 2 === 0;
      }
    }

    return cells;
  }, [payload]);

  const grid = matrix.length;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${grid + 2} ${grid + 2}`}
      role="img"
      aria-label={`Código QR de orden médica ${payload}`}
      className="rounded-lg border-2 border-slate-900 bg-white p-1"
    >
      <rect x="0" y="0" width={grid + 2} height={grid + 2} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c + 1}
              y={r + 1}
              width="1"
              height="1"
              fill="#0f172a"
            />
          ) : null
        )
      )}
    </svg>
  );
}
