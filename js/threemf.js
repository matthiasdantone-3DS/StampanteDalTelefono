export async function parse3MF(buffer) {
  if (!window.JSZip) throw new Error('JSZip non disponibile');
  const zip = await window.JSZip.loadAsync(buffer);
  let modelFile = zip.file('3D/3dmodel.model');
  if (!modelFile) {
    const names = Object.keys(zip.files);
    const cand = names.find(n => n.toLowerCase().endsWith('.model'));
    if (cand) modelFile = zip.file(cand);
  }
  if (!modelFile) throw new Error('File .model non trovato nel 3MF');
  const xmlText = await modelFile.async('string');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('XML del 3MF non valido');

  const meshes = doc.getElementsByTagName('mesh');
  if (!meshes.length) throw new Error('Nessuna mesh trovata nel 3MF');

  const allVerts = [];
  let triCount = 0;
  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m];
    const vNodes = mesh.getElementsByTagName('vertex');
    const tNodes = mesh.getElementsByTagName('triangle');
    const verts = [];
    for (let i = 0; i < vNodes.length; i++) {
      const v = vNodes[i];
      verts.push([
        parseFloat(v.getAttribute('x')),
        parseFloat(v.getAttribute('y')),
        parseFloat(v.getAttribute('z')),
      ]);
    }
    for (let i = 0; i < tNodes.length; i++) {
      const t = tNodes[i];
      const i1 = parseInt(t.getAttribute('v1'), 10);
      const i2 = parseInt(t.getAttribute('v2'), 10);
      const i3 = parseInt(t.getAttribute('v3'), 10);
      if (Number.isFinite(i1) && Number.isFinite(i2) && Number.isFinite(i3)
          && verts[i1] && verts[i2] && verts[i3]) {
        allVerts.push(verts[i1], verts[i2], verts[i3]);
        triCount++;
      }
    }
  }
  if (allVerts.length === 0) throw new Error('Nessun triangolo valido nel 3MF');

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const [x, y, z] of allVerts) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  let vol = 0;
  for (let i = 0; i < allVerts.length; i += 3) {
    const a = allVerts[i], b = allVerts[i + 1], c = allVerts[i + 2];
    vol += (a[0] * (b[1] * c[2] - c[1] * b[2])
          - a[1] * (b[0] * c[2] - c[0] * b[2])
          + a[2] * (b[0] * c[1] - c[0] * b[1])) / 6;
  }
  vol = Math.abs(vol);
  return {
    type: '3mf',
    triangles: triCount,
    dimensions: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    volume: vol,
    vertices: allVerts,
  };
}
