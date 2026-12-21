import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { SITE_URL } from '@/lib/api';
import { colors, radius } from '@/lib/theme';

const VIDEO = `${SITE_URL}/videos/how-it-works.mp4`;
const POSTER = `${SITE_URL}/videos/how-it-works.jpg`;

// Houzeey's 1-minute "How it works" video. Shows a cover picture; nothing downloads until it's tapped.
export function HowItWorksVideo() {
  const [playing, setPlaying] = useState(false);
  return (
    <View style={styles.wrap}>
      <View style={styles.frame}>
        {playing ? <Player /> : (
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPlaying(true)} accessibilityRole="button" accessibilityLabel="Play the 1-minute How Houzeey works video">
            <Image source={{ uri: POSTER }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={styles.play}><Icon name="play" size={30} color={colors.white} /></View>
          </Pressable>
        )}
      </View>
      <Text style={styles.caption}>How Houzeey works · 1 min</Text>
    </View>
  );
}

function Player() {
  const player = useVideoPlayer(VIDEO, p => { p.play(); });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls fullscreenOptions={{ enable: true }} />;
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', marginVertical: 12, gap: 6 },
  frame: { width: 220, aspectRatio: 9 / 16, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#0f2a33' },
  play: { position: 'absolute', alignSelf: 'center', top: '42%', width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  caption: { fontSize: 13, color: colors.muted },
});
