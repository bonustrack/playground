import type { CollisionWorld } from '../sim/collision';
import { buildGraph } from './buildGraph';

self.onmessage = ({ data }: MessageEvent<CollisionWorld>) => {
  const graph = buildGraph(data);
  const transfer = [graph.x, graph.y, graph.z, graph.offsets, graph.crouch, graph.edges].map((array) => array.buffer);
  self.postMessage(graph, { transfer });
};
