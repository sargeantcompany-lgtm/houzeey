import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { Button, ErrorText } from '@/components/Form';
import { Icon } from '@/components/Icon';
import { api, type IdentityCheck } from '@/lib/api';
import { appendFile, pickPhotos, takePhoto, type Photo } from '@/lib/media';
import { colors, radius, serif } from '@/lib/theme';

const DOCS = [
  { value: 'drivers_licence', label: 'Driver’s licence' },
  { value: 'passport', label: 'Passport' },
  { value: 'proof_of_age', label: 'Proof of age / photo card' },
];

const inReview = (s: IdentityCheck | null) => s?.method === 'didit' && s.status === 'pending' && /review/i.test(s.provider_status || '');
const unfinishedQuick = (s: IdentityCheck | null) => s?.method === 'didit' && s.status === 'pending' && !inReview(s);

function PhotoSlot({ title, hint, photo, onCamera, onLibrary, onClear }: {
  title: string; hint: string; photo: Photo | null; onCamera: () => void; onLibrary?: () => void; onClear: () => void;
}) {
  return (
    <View style={styles.slot}>
      <Text style={styles.slotTitle}>{title}</Text>
      <Text style={styles.slotHint}>{hint}</Text>
      {photo ? (
        <View>
          <Image source={{ uri: photo.uri }} style={styles.preview} contentFit="cover" />
          <Pressable style={styles.clear} onPress={onClear} accessibilityLabel={`Remove ${title}`}>
            <Icon name="close" size={16} color={colors.white} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.slotButtons}>
          <View style={{ flex: 1 }}><Button title="Take photo" onPress={onCamera} /></View>
          {onLibrary && <View style={{ flex: 1 }}><Button title="Choose photo" variant="outline" onPress={onLibrary} /></View>}
        </View>
      )}
    </View>
  );
}

function UploadForm({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [docType, setDocType] = useState('drivers_licence');
  const [doc, setDoc] = useState<Photo | null>(null);
  const [selfie, setSelfie] = useState<Photo | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!doc) return setError('Add a photo of your ID.');
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('document_type', docType);
      await appendFile(form, 'document', doc);
      if (selfie) await appendFile(form, 'selfie', selfie);
      await api.identity.submit(form);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Pressable onPress={onBack} accessibilityRole="button"><Text style={styles.back}>← Back to both options</Text></Pressable>
      <Text style={styles.h1}>Upload your ID</Text>
      <Text style={styles.text}>The Houzeey team reviews it, usually within 1–2 business days. Your ID is stored securely and only seen by our team.</Text>

      <Text style={styles.label}>Type of ID</Text>
      <View style={styles.chips}>
        {DOCS.map(d => (
          <Pressable key={d.value} onPress={() => setDocType(d.value)} style={[styles.chip, docType === d.value && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: docType === d.value }}>
            <Text style={[styles.chipText, docType === d.value && { color: colors.white }]}>{d.label}</Text>
          </Pressable>
        ))}
      </View>

      <PhotoSlot
        title="Photo of your ID"
        hint="The whole card in frame, in good light, with all text readable."
        photo={doc}
        onCamera={async () => setDoc((await takePhoto()) ?? doc)}
        onLibrary={async () => setDoc((await pickPhotos(1))[0] ?? doc)}
        onClear={() => setDoc(null)}
      />
      <PhotoSlot
        title="Selfie (recommended)"
        hint="A clear photo of your face so we can match it to your ID."
        photo={selfie}
        onCamera={async () => setSelfie((await takePhoto(true)) ?? selfie)}
        onClear={() => setSelfie(null)}
      />

      <ErrorText>{error}</ErrorText>
      <Button title="Submit for checking" onPress={submit} loading={busy} disabled={!doc} />
    </ScrollView>
  );
}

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
  const [status, setStatus] = useState<IdentityCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'choose' | 'upload' | 'submitted' | 'checking' | 'still'>('choose');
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

  if (view === 'upload') return <UploadForm onBack={() => setView('choose')} onDone={() => setView('submitted')} />;
  if (view === 'submitted') {
    return <Message icon="check" title="Thanks, we’ve got it" text="We’ll check your ID within 1–2 business days. You can list your home as soon as it’s approved."><Button title="Done" onPress={() => router.back()} /></Message>;
  }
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
        <Button title="See both options" variant="outline" onPress={() => setView('choose')} />
      </Message>
    );
  }

  if (status?.status === 'approved') {
    return <Message icon="check" title="Your ID is verified" text="You can now list your home on Houzeey."><Button title="List my home" onPress={() => router.replace('/sell/new')} /></Message>;
  }
  if (status?.status === 'pending' && status.method !== 'didit') {
    return <Message icon="person" title="We’re checking your ID" text="This usually takes 1–2 business days. You can list your home as soon as it’s approved."><Button title="Done" onPress={() => router.back()} /></Message>;
  }
  if (inReview(status)) {
    return <Message icon="person" title="Being reviewed" text="Your quick ID check needs a closer look by our verification partner. We’ll email you as soon as it’s done."><Button title="Done" onPress={() => router.back()} /></Message>;
  }

  const declined = status?.status === 'rejected';
  return (
    <>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Text style={styles.h1}>Verify your ID</Text>
        <Text style={styles.text}>Every seller verifies their identity before listing, so buyers know homes on Houzeey are real.</Text>

        {declined && (
          <View style={[styles.note, styles.noteBad]}>
            <Text style={styles.noteTitle}>{status?.method === 'didit' ? 'We couldn’t verify your ID' : 'Your documents weren’t accepted'}</Text>
            <Text style={styles.noteText}>{status?.notes ? `${status.notes} ` : ''}Try again, or choose the other option below.</Text>
          </View>
        )}
        {unfinishedQuick(status) && (
          <View style={styles.note}>
            <Text style={styles.noteTitle}>Quick ID check not finished</Text>
            <Text style={styles.noteText}>Pick up where you left off, or upload your ID for us to review.</Text>
          </View>
        )}

        <View style={[styles.choice, styles.choiceQuick]}>
          <Text style={styles.choiceTitle}>Quick ID check</Text>
          <Text style={styles.text}>Scan your ID and a selfie (about 2 minutes)</Text>
          <ErrorText>{error}</ErrorText>
          <Button title={unfinishedQuick(status) ? 'Continue quick check' : 'Start quick check'} onPress={startQuick} loading={starting} />
          <Text style={styles.consent}>Your ID is checked by our verification partner, Didit, against Australian government records.</Text>
        </View>

        <View style={styles.choice}>
          <Text style={styles.choiceTitle}>Houzeey’s own check</Text>
          <Text style={styles.text}>Upload your ID for Houzeey to review</Text>
          <Button title="Upload my ID" variant="outline" onPress={() => setView('upload')} />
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
  back: { color: colors.brand, fontSize: 15, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  slot: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 14, gap: 8 },
  slotTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  slotHint: { fontSize: 13.5, color: colors.muted },
  slotButtons: { flexDirection: 'row', gap: 10 },
  preview: { width: '100%', height: 190, borderRadius: radius.md },
  clear: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 16, padding: 7 },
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
