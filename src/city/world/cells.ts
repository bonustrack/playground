import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export async function decodeCells(bytes: Uint8Array): Promise<BufferGeometry[]> {
  await MeshoptDecoder.ready;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cells: BufferGeometry[] = [];
  let cursor = 0;
  while (cursor < data.byteLength) {
    const vertices = data.getUint16(cursor, true);
    const detail = data.getUint16(cursor + 2, true);
    const indices = data.getUint32(cursor + 4, true);
    if (!vertices || detail > 1 || !indices || indices % 3 || indices > vertices * 3 || cells.length >= 96) throw new Error('Invalid Saltworks cell');
    let header = cursor + 8;
    cursor += 32;
    const decode = (stride: 2 | 4 | 12): ArrayBuffer => {
      const size = data.getUint32(header, true);
      header += 4;
      const input = bytes.subarray(cursor, cursor + size);
      cursor += size;
      const index = stride === 2;
      const count = index ? indices : vertices;
      const buffer = new ArrayBuffer(count * stride);
      MeshoptDecoder.decodeGltfBuffer(new Uint8Array(buffer), count, stride, input, index ? 'TRIANGLES' : 'ATTRIBUTES');
      return buffer;
    };
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(decode(12)), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Int16Array(decode(4)), 2));
    geometry.setAttribute('lightUV', new BufferAttribute(new Uint16Array(decode(4)), 2, true));
    const normals = new InterleavedBuffer(new Int8Array(decode(4)), 4);
    geometry.setAttribute('normal', new InterleavedBufferAttribute(normals, 3, 0, true));
    geometry.setAttribute('tile', new InterleavedBufferAttribute(normals, 1, 3));
    geometry.setAttribute('tint', new BufferAttribute(new Uint8Array(decode(4)), 4, true));
    geometry.setIndex(new BufferAttribute(new Uint16Array(decode(2)), 1));
    geometry.computeBoundingSphere();
    geometry.userData.nearOnly = detail === 1;
    cells.push(geometry);
  }
  if (!cells.length || cursor !== data.byteLength) throw new Error('Incomplete Saltworks geometry');
  return cells;
}
