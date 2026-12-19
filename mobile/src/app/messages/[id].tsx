import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorText } from '@/components/Form';
import { api, type ChatMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { colors, radius } from '@/lib/theme';

const POLL_MS = 5000;

// One conversation. New messages are checked every 5 seconds while the screen is open.
export default function ChatScreen() {
  const { id, name, home } = useLocalSearchParams<{ id: string; name?: string; home?: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const load = useCallback(() => api.conversations.messages(id).then(m => { setMessages(m); setError(''); }).catch(e => setError(e.message)), [id]);
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      const m = await api.conversations.send(id, text);
      setMessages(list => [...(list || []), m]);
      setDraft('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen options={{ title: name || 'Messages' }} />
      {!!home && <Text style={styles.home} numberOfLines={1}>{home}</Text>}
      {messages === null ? <ActivityIndicator style={{ flex: 1 }} color={colors.brand} /> : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={m => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={styles.muted}>No messages yet.</Text>}
          renderItem={({ item: m }) => {
            const mine = m.sender_id === user?.id;
            return (
              <View style={[styles.msg, mine ? styles.mine : styles.theirs]}>
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={[styles.text, mine && { color: colors.white }]}>{m.content}</Text>
                </View>
                <Text style={styles.time}>{timeAgo(m.created_at, true)}</Text>
              </View>
            );
          }}
        />
      )}
      <ErrorText>{error}</ErrorText>
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput style={styles.input} value={draft} onChangeText={setDraft} placeholder="Type a message. Your email and phone stay private." placeholderTextColor={colors.muted} multiline maxLength={2000} accessibilityLabel="Message" />
        <Pressable onPress={send} disabled={sending || !draft.trim()} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.send, (sending || !draft.trim()) && { opacity: 0.4 }]}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  home: { fontSize: 13, color: colors.brand, textAlign: 'center', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  list: { padding: 14, gap: 8 },
  muted: { color: colors.muted, textAlign: 'center', marginTop: 30 },
  msg: { maxWidth: '80%', gap: 2 },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  bubble: { borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 9 },
  bubbleMine: { backgroundColor: colors.brand, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.bgAlt, borderBottomLeftRadius: 4 },
  text: { fontSize: 15.5, lineHeight: 21, color: colors.ink },
  time: { fontSize: 11, color: colors.muted },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 9, fontSize: 16, color: colors.ink, maxHeight: 120 },
  send: { color: colors.brand, fontWeight: '700', fontSize: 16 },
});
