import { router, useLocalSearchParams, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Choice, ErrorText } from '@/components/Form';
import { ApiError, api, type ListingDetail, type User } from '@/lib/api';
import { fullAddress } from '@/lib/format';
import { colors, radius, serif } from '@/lib/theme';

type Finance = 'cash' | 'pre_approved' | 'arranging';
type Settle = '30' | '60' | '90';
type SellFirst = 'false' | 'true';

// "Register your interest": a verified ID (Didit), the 3 standard buyer questions and the
// owner's own questions. It is not an offer. Same rules as the website.
export default function RegisterInterestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [finance, setFinance] = useState<Finance | ''>('');
  const [settle, setSettle] = useState<Settle | ''>('');
  const [sellFirst, setSellFirst] = useState<SellFirst | ''>('');
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  // Reload when coming back from the ID check.
  useFocusEffect(useCallback(() => {
    Promise.all([api.listing(id), api.auth.me()]).then(([l, u]) => {
      setListing(l);
      setMe(u);
      setAnswers(a => (a.length ? a : (l.inspection_questions || []).map(() => '')));
      setFinance(f => f || (u.buyer_finance as Finance) || '');
      setSettle(s => s || (u.buyer_settle as Settle) || '');
      setSellFirst(v => v || (u.buyer_sell_first == null ? '' : (String(u.buyer_sell_first) as SellFirst)));
    }).catch(e => setError(e.message));
  }, [id]));

  async function submit() {
    setError('');
    if (!finance || !settle || !sellFirst) return setError('Answer the three buyer questions.');
    if (answers.some(a => !a.trim())) return setError('Answer each of the owner’s questions.');
    setSending(true);
    try {
      await api.interest.register(id, { buyer_finance: finance, buyer_settle: settle, buyer_sell_first: sellFirst, answers: answers.map(a => a.trim()) });
      router.back();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'verify_id') setMe(m => (m ? { ...m, verified: false } : m));
      setError((e as Error).message);
      setSending(false);
    }
  }

  if (!listing || !me) {
    return error ? <View style={styles.pad}><ErrorText>{error}</ErrorText></View> : <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;
  }

  if (!me.verified) {
    return (
      <ScrollView contentContainerStyle={styles.pad}>
        <Text style={styles.h1}>First, verify your ID</Text>
        <Text style={styles.text}>Every buyer verifies their ID before registering interest, so owners know who they’re dealing with. It takes about 2 minutes: scan your ID and take a selfie.</Text>
        <Text style={styles.muted}>Your ID is checked by our verification partner, Didit.</Text>
        <Button title="Verify my ID" onPress={() => router.push('/verify-identity' as Href)} />
        <Text style={styles.muted}>Come back here when you’re done.</Text>
      </ScrollView>
    );
  }

  const questions = listing.inspection_questions || [];
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Text style={styles.muted}>{fullAddress(listing)}</Text>
        <Text style={styles.h2}>About you</Text>
        <Text style={styles.muted}>The owner sees these answers. They’re saved to your profile for next time.</Text>
        <Choice label="Is your finance approved?" value={finance} onChange={setFinance}
          options={[['cash', 'Cash buyer'], ['pre_approved', 'Yes, pre-approved'], ['arranging', 'Still arranging']]} />
        <Choice label="When could you settle?" value={settle} onChange={setSettle}
          options={[['30', '30 days'], ['60', '60 days'], ['90', '90 days or more']]} />
        <Choice label="Would your offer be subject to selling your own home?" value={sellFirst} onChange={setSellFirst}
          options={[['false', 'No'], ['true', 'Yes']]} />

        {questions.length > 0 && <Text style={styles.h2}>The owner’s questions</Text>}
        {questions.map((q, i) => (
          <View key={i} style={{ gap: 6 }}>
            <Text style={styles.label}>{q}</Text>
            <TextInput style={styles.input} multiline maxLength={500} value={answers[i] || ''} accessibilityLabel={q}
              onChangeText={t => setAnswers(list => list.map((x, j) => (j === i ? t : x)))} />
          </View>
        ))}

        <View style={styles.note}>
          <Text style={styles.noteText}><Text style={{ fontWeight: '700' }}>Registering interest is not an offer.</Text> It tells the owner you’re a serious buyer, so they can message you or invite you to an inspection or live open home. You can make an offer later.</Text>
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title="Register my interest" onPress={submit} loading={sending} />
        <Text style={styles.muted}>The owner sees your name, your answers and that your ID is verified. Your email and phone stay private.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 20, gap: 14, paddingBottom: 40 },
  h1: { fontFamily: serif, fontSize: 24, color: colors.ink },
  h2: { fontSize: 18, fontWeight: '700', color: colors.ink, marginTop: 6 },
  text: { fontSize: 15.5, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, minHeight: 70, fontSize: 16, color: colors.ink, textAlignVertical: 'top' },
  note: { backgroundColor: colors.brandSoft, borderRadius: radius.md, padding: 14 },
  noteText: { fontSize: 14, lineHeight: 20, color: colors.brandDeep },
});
