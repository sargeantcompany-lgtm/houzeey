import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';

import { api } from '@/lib/api';

// A listing's video tour. When a signed-in buyer has watched 80% of it, Houzeey records it
// (owners can ask buyers to watch the tour before they request an inspection).
export function WatchedVideo({ url, listingId, track, onWatched, loop = false }: {
  url: string; listingId: string; track: boolean; onWatched?: () => void; loop?: boolean;
}) {
  const sent = useRef(false);
  const player = useVideoPlayer(url, p => {
    p.loop = loop;
    p.timeUpdateEventInterval = 1;
  });

  useEffect(() => {
    if (!track) return;
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      const duration = player.duration;
      if (sent.current || !duration || currentTime / duration < 0.8) return;
      sent.current = true;
      api.interest.watched(listingId).then(() => onWatched?.()).catch(() => { sent.current = false; });
    });
    return () => sub.remove();
  }, [player, track, listingId, onWatched]);

  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls fullscreenOptions={{ enable: true }} />;
}
