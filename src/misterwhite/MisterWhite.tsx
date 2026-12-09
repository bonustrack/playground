import type { ActivityProps } from '../activities/types';

export default function MisterWhite({ me }: ActivityProps): React.ReactElement {
  return <div role="application" aria-label="MisterWhite" data-player={me.id} style={{ position: 'absolute', inset: 0 }} />;
}
