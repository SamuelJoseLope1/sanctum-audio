const QR_VER_M: Record<number, [number, number, number, number, number, number[]]> = {
  1: [21, 26, 10, 1, 16, []],
  2: [25, 44, 16, 1, 28, [6, 18]],
  3: [29, 70, 26, 1, 44, [6, 22]],
  4: [33, 100, 18, 2, 64, [6, 26]],
  5: [37, 134, 24, 2, 86, [6, 30]],
  6: [41, 172, 16, 4, 108, [6, 34]]
};

const FMT_M = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsRemainder(data: number[], ecLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const nxt = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      nxt[j] ^= gen[j];
      nxt[j + 1] ^= gfMul(gen[j], EXP[i]);
    }
    gen = nxt;
  }
  const rem = [...data, ...new Array(ecLen).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = rem[i];
    if (coef) {
      for (let j = 1; j < gen.length; j++) {
        rem[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return rem.slice(data.length);
}

export function generateQrMatrix(text: string): number[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 6;
  for (let v = 1; v <= 6; v++) {
    if (bytes.length <= QR_VER_M[v][4] - 2) {
      ver = v;
      break;
    }
  }
  const [size, , ecCw, nb, dTot, align] = QR_VER_M[ver];
  const payload = bytes.slice(0, dTot - 2);

  const bits: number[] = [];
  const push = (val: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  push(0b0100, 4);
  push(payload.length, 8);
  payload.forEach((b) => push(b, 8));
  push(0, Math.min(4, dTot * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    dataCw.push(v);
  }
  const pad = [0xec, 0x11];
  let pi = 0;
  while (dataCw.length < dTot) dataCw.push(pad[pi++ % 2]);

  const blkSz = dTot / nb;
  const dBlocks: number[][] = [];
  const eBlocks: number[][] = [];
  for (let i = 0; i < nb; i++) {
    const b = dataCw.slice(i * blkSz, (i + 1) * blkSz);
    dBlocks.push(b);
    eBlocks.push(rsRemainder(b, ecCw));
  }

  const codewords: number[] = [];
  for (let i = 0; i < blkSz; i++) for (const b of dBlocks) codewords.push(b[i]);
  for (let i = 0; i < ecCw; i++) for (const b of eBlocks) codewords.push(b[i]);

  const m: number[][] = Array.from({ length: size }, () => new Array(size).fill(0));
  const isFunc: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFunc = (r: number, c: number, val: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      m[r][c] = val ? 1 : 0;
      isFunc[r][c] = true;
    }
  };

  const placeFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r0 + dr, c0 + dc, onBorder || inCenter);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  for (const r0 of align) {
    for (const c0 of align) {
      if (isFunc[r0][c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFunc(r0 + dr, c0 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  setFunc(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, false);
    if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, false);
  }

  const allBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }

  let bi = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step++) {
      const row = up ? size - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (!isFunc[row][c]) {
          m[row][c] = bi < allBits.length ? allBits[bi++] : 0;
        }
      }
    }
    up = !up;
  }

  const coords1: [number, number][] = [
    [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]
  ];
  const coords2: [number, number][] = [
    ...Array.from({ length: 7 }, (_, i): [number, number] => [size - 1 - i, 8]),
    ...Array.from({ length: 8 }, (_, i): [number, number] => [8, size - 8 + i])
  ];

  const mk = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && (r + c) % 2 === 0) m[r][c] ^= 1;
    }
  }
  const fb = FMT_M[mk];
  for (let i = 0; i < 15; i++) {
    const bit = (fb >> (14 - i)) & 1;
    m[coords1[i][0]][coords1[i][1]] = bit;
    m[coords2[i][0]][coords2[i][1]] = bit;
  }
  return m;
}

export function generateQrSvg(text: string, pxSize = 210): string {
  const mat = generateQrMatrix(text);
  const n = mat.length;
  const qz = 4;
  const total = n + qz * 2;
  let paths = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        paths += `M${c + qz},${r + qz}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxSize}" height="${pxSize}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><path d="${paths}" fill="#090d16"/></svg>`;
}