import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ErrorText } from '@/components/Form';
import { api } from '@/lib/api';
import { colors, radius } from '@/lib/theme';

const REASONS = ['Scam or fake', 'Offensive or abusive', 'Spam', 'Something else'] as const;

export type ReportTarget = { kind: 'listing' | 'message' | 'comment' | 'user'; id: string; label: string };

// Report a listing, message, comment or person to Houzeey. Houzeey checks reports within 24 hours.
export function ReportSheet({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<string>('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  function close() {
    setReason('');
    setDetails('');
    setError('');
    onClose();
  }

  async function send() {
    if (!target) return;
    if (!reason) return setError('Choose what’s wrong.');
    if (reason === 'Something else' && !details.trim()) return setError('Tell us what’s wrong.');
    setSending(true);
    setError('');
    try {
      await api.safety.report(target.kind, target.id, [reason, details.trim()].filter(Boolean).join(': '));
      close();
      Alert.alert('Report sent', 'Thanks. Houzeey checks every report within 24 hours.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal visible={!!target} animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Text style={styles.title}>Report {target?.label}</Text>
          <Text style={styles.text}>What’s wrong? Houzeey checks every report within 24 hours. The person won’t know who reported them.</Text>
          <View style={styles.chips}>
            {REASONS.map(r => (
              <Pressable key={r} onPress={() => { setReason(r); setError(''); }} style={[styles.chip, reason === r && styles.chipOn]}
                accessibilityRole="radio" accessibilityState={{ selected: reason === r }}>
                <Text style={[styles.chipText, reason === r && { color: colors.white }]}>{r}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={styles.input} value={details} onChangeText={setDetails} placeholder="More details (optional)"
            placeholderTextColor={colors.muted} multiline maxLength={900} accessibilityLabel="More details" />
          <ErrorText>{error}</ErrorText>
          <Button title="Send report" onPress={send} loading={sending} />
          <Button title="Cancel" variant="outline" onPress={close} disabled={sending} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: 18, gap: 12 },
  title: { fontSize: 19, fontWeight: '700', color: colors.ink },
  text: { fontSize: 14.5, color: colors.muted, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 13, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 10, minHeight: 70, color: colors.ink, textAlignVertical: 'top', fontSize: 15 },
});
