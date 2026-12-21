import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, ErrorText } from '@/components/Form';
import { WatchedVideo } from '@/components/WatchedVideo';
import { api, SITE_URL, type Inspection, type ListingDetail, type Slot } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { buyerLine, fullAddress, whenText } from '@/lib/format';
import { useRequireLogin } from '@/lib/useRequireLogin';
import { colors, radius } from '@/lib/theme';

const STATUS: Record<string, string> = { requested: 'Waiting for the owner', confirmed: 'Confirmed', declined: 'Declined' };

// The next 14 days, and times from 8am to 6pm, for a buyer to suggest an inspection time.
function upcomingDays() {
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i + 1);
    return d;
  });
}
const TIMES = Array.from({ length: 21 }, (_, i) => [8 + Math.floor(i / 2), i % 2 ? 30 : 0] as const);
const timeLabel = ([h, m]: readonly [number, number]) => `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`;

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Text style={[styles.chipText, on && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

function Answers({ answers }: { answers?: { q: string; a: string }[] | null }) {
  if (!answers?.length) return null;
  return <View style={{ gap: 4 }}>{answers.map((x, i) => <Text key={i} style={styles.answer}><Text style={{ fontWeight: '700' }}>{x.q} </Text>{x.a}</Text>)}</View>;
}

// Owner: confirm or decline requests. Times and questions are set on the website.
function OwnerView({ listing }: { listing: ListingDetail }) {
  const [requests, setRequests] = useState<Inspection[] | null>(null);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => api.inspections.forListing(listing.id).then(r => { setRequests(r); setNow(Date.now()); }).catch(e => setError(e.message)), [listing.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    setError('');
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }

  if (!requests) return <ActivityIndicator color={colors.brand} />;
  const waiting = requests.filter(r => r.status === 'requested');
  const confirmed = requests.filter(r => r.status === 'confirmed' && new Date(r.datetime).getTime() > now - 3 * 3600000);
  return (
    <View style={{ gap: 14 }}>
      <ErrorText>{error}</ErrorText>
      <Text style={styles.h2}>Requests{waiting.length ? ` (${waiting.length})` : ''}</Text>
      {waiting.length === 0 && <Text style={styles.muted}>No requests waiting. Buyers who have registered their interest can request a time.</Text>}
      {waiting.map(r => (
        <View key={r.id} style={styles.card}>
          <Text style={styles.name}>{r.booker_name}</Text>
          <Text style={styles.when}>{whenText(r.datetime)}{!r.slot_id ? ' · suggested by the buyer' : ''}</Text>
          {!!buyerLine(r) && <Text style={styles.muted}>{buyerLine(r)}</Text>}
          <Answers answers={r.answers} />
          {!!r.notes && <Text style={styles.note}>“{r.notes}”</Text>}
          <View style={styles.row}>
            <View style={{ flex: 1 }}><Button title="Confirm" onPress={() => act(r.id, () => api.inspections.confirm(r.id))} disabled={!!busy} /></View>
            <View style={{ flex: 1 }}><Button title="Decline" variant="outline" onPress={() => act(r.id, () => api.inspections.decline(r.id))} disabled={!!busy} /></View>
          </View>
        </View>
      ))}
      <Text style={styles.h2}>Confirmed</Text>
      {confirmed.length === 0 && <Text style={styles.muted}>None yet.</Text>}
      {confirmed.map(r => (
        <View key={r.id} style={styles.card}>
          <Text style={styles.name}>{r.booker_name}</Text>
          <Text style={styles.when}>{whenText(r.datetime)}</Text>
          {!!buyerLine(r) && <Text style={styles.muted}>{buyerLine(r)}</Text>}
          <Pressable disabled={!!busy} onPress={async () => {
            if (await confirmAction(`Cancel ${r.booker_name}'s inspection?`, 'They’ll be told.', 'Cancel inspection', true)) act(r.id, () => api.inspections.cancel(r.id));
          }}>
            <Text style={styles.danger}>Cancel</Text>
          </Pressable>
        </View>
      ))}
      <Button title="Add times and your questions (website)" variant="outline" onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/inspections/${listing.id}`)} />
    </View>
  );
}

function BuyerView({ listing, reload }: { listing: ListingDetail; reload: () => void }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [mine, setMine] = useState<Inspection[] | null>(null);
  const [choice, setChoice] = useState<string>('');
  const [day, setDay] = useState<number | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [days] = useState(upcomingDays);
  const [now, setNow] = useState(0);

  const load = useCallback(() => {
    api.inspections.slots(listing.id).then(setSlots).catch(() => {});
    api.inspections.mine().then(list => { setMine(list.filter(i => i.listing_id === listing.id)); setNow(Date.now()); }).catch(e => setError(e.message));
  }, [listing.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const mustWatch = !!(listing.video && !listing.video_watched);
  const registered = !!listing.interested;
  const active = (mine || []).find(i => ['requested', 'confirmed'].includes(i.status) && new Date(i.datetime).getTime() > now);

  async function submit() {
    setError('');
    if (!choice) return setError('Choose a time, or suggest your own.');
    let when = '';
    if (choice === 'suggest') {
      if (day === null || time === null) return setError('Choose the day and time you’d like to suggest.');
      const d = new Date(days[day]);
      d.setHours(TIMES[time][0], TIMES[time][1], 0, 0);
      when = d.toISOString();
    }
    setSending(true);
    try {
      if (choice === 'suggest') await api.inspections.request(listing.id, when, notes.trim());
      else await api.inspections.book(choice, notes.trim());
      setDone('Request sent. You’ll get an email when the owner confirms.');
      setChoice(''); setNotes('');
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  async function cancel(i: Inspection) {
    const confirmed = i.status === 'confirmed';
    if (!(await confirmAction(confirmed ? 'Cancel this inspection?' : 'Withdraw this request?', confirmed ? 'The owner will be told.' : undefined, confirmed ? 'Cancel inspection' : 'Withdraw', true))) return;
    api.inspections.cancel(i.id).then(load).catch(e => setError(e.message));
  }

  if (!mine) return <ActivityIndicator color={colors.brand} />;
  return (
    <View style={{ gap: 14 }}>
      {!!done && <Text style={styles.success}>{done}</Text>}
      {mine.length > 0 && <>
        <Text style={styles.h2}>Your requests</Text>
        {mine.map(i => (
          <View key={i.id} style={[styles.card, styles.row, { alignItems: 'center' }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.when}>{whenText(i.datetime)}</Text>
              <Text style={[styles.status, i.status === 'confirmed' && { color: colors.success }, i.status === 'declined' && { color: '#dc2626' }]}>{STATUS[i.status] || i.status}</Text>
            </View>
            {i.status !== 'declined' && <Pressable onPress={() => cancel(i)} hitSlop={8}><Text style={styles.danger}>{i.status === 'confirmed' ? 'Cancel' : 'Withdraw'}</Text></Pressable>}
          </View>
        ))}
      </>}

      {!active && listing.status === 'active' && <>
        <Text style={styles.h2}>Request an inspection</Text>
        <View style={[styles.step, !mustWatch && styles.stepDone]}>
          <Text style={styles.stepTitle}>1. Watch the video tour</Text>
          {!listing.video ? <Text style={styles.muted}>This home doesn’t have a video tour, so you can skip this step.</Text>
            : mustWatch ? <>
              <Text style={styles.muted}>The owner asks every buyer to watch the video first. The rest opens once you’ve watched it.</Text>
              <View style={styles.video}><WatchedVideo url={listing.video.url} listingId={listing.id} track onWatched={reload} /></View>
            </> : <Text style={styles.muted}>✓ Watched</Text>}
        </View>
        <View style={[styles.step, registered && styles.stepDone]}>
          <Text style={styles.stepTitle}>2. Register your interest</Text>
          {registered ? <Text style={styles.muted}>✓ Registered. The owner has your answers and knows your ID is verified.</Text> : <>
            <Text style={styles.muted}>Verify your ID if you haven’t yet, then answer the buyer questions and the owner’s questions. It’s not an offer.</Text>
            <Button title="Register your interest" variant="outline" onPress={() => router.push(`/interest/${listing.id}` as Href)} />
          </>}
        </View>
        <View style={[styles.step, (mustWatch || !registered) && { opacity: 0.45 }]} pointerEvents={mustWatch || !registered ? 'none' : 'auto'}>
          <Text style={styles.stepTitle}>3. Choose a time</Text>
          <View style={styles.chips}>
            {slots.map(s => <Chip key={s.id} label={whenText(s.datetime)} on={choice === s.id} onPress={() => setChoice(s.id)} />)}
            <Chip label={slots.length ? 'Suggest another time' : 'Suggest a time'} on={choice === 'suggest'} onPress={() => setChoice('suggest')} />
          </View>
          {choice === 'suggest' && <>
            <Text style={styles.label}>Day</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {days.map((d, i) => <Chip key={i} label={d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })} on={day === i} onPress={() => setDay(i)} />)}
            </ScrollView>
            <Text style={styles.label}>Time</Text>
            <View style={styles.chips}>{TIMES.map((t, i) => <Chip key={i} label={timeLabel(t)} on={time === i} onPress={() => setTime(i)} />)}</View>
          </>}
          <Text style={styles.label}>Message to the owner (optional)</Text>
          <TextInput accessibilityLabel="Message to the owner (optional)" style={styles.input} multiline maxLength={500} value={notes} onChangeText={setNotes} />
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title={mustWatch ? 'Watch the video first' : !registered ? 'Register your interest first' : 'Request inspection'} onPress={submit} loading={sending} disabled={mustWatch || !registered} />
        <Text style={styles.muted}>Nothing is booked until the owner confirms. We’ll email you either way.</Text>
      </>}
      {!!error && !!active && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

export default function InspectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const requireLogin = useRequireLogin();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { api.listing(id).then(setListing).catch(e => setError(e.message)); }, [id]);
  useFocusEffect(useCallback(() => { requireLogin(load); }, [load, requireLogin]));

  if (!listing) return error ? <View style={styles.pad}><ErrorText>{error}</ErrorText></View> : <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;
  return (
    <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>{fullAddress(listing)}</Text>
      {user?.id === listing.user_id ? <OwnerView listing={listing} /> : <BuyerView listing={listing} reload={load} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 18, gap: 14, paddingBottom: 50 },
  h2: { fontSize: 18, fontWeight: '700', color: colors.ink, marginTop: 4 },
  muted: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink, marginTop: 4 },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 14, gap: 6 },
  row: { flexDirection: 'row', gap: 10 },
  name: { fontSize: 16, fontWeight: '700', color: colors.ink },
  when: { fontSize: 15, fontWeight: '600', color: colors.ink },
  status: { fontSize: 13, fontWeight: '700', color: colors.muted },
  note: { fontSize: 14, fontStyle: 'italic', color: colors.ink },
  answer: { fontSize: 13.5, color: colors.ink },
  danger: { color: '#dc2626', fontWeight: '700', fontSize: 15 },
  success: { color: colors.success, backgroundColor: '#ecfdf5', borderRadius: radius.sm, padding: 10, overflow: 'hidden', fontSize: 14 },
  step: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 14, gap: 8 },
  stepDone: { backgroundColor: colors.bgAlt },
  stepTitle: { fontSize: 15.5, fontWeight: '700', color: colors.ink },
  video: { width: '100%', aspectRatio: 9 / 12, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.black },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, minHeight: 70, fontSize: 16, color: colors.ink, textAlignVertical: 'top' },
});
