import type { ActivityProps } from '../activities/types';

export default function Chess({ me }: ActivityProps): React.ReactElement {
  return <div role="application" aria-label="Chess" data-player={me.id} style={{ position: 'absolute', inset: 0 }} />;
}
