import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { Button, ErrorText } from '@/components/Form';
import { Icon } from '@/components/Icon';
import { api, type IdentityCheck } from '@/lib/api';
import { colors, radius, serif } from '@/lib/theme';
import { useGoBackOrHome } from '@/lib/nav';

const inReview = (s: IdentityCheck | null) => s?.method === 'didit' && s.status === 'pending' && /review/i.test(s.provider_status || '');
const unfinishedQuick = (s: IdentityCheck | null) => s?.method === 'didit' && s.status === 'pending' && !inReview(s);

function Message({ icon, title, text, children }: { icon: 'check' | 'person'; title: string; text: string; children?: React.ReactNode }) {
  return (
    <View style={styles.done}>
      <Icon name={icon} size={48} color={colors.brand} />
      <Text style={[styles.h1, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[styles.text, { textAlign: 'center' }]}>{text}</Text>
      <View style={{ alignSelf: 'stretch', gap: 10 }}>{children}</View>
    </View>
  );
}

export default function VerifyIdentityScreen() {
  const goBackOrHome = useGoBackOrHome();
  const [status, setStatus] = useState<IdentityCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'choose' | 'checking' | 'still'>('choose');
  const [session, setSession] = useState<{ url: string; callback: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const stopRef = useRef(false);

  useEffect(() => {
    api.identity.me().then(setStatus).catch(() => setStatus(null)).finally(() => setLoading(false));
    return () => { stopRef.current = true; };
  }, []);

  // Ask our server (which asks Didit) until there's an answer. Didit's return link is only a hint.
  const poll = useCallback(async (tries = 20) => {
    stopRef.current = false;
    setView('checking');
    for (let i = 0; i < tries; i++) {
      const s = await api.idCheck.status().catch(() => null);
      if (stopRef.current) return;
      if (s && (s.status !== 'pending' || inReview(s))) { setStatus(s); setView('choose'); return; }
      if (i === tries - 1) { setStatus(s); setView(tries === 1 ? 'choose' : 'still'); return; }
      await new Promise(r => setTimeout(r, 3000));
    }
  }, []);

  async function startQuick() {
    setError('');
    setStarting(true);
    try {
      // Didit uses the camera inside the page, so ask for it first.
      await ImagePicker.requestCameraPermissionsAsync();
      const s = await api.idCheck.start();
      setSession({ url: s.url, callback: s.callback });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  // The person reached our return page: close Didit and wait for the result.
  function finished() {
    setSession(null);
    poll();
  }

  // They closed Didit before finishing: check once, then show where they're up to.
  function closedEarly() {
    setSession(null);
    poll(1);
  }

  if (loading) return <View style={styles.done}><ActivityIndicator color={colors.brand} /></View>;

  if (view === 'checking') {
    return (
      <View style={styles.done} accessibilityLiveRegion="polite">
        <ActivityIndicator size="large" color={colors.brand} />
        <Text style={styles.h1}>Checking…</Text>
        <Text style={styles.text}>This usually takes a few seconds.</Text>
      </View>
    );
  }
  if (view === 'still') {
    return (
      <Message icon="person" title="Still checking" text="Your check hasn’t come back yet. We’ll email you when it does, or you can check again now.">
        <Button title="Check again" onPress={() => poll()} />
        <Button title="Back" variant="outline" onPress={() => setView('choose')} />
      </Message>
    );
  }

  if (status?.status === 'approved') {
    return <Message icon="check" title="Your ID is verified" text="You can now list your home, register interest in homes and request inspections."><Button title="List my home" onPress={() => router.replace('/sell/new')} /><Button title="Done" variant="outline" onPress={() => goBackOrHome()} /></Message>;
  }
  if (inReview(status)) {
    return <Message icon="person" title="Being reviewed" text="Your quick ID check needs a closer look by our verification partner. We’ll email you as soon as it’s done."><Button title="Done" onPress={() => goBackOrHome()} /></Message>;
  }

  const declined = status?.method === 'didit' && status.status === 'rejected';
  // Houzeey's own upload check has closed; anyone still waiting on it uses the quick check.
  const oldUpload = !!status && status.method !== 'didit';
  return (
    <>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Text style={styles.h1}>Verify your ID</Text>
        <Text style={styles.text}>Everyone verifies their ID before selling or registering interest, so homes and buyers on Houzeey are real.</Text>

        {declined && (
          <View style={[styles.note, styles.noteBad]}>
            <Text style={styles.noteTitle}>We couldn’t verify your ID</Text>
            <Text style={styles.noteText}>{status?.notes ? `${status.notes} ` : ''}You can try again. Have your passport or driver’s licence ready, in good light.</Text>
          </View>
        )}
        {unfinishedQuick(status) && (
          <View style={styles.note}>
            <Text style={styles.noteTitle}>ID check not finished</Text>
            <Text style={styles.noteText}>Pick up where you left off.</Text>
          </View>
        )}
        {oldUpload && (
          <View style={styles.note}>
            <Text style={styles.noteTitle}>Please use the quick ID check</Text>
            <Text style={styles.noteText}>Houzeey no longer reviews uploaded IDs. The quick check takes about 2 minutes.</Text>
          </View>
        )}

        <View style={[styles.choice, styles.choiceQuick]}>
          <Text style={styles.choiceTitle}>Quick ID check</Text>
          <Text style={styles.text}>Scan your passport or driver’s licence and take a selfie (about 2 minutes).</Text>
          <ErrorText>{error}</ErrorText>
          <Button title={unfinishedQuick(status) ? 'Continue quick check' : 'Start quick check'} onPress={startQuick} loading={starting} />
          <Text style={styles.consent}>Your ID is checked by our verification partner, Didit, against Australian government records. Houzeey keeps only the result, never your ID documents.</Text>
        </View>

      </ScrollView>

      <Modal visible={!!session} animationType="slide" presentationStyle="fullScreen" onRequestClose={closedEarly}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.white }}>
          <View style={styles.webBar}>
            <Text style={styles.webTitle}>Quick ID check</Text>
            <Pressable onPress={closedEarly} accessibilityRole="button" accessibilityLabel="Close the ID check" hitSlop={10}>
              <Icon name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>
          {session && (
            <WebView
              source={{ uri: session.url }}
              style={{ flex: 1 }}
              // Didit needs the camera inside the page.
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              mediaCapturePermissionGrantType="grant"
              javaScriptEnabled
              domStorageEnabled
              startInLoadingState
              onShouldStartLoadWithRequest={req => {
                if (req.url.startsWith(session.callback)) { finished(); return false; }
                return true;
              }}
            />
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 14, paddingBottom: 60 },
  h1: { fontFamily: serif, fontSize: 26, color: colors.ink },
  text: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  choice: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.lg, padding: 16, gap: 10 },
  choiceQuick: { borderColor: colors.brand },
  choiceTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  consent: { fontSize: 12.5, color: colors.muted, lineHeight: 18 },
  note: { borderRadius: radius.md, padding: 14, gap: 4, backgroundColor: colors.brandSoft },
  noteBad: { backgroundColor: '#fdecec' },
  noteTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  noteText: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  webBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line },
  webTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
});
