import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorText } from '@/components/Form';
import { ReportSheet, type ReportTarget } from '@/components/ReportSheet';
import { api, type ChatMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { timeAgo } from '@/lib/format';
import { colors, radius } from '@/lib/theme';

const POLL_MS = 5000;

// One conversation. New messages are checked every 5 seconds while the screen is open.
export default function ChatScreen() {
  const { id, name, home, other } = useLocalSearchParams<{ id: string; name?: string; home?: string; other?: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [blocked, setBlocked] = useState(false);

  const load = useCallback(() => api.conversations.messages(id).then(m => { setMessages(m); setError(''); }).catch(e => setError(e.message)), [id]);
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // The other person: from the conversation list, or from their messages.
  const otherId = other || messages?.find(m => m.sender_id !== user?.id)?.sender_id;
  const who = name || 'this person';

  async function block() {
    if (!otherId) return;
    if (!(await confirmAction(`Block ${who}?`, 'You won’t be able to message each other, and this conversation will be hidden. You can unblock them from Account.', 'Block', true))) return;
    try {
      await api.safety.block(otherId);
      setBlocked(true);
      Alert.alert('Blocked', `You’ve blocked ${who}.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function options() {
    Alert.alert(who, undefined, [
      ...(otherId ? [{ text: `Report ${who}`, onPress: () => setReport({ kind: 'user', id: otherId, label: who }) }] : []),
      ...(otherId && !blocked ? [{ text: `Block ${who}`, style: 'destructive' as const, onPress: block }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  function messageOptions(m: ChatMessage) {
    if (m.sender_id === user?.id) return;
    Alert.alert('This message', undefined, [
      { text: 'Report message', onPress: () => setReport({ kind: 'message', id: m.id, label: 'message' }) },
      ...(!blocked ? [{ text: `Block ${who}`, style: 'destructive' as const, onPress: block }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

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
      <Stack.Screen options={{
        title: name || 'Messages',
        headerRight: () => (
          <Pressable onPress={options} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Report or block ${who}`}>
            <Text style={styles.headerLink}>Report or block</Text>
          </Pressable>
        ),
      }} />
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
              <Pressable style={[styles.msg, mine ? styles.mine : styles.theirs]} onLongPress={() => messageOptions(m)} delayLongPress={350}
                accessibilityHint={mine ? undefined : 'Press and hold to report this message or block the person'}>
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={[styles.text, mine && { color: colors.white }]}>{m.content}</Text>
                </View>
                <Text style={styles.time}>{timeAgo(m.created_at, true)}</Text>
              </Pressable>
            );
          }}
        />
      )}
      <ErrorText>{error}</ErrorText>
      {blocked ? (
        <Text style={[styles.muted, { marginTop: 0, padding: 16, paddingBottom: Math.max(insets.bottom, 16) }]}>You’ve blocked {who}. You can unblock them from Account.</Text>
      ) : (
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput style={styles.input} value={draft} onChangeText={setDraft} placeholder="Type a message. Your email and phone stay private." placeholderTextColor={colors.muted} multiline maxLength={2000} accessibilityLabel="Message" />
        <Pressable onPress={send} disabled={sending || !draft.trim()} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.send, (sending || !draft.trim()) && { opacity: 0.4 }]}>Send</Text>
        </Pressable>
      </View>
      )}
      <ReportSheet target={report} onClose={() => setReport(null)} />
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
  headerLink: { color: colors.brand, fontWeight: '600', fontSize: 14 },
});
