import { memo } from 'react';
import type { Stroke } from '../board';
import { strokePathData } from '../strokes';

const StrokePath = memo(function StrokePath({ stroke }: { stroke: Stroke }): React.ReactElement {
  return (
    <path
      d={strokePathData(stroke)}
      stroke={stroke.color}
      strokeWidth={stroke.width}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
});

export function StrokeLayer({ strokes }: { strokes: Stroke[] }): React.ReactElement {
  return (
    <svg style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'visible', pointerEvents: 'none' }}>
      {strokes.map((stroke) => (
        <StrokePath key={stroke.id} stroke={stroke} />
      ))}
    </svg>
  );
}
