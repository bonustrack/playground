import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Vector3 } from 'three';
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
    const scale = data.getFloat32(cursor + 20, true);
    const transform = new Vector3(data.getFloat32(cursor + 8, true), data.getFloat32(cursor + 12, true), data.getFloat32(cursor + 16, true));
    if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(transform.lengthSq())) throw new Error('Invalid cell bounds');
    let header = cursor + 24;
    cursor += 44;
    const decode = (stride: 2 | 4 | 8): ArrayBuffer => {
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
    const verticesData = new InterleavedBuffer(new Int16Array(decode(8)), 4);
    geometry.setAttribute('position', new InterleavedBufferAttribute(verticesData, 3, 0));
    geometry.setAttribute('normal', new InterleavedBufferAttribute(verticesData, 1, 3));
    geometry.setAttribute('uv', new BufferAttribute(new Int16Array(decode(4)), 2));
    geometry.setAttribute('tint', new BufferAttribute(new Uint8Array(decode(4)), 4, true));
    if (data.getUint32(header, true)) geometry.setAttribute('lightUV', new BufferAttribute(new Uint16Array(decode(4)), 2, true));
    else header += 4;
    geometry.setIndex(new BufferAttribute(new Uint16Array(decode(2)), 1));
    geometry.computeBoundingSphere();
    geometry.userData.transform = transform;
    geometry.userData.scale = scale;
    verticesData.onUpload(() => {
      verticesData.array = new Int16Array(0);
    });
    for (const attribute of [geometry.attributes.uv, geometry.attributes.tint, geometry.attributes.lightUV, geometry.index]) {
      if (attribute instanceof BufferAttribute) {
        attribute.onUpload(() => {
          attribute.array = new Uint8Array(0);
        });
      }
    }
    geometry.userData.nearOnly = detail === 1;
    cells.push(geometry);
  }
  if (!cells.length || cursor !== data.byteLength) throw new Error('Incomplete Saltworks geometry');
  return cells;
}
