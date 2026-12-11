declare module 'virtual:chunks' {
  const chunks: { files: string[]; sizes: number[]; entries: Record<string, number[]>; assets: Record<string, number[]> } | null;
  export default chunks;
}

declare module 'virtual:public-sizes/*' {
  const sizes: Record<string, number>;
  export const versions: Record<string, string>;
  export default sizes;
}
