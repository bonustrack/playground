import type { ReactNode } from 'react';
import { Text } from 'react-native';

interface MarkdownItInstance {
  disable: (_rules: string[]) => MarkdownItInstance;
}

export function MarkdownIt(_options?: Record<string, unknown>): MarkdownItInstance {
  const instance: MarkdownItInstance = {
    disable() {
      return instance;
    },
  };
  return instance;
}

export default function MarkdownDisplay({ children }: { children?: ReactNode }): React.ReactElement {
  return <Text>{children}</Text>;
}
