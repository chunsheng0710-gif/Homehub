// Fixed QR Model 2 version 4-L, byte mode, mask 0. Only canonical short listing URLs.
// One 80-data/20-ECC codeword block; independent golden matrix regression in tests.
const size = 33;

function multiply(a: number, b: number) {
  let result = 0;
  while (b) {
    if (b & 1) result ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
    b >>>= 1;
  }
  return result;
}

function codewords(text: string): number[] {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 78) throw new Error("QR capacity exceeded");
  const bits: number[] = [];
  function append(value: number, count: number) {
    for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  append(4, 4);
  append(bytes.length, 8);
  for (const byte of bytes) append(byte, 8);
  append(0, Math.min(4, 640 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0));
  }
  for (let i = 0; data.length < 80; i++) data.push(i % 2 ? 17 : 236);
  let polynomial = [1];
  let root = 1;
  for (let i = 0; i < 20; i++) {
    const next = Array<number>(polynomial.length + 1).fill(0);
    polynomial.forEach((v, j) => {
      next[j]! ^= v;
      next[j + 1]! ^= multiply(v, root);
    });
    polynomial = next;
    root = multiply(root, 2);
  }
  const work = [...data, ...Array<number>(20).fill(0)];
  for (let i = 0; i < 80; i++) {
    const factor = work[i]!;
    polynomial.forEach((v, j) => {
      work[i + j]! ^= multiply(v, factor);
    });
  }
  return [...data, ...work.slice(80)];
}

export function agentQrMatrix(url: string) {
  if (
    !/^https:\/\/arelvoni\.onrender\.com\/agent\?card=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      url,
    )
  )
    throw new Error("Invalid agent URL");
  return matrixFor(url);
}
export function listingQrMatrix(url: string): boolean[][] {
  if (
    !/^https:\/\/arelvoni\.onrender\.com\/property\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      url,
    )
  ) {
    throw new Error("Invalid listing QR URL");
  }
  return matrixFor(url);
}
function matrixFor(url: string) {
  const words = codewords(url);
  const matrix = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  function set(x: number, y: number, value: boolean) {
    if (x >= 0 && y >= 0 && x < size && y < size) matrix[y]![x] = value;
  }
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [29, 3],
    [3, 29],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
  }
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      set(26 + dx, 26 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const format = 0x77c4;
  const bit = (i: number) => ((format >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (matrix[y]![x] !== null) continue;
        const value =
          index < words.length * 8 && ((words[index >>> 3]! >>> (7 - (index & 7))) & 1) !== 0;
        set(x, y, value !== ((x + y) % 2 === 0));
        index++;
      }
    }
  }
  if (index !== 807) throw new Error("QR layout mismatch");
  return matrix.map((row) => row.map((value) => value === true));
}
