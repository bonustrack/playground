import { Text } from '@stage-labs/kit/react-native/text';
import { useKitPalette } from '@stage-labs/kit/react-native/theme-context';
import { readableForeground } from '@stage-labs/kit/tokens';
import { createContext, useContext, useEffect, useState } from 'react';
import { CUSTOM_AVATAR_ID } from '../board';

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

export function avatarSource(address: string, uploads: Record<string, string>, size: number): string | undefined {
  if (CUSTOM_AVATAR_ID.test(address)) return uploads[address];
  return address ? `https://cdn.stamp.fyi/avatar/eth:${address}?s=${size * 2}` : undefined;
}

export function Avatar({ address, name, color, size }: AvatarProps): React.ReactElement {
  const palette = useKitPalette();
  const uploads = useContext(AvatarImagesContext);
  const source = avatarSource(address, uploads, size);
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
}
