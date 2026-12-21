import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { ErrorText } from '@/components/Form';
import { api, type Conversation } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { useRequireLogin } from '@/lib/useRequireLogin';
import { colors } from '@/lib/theme';

// Conversations with owners and buyers. Messages stay in Houzeey: nobody's email or phone is shared.
export default function MessagesScreen() {
  const requireLogin = useRequireLogin();
  const [list, setList] = useState<Conversation[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => api.conversations.list().then(c => { setList(c); setError(''); }).catch(e => setError(e.message)), []);
  useFocusEffect(useCallback(() => { requireLogin(() => { load(); }); }, [load, requireLogin]));

  if (list === null) return error ? <View style={styles.pad}><ErrorText>{error}</ErrorText></View> : <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;

  return (
    <FlatList
      data={list}
      keyExtractor={c => c.id}
      contentContainerStyle={list.length ? undefined : styles.pad}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load().finally(() => setRefreshing(false)); }} />}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No messages yet</Text>
          <Text style={styles.muted}>Open a home and tap Message the owner. Your email and phone stay private.</Text>
        </View>
      }
      renderItem={({ item: c }) => {
        const unread = Number(c.unread_count) > 0;
        return (
          <Pressable style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.bgAlt }]}
            onPress={() => router.push({ pathname: '/messages/[id]', params: { id: c.id, name: c.other_user_name, home: c.listing_title || '', other: c.other_user_id } } as unknown as Href)}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{(c.other_user_name || '?')[0]?.toUpperCase()}</Text></View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.top}>
                <Text style={[styles.name, unread && { fontWeight: '800' }]} numberOfLines={1}>{c.other_user_name}</Text>
                {!!c.last_message_at && <Text style={styles.time}>{timeAgo(c.last_message_at, true)}</Text>}
              </View>
              <Text style={styles.home} numberOfLines={1}>{c.listing_title || 'General enquiry'}</Text>
              <Text style={[styles.last, unread && { color: colors.ink, fontWeight: '600' }]} numberOfLines={1}>{c.last_message || '…'}</Text>
            </View>
            {unread && <View style={styles.badge}><Text style={styles.badgeText}>{c.unread_count}</Text></View>}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  pad: { padding: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.white, fontWeight: '700', fontSize: 17 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 15.5, fontWeight: '700', color: colors.ink },
  time: { fontSize: 12, color: colors.muted },
  home: { fontSize: 12.5, color: colors.brand },
  last: { fontSize: 14, color: colors.muted },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.alert, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 40 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  muted: { fontSize: 14, color: colors.muted, textAlign: 'center' },
});
