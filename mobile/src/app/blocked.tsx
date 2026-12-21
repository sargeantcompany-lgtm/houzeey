import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ErrorText } from '@/components/Form';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';

// People this account has blocked, with a way to unblock each one.
export default function BlockedScreen() {
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => { api.safety.blocks().then(setPeople).catch(e => { setPeople([]); setError(e.message); }); }, []);
  useFocusEffect(load);

  async function unblock(id: string) {
    try {
      await api.safety.unblock(id);
      setPeople(list => (list || []).filter(p => p.id !== id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (people === null) return <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.wrap}>
      <Text style={styles.text}>People you block can’t message you, and you won’t see their comments.</Text>
      <ErrorText>{error}</ErrorText>
      {people.length === 0 ? <Text style={styles.text}>You haven’t blocked anyone.</Text> : people.map(p => (
        <View key={p.id} style={styles.row}>
          <Text style={styles.name}>{p.name}</Text>
          <Pressable onPress={() => unblock(p.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Unblock ${p.name}`}>
            <Text style={styles.link}>Unblock</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 12 },
  text: { fontSize: 14.5, color: colors.muted, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  name: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  link: { color: colors.brand, fontWeight: '700', fontSize: 15 },
});
