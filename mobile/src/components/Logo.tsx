import { Image } from 'expo-image';

const RATIO = 1547 / 391;

// The full Houzeey logo (house and word), same artwork as the website.
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Image
      source={require('@/assets/images/logo.png')}
      style={{ width: size * RATIO, height: size }}
      contentFit="contain"
      accessibilityRole="header"
      accessibilityLabel="Houzeey"
    />
  );
}
