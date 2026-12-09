import type { ActivityProps } from '../activities/types';

export default function Poker({ me }: ActivityProps): React.ReactElement {
  return <div role="application" aria-label="Poker" data-player={me.id} style={{ position: 'absolute', inset: 0 }} />;
}
