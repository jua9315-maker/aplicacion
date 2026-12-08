const U = (a: number[]): Uint8Array => new Uint8Array(a);

const u32 = (n: number): number[] => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];

const strBytes = (s: string): number[] =>
  Array.from(s, (c) => c.charCodeAt(0));

const zeros = (n: number): number[] => new Array<number>(n).fill(0);

export function catBuffers(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const body = catBuffers(parts);
  const out = new Uint8Array(body.length + 8);
  out.set(u32(body.length + 8), 0);
  out.set(strBytes(type), 4);
  out.set(body, 8);
  return out;
}

const MATRIX = [0, 1, 0, 0, ...zeros(12), 0, 1, 0, 0, ...zeros(12), 64, 0, 0, 0];

export function extractNalus(data: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  let start = -1;
  for (let i = 0; i + 2 < data.length; i++) {
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1) {
      if (start >= 0) {
        let end = i;
        while (end > start && data[end - 1] === 0) end--;
        out.push(data.subarray(start, end));
      }
      start = i + 3;
      i += 2;
    }
  }
  if (start >= 0) out.push(data.subarray(start));
  return out;
}

export function buildInitSegment(
  sps: Uint8Array,
  pps: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const avcC = box(
    'avcC',
    U([
      1,
      sps[1],
      sps[2],
      sps[3],
      0xff,
      0xe1,
      sps.length >> 8,
      sps.length & 255,
      ...sps,
      1,
      pps.length >> 8,
      pps.length & 255,
      ...pps,
    ])
  );
  const avc1 = box(
    'avc1',
    U([
      ...zeros(6),
      0,
      1,
      ...zeros(16),
      width >> 8,
      width & 255,
      height >> 8,
      height & 255,
      0,
      0x48,
      0,
      0,
      0,
      0x48,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      ...zeros(32),
      0,
      0x18,
      0xff,
      0xff,
    ]),
    avcC
  );
  const stbl = box(
    'stbl',
    box('stsd', U([0, 0, 0, 0, 0, 0, 0, 1]), avc1),
    box('stts', U(zeros(8))),
    box('stsc', U(zeros(8))),
    box('stsz', U(zeros(12))),
    box('stco', U(zeros(8)))
  );
  const minf = box(
    'minf',
    box('vmhd', U([0, 0, 0, 1, ...zeros(8)])),
    box('dinf', box('dref', U([0, 0, 0, 0, 0, 0, 0, 1]), box('url ', U([0, 0, 0, 1])))),
    stbl
  );
  const mdia = box(
    'mdia',
    box('mdhd', U([...zeros(12), ...u32(1000), 0, 0, 0, 0, 0x55, 0xc4, 0, 0])),
    box('hdlr', U([...zeros(8), ...strBytes('vide'), ...zeros(12), ...strBytes('vitRemote'), 0])),
    minf
  );
  const trak = box(
    'trak',
    box(
      'tkhd',
      U([
        0,
        0,
        0,
        7,
        ...zeros(8),
        0,
        0,
        0,
        1,
        ...zeros(20),
        ...zeros(4),
        ...MATRIX,
        ...u32(width * 65536),
        ...u32(height * 65536),
      ])
    ),
    mdia
  );
  const moov = box(
    'moov',
    box(
      'mvhd',
      U([
        ...zeros(12),
        ...u32(1000),
        ...zeros(4),
        0,
        1,
        0,
        0,
        1,
        0,
        ...zeros(10),
        ...MATRIX,
        ...zeros(24),
        255,
        255,
        255,
        255,
      ])
    ),
    trak,
    box('mvex', box('trex', U([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1])))
  );
  return catBuffers([
    box('ftyp', U([...strBytes('isom'), 0, 0, 2, 0, ...strBytes('isom'), ...strBytes('iso2'), ...strBytes('avc1'), ...strBytes('mp41')])),
    moov,
  ]);
}

export function buildFragment(
  seq: number,
  dts: number,
  dur: number,
  key: boolean,
  data: Uint8Array
): Uint8Array {
  const traf = box(
    'traf',
    box('tfhd', U([0, 2, 0, 0, 0, 0, 0, 1])),
    box('tfdt', U([1, 0, 0, 0, ...u32(Math.floor(dts / 4294967296)), ...u32(dts >>> 0)])),
    box(
      'trun',
      U([
        0,
        0,
        7,
        1,
        0,
        0,
        0,
        1,
        ...u32(108),
        ...u32(dur),
        ...u32(data.length),
        ...(key ? [2, 0, 0, 0] : [1, 1, 0, 0]),
      ])
    )
  );
  return catBuffers([box('moof', box('mfhd', U([0, 0, 0, 0, ...u32(seq)])), traf), box('mdat', data)]);
}

export function u32Bytes(n: number): Uint8Array {
  return U(u32(n));
}
