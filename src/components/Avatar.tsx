import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { readableForeground } from '@stage-labs/kit/tokens';
import { createContext, memo, useContext, useEffect, useState } from 'react';
import { CUSTOM_AVATAR_ID } from '../board';
import { blockie } from './blockie';

export type AvatarSize = 24 | 32 | 48 | 64 | 128;

export interface AvatarProps {
  address: string;
  name: string;
  color: string;
  size: AvatarSize;
}

export const AvatarImagesContext = createContext<Record<string, string>>({});

const INITIAL_TEXT_SIZE = { 24: '3xs', 32: '2xs', 48: 'md', 64: 'xl', 128: '3xl' } as const;
const GIVE_UP_ON_UPLOAD_AFTER_MS = 5000;

export function avatarSource(address: string, uploads: Record<string, string>): string | undefined {
  if (CUSTOM_AVATAR_ID.test(address)) return uploads[address];
  return address ? blockie(address).url : undefined;
}

export const isBlockie = (address: string): boolean => address !== '' && !CUSTOM_AVATAR_ID.test(address);

export function BlockieImage({ address, size }: { address: string; size: number }): React.ReactElement {
  const { background, color, spot, colorCells, spotCells } = blockie(address);
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden style={{ display: 'block' }}>
      <path fill={background} d="M0 0h8v8H0z" />
      <path fill={color} d={colorCells} />
      <path fill={spot} d={spotCells} />
    </svg>
  );
}

export const Avatar = memo(function Avatar({ address, name, color, size }: AvatarProps): React.ReactElement {
  const palette = useKitPalette();
  const uploads = useContext(AvatarImagesContext);
  const source = avatarSource(address, uploads);
  const [settled, setSettled] = useState<{ source: string; loaded: boolean } | null>(null);
  const [missingUpload, setMissingUpload] = useState<string | null>(null);
  const outcome = settled !== null && settled.source === source ? settled.loaded : null;
  const failed = address === '' || outcome === false || (source === undefined && missingUpload === address);

  useEffect(() => {
    if (source !== undefined) return;
    const timer = setTimeout(() => {
      setMissingUpload(address);
    }, GIVE_UP_ON_UPLOAD_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [address, source]);

  return (
    <div
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 999,
        overflow: 'hidden',
        backgroundColor: failed ? color : palette.border,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {failed ? (
        <Text
          text={(name.trim()[0] ?? 'G').toUpperCase()}
          size={INITIAL_TEXT_SIZE[size]}
          fontWeight="semibold"
          color={readableForeground(color)}
        />
      ) : isBlockie(address) ? (
        <BlockieImage address={address} size={size} />
      ) : source === undefined ? null : (
        <img
          src={source}
          alt=""
          width={size}
          height={size}
          draggable={false}
          onLoad={() => {
            setSettled({ source, loaded: true });
          }}
          onError={() => {
            setSettled({ source, loaded: false });
          }}
          style={{ display: 'block', objectFit: 'cover', opacity: outcome === true ? 1 : 0 }}
        />
      )}
    </div>
  );
});
