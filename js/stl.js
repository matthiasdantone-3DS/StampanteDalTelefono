export function parseSTL(buffer) {
  const bytes = new Uint8Array(buffer);
  let isAscii = false;
  const head = new TextDecoder('ascii').decode(bytes.slice(0, 80)).trim().toLowerCase();
  if (head.startsWith('solid')) {
    const sample = new TextDecoder('ascii').decode(bytes.slice(0, 512)).toLowerCase();
    if (sample.includes('facet')) isAscii = true;
  }
  if (isAscii) return parseAsciiSTL(new TextDecoder('utf-8').decode(buffer));
  return parseBinarySTL(buffer);
}

function parseBinarySTL(buffer) {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 84) throw new Error('File STL troppo corto');
  const triCount = dv.getUint32(80, true);
  const expected = 80 + 4 + triCount * 50;
  if (expected > buffer.byteLength) throw new Error('File STL binario non valido');
  const verts = [];
  let off = 84;
  for (let i = 0; i < triCount; i++) {
    off += 12;
    for (let v = 0; v < 3; v++) {
      const x = dv.getFloat32(off, true); off += 4;
      const y = dv.getFloat32(off, true); off += 4;
      const z = dv.getFloat32(off, true); off += 4;
      verts.push([x, y, z]);
    }
    off += 2;
  }
  return computeStats(verts, triCount);
}

function parseAsciiSTL(text) {
  const verts = [];
  let triCount = 0;
  const lines = text.split(/\r?\n/);
  let current = [];
  for (const line of lines) {
    const t = line.trim().toLowerCase();
    if (t.startsWith('vertex')) {
      const parts = t.split(/\s+/);
      const x = parseFloat(parts[1]);
      const y = parseFloat(parts[2]);
      const z = parseFloat(parts[3]);
      current.push([x, y, z]);
      if (current.length === 3) {
        verts.push(...current);
        current = [];
        triCount++;
      }
    }
  }
  return computeStats(verts, triCount);
}

function computeStats(verts, triCount) {
  if (verts.length === 0) throw new Error('Nessun triangolo trovato');
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const [x, y, z] of verts) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  let vol = 0;
  for (let i = 0; i < verts.length; i += 3) {
    const a = verts[i], b = verts[i + 1], c = verts[i + 2];
    vol += (a[0] * (b[1] * c[2] - c[1] * b[2])
          - a[1] * (b[0] * c[2] - c[0] * b[2])
          + a[2] * (b[0] * c[1] - c[0] * b[1])) / 6;
  }
  vol = Math.abs(vol);
  return {
    type: 'stl',
    triangles: triCount || verts.length / 3,
    dimensions: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    volume: vol,
    vertices: verts,
  };
}
