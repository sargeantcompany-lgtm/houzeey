import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Check, ErrorText } from '@/components/Form';
import { api, type ListingDetail } from '@/lib/api';
import { fullAddress } from '@/lib/format';
import { colors, radius } from '@/lib/theme';

const TOPICS = ['Inspect the property', 'Know more about the price', 'Get the contract of sale'];

// Message the owner about a home. The conversation then continues under Messages.
export default function ContactOwnerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => { api.listing(id).then(setListing).catch(e => setError(e.message)); }, [id]);

  async function send() {
    if (!listing) return;
    const body = [topics.length ? `I'd like to: ${topics.join(', ')}.` : '', message.trim()].filter(Boolean).join('\n\n');
    if (!body) return setError('Write a message to the owner.');
    setSending(true);
    setError('');
    try {
      const r = await api.startConversation(listing.id, listing.user_id, body);
      router.replace({ pathname: '/messages/[id]', params: { id: r.conversation_id, name: listing.seller_name, home: listing.title, other: listing.user_id } } as unknown as Href);
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  }

  if (!listing) return error ? <View style={styles.pad}><ErrorText>{error}</ErrorText></View> : <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Text style={styles.muted}>{fullAddress(listing)}</Text>
        <View>
          <Text style={styles.label}>I’d like to</Text>
          {TOPICS.map(t => (
            <Check key={t} label={t} value={topics.includes(t)} onChange={on => setTopics(list => (on ? [...list, t] : list.filter(x => x !== t)))} />
          ))}
        </View>
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Message</Text>
          <TextInput accessibilityLabel="Message" style={styles.input} multiline maxLength={2000} value={message} onChangeText={setMessage}
            placeholder="Hi, I'm interested in this home…" placeholderTextColor={colors.muted} />
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title="Send message" onPress={send} loading={sending} />
        <Text style={styles.muted}>Messages stay inside Houzeey. Your email and phone aren’t shared.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 20, gap: 16, paddingBottom: 40 },
  muted: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink, marginBottom: 2 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, minHeight: 110, fontSize: 16, color: colors.ink, textAlignVertical: 'top' },
});
