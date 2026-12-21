import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Form';
import { Icon, type IconName } from '@/components/Icon';
import { ListingImage } from '@/components/ListingImage';
import { ReportSheet, type ReportTarget } from '@/components/ReportSheet';
import { WatchedVideo } from '@/components/WatchedVideo';
import { api, SITE_URL, type Comment, type ListingDetail } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { fullAddress, priceText, statusLabel, timeAgo, typeLabel } from '@/lib/format';
import { colors, radius, serif } from '@/lib/theme';
import { useRequireLogin } from '@/lib/useRequireLogin';

function Fact({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={22} color={colors.brand} />
      <Text style={styles.factValue}>{value}</Text>
      <Text style={styles.factLabel}>{label}</Text>
    </View>
  );
}

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const requireLogin = useRequireLogin();
  const { user } = useAuth();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);

  // Reloaded each time the screen shows, so interest, offers and inspections are up to date after the other screens.
  const loadListing = useCallback(() => { api.listing(id).then(setListing).catch(e => setError(e.message)); }, [id]);
  useFocusEffect(loadListing);
  useEffect(() => {
    api.comments(id).then(setComments).catch(() => {});
  }, [id]);

  // Whether it's already saved (only possible once signed in).
  useEffect(() => {
    if (user) api.saved.list().then(list => setSaved(list.some(l => l.id === id))).catch(() => {});
  }, [id, user]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errTitle}>This home isn’t available</Text>
        <Text style={styles.errText}>{error}</Text>
      </View>
    );
  }
  if (!listing) return <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;

  const heroH = Math.round(width * 0.95);
  const media: ({ kind: 'video'; url: string } | { kind: 'image'; url: string | null })[] = [
    ...(listing.video ? [{ kind: 'video' as const, url: listing.video.url }] : []),
    ...listing.images.map(i => ({ kind: 'image' as const, url: i.url })),
  ];
  if (media.length === 0) media.push({ kind: 'image', url: null });

  function toggleSave() {
    requireLogin(() => {
      const next = !saved;
      setSaved(next);
      (next ? api.saved.save(id) : api.saved.unsave(id)).catch(() => setSaved(!next));
    });
  }

  const isOwner = user?.id === listing.user_id;
  const go = (path: string) => requireLogin(() => router.push(path as Href));
  async function withdrawInterest() {
    if (!(await confirmAction('Withdraw your interest?', 'The owner will no longer see you as an interested buyer.', 'Withdraw', true))) return;
    api.interest.withdraw(id).then(loadListing).catch(e => Alert.alert('Could not withdraw', e.message));
  }

  function blockPerson(userId: string, name: string) {
    requireLogin(async () => {
      if (!(await confirmAction(`Block ${name}?`, 'You won’t be able to message each other, and you won’t see their comments. You can unblock them from Account.', 'Block', true))) return;
      try {
        await api.safety.block(userId);
        setComments(list => list.filter(c => c.user_id !== userId));
        Alert.alert('Blocked', `You’ve blocked ${name}.`);
      } catch (e) {
        Alert.alert('Could not block', (e as Error).message);
      }
    });
  }

  function commentOptions(c: Comment) {
    if (!c.user_id || c.user_id === user?.id) return;
    Alert.alert(c.name, undefined, [
      { text: 'Report comment', onPress: () => requireLogin(() => setReport({ kind: 'comment', id: c.id, label: 'comment' })) },
      { text: `Block ${c.name}`, style: 'destructive', onPress: () => blockPerson(c.user_id!, c.name) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function postComment() {
    const body = draft.trim();
    if (!body) return;
    requireLogin(async () => {
      setPosting(true);
      try {
        const c = await api.comment(id, body);
        setComments(list => [...list, c]);
        setDraft('');
      } catch {
        // leave the draft so they can retry
      } finally {
        setPosting(false);
      }
    });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: listing.suburb || 'Home' }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
        <View style={{ width, height: heroH, backgroundColor: colors.bgAlt }}>
          <FlatList
            data={media}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(_, i) => String(i)}
            onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => (
              <View style={{ width, height: heroH }}>
                {item.kind === 'video' ? <WatchedVideo url={item.url} listingId={listing.id} loop track={!!user && user.id !== listing.user_id && !listing.video_watched} /> : <ListingImage uri={item.url} id={listing.id} />}
              </View>
            )}
          />
          {media.length > 1 && (
            <View style={styles.counter}>
              <Text style={styles.counterText}>{page + 1} / {media.length}</Text>
            </View>
          )}
        </View>

        <View style={styles.body}>
          <View style={styles.badgeRow}>
            <View style={styles.badge}><Text style={styles.badgeText}>{statusLabel(listing.status)}</Text></View>
            <Text style={styles.type}>{typeLabel(listing.property_type)}</Text>
          </View>
          <Text style={styles.price}>{priceText(listing)}</Text>
          <Text style={styles.address}>{fullAddress(listing)}</Text>
          {listing.state === 'NSW' && ['active', 'under_offer'].includes(listing.status) && (
            <View style={styles.contract}><Text style={styles.contractText}><Text style={{ fontWeight: '700' }}>Contract of sale available.</Text> Message the owner to ask for a copy.</Text></View>
          )}

          <View style={styles.facts}>
            {!!listing.beds && <Fact icon="bed" value={String(listing.beds)} label="Beds" />}
            {!!listing.baths && <Fact icon="bath" value={String(listing.baths)} label="Baths" />}
            {!!listing.cars && <Fact icon="car" value={String(listing.cars)} label="Cars" />}
            {!!listing.land_size && <Fact icon="land" value={`${listing.land_size.toLocaleString('en-AU')}`} label="m² land" />}
          </View>

          <Text style={styles.h2}>{listing.title}</Text>
          {!!listing.description && <Text style={styles.desc}>{listing.description}</Text>}

          {listing.features.length > 0 && (
            <>
              <Text style={styles.h3}>Features</Text>
              <View style={styles.chips}>
                {listing.features.map(f => (
                  <View key={f} style={styles.chip}><Text style={styles.chipText}>{f}</Text></View>
                ))}
              </View>
            </>
          )}

          <View style={styles.seller}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{listing.seller_name[0]?.toUpperCase()}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sellerLabel}>Sold privately by</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={styles.sellerName}>{listing.seller_name}</Text>
                {listing.seller_verified && <Icon name="check" size={15} color={colors.brand} />}
              </View>
              {listing.seller_verified && <Text style={styles.sellerNote}>Owner’s ID verified</Text>}
            </View>
          </View>
          {!isOwner && (
            <View style={styles.safetyRow}>
              <Pressable hitSlop={8} accessibilityRole="button" onPress={() => requireLogin(() => setReport({ kind: 'listing', id: listing.id, label: 'this listing' }))}>
                <Text style={styles.safetyLink}>Report this listing</Text>
              </Pressable>
              <Text style={styles.muted}>·</Text>
              <Pressable hitSlop={8} accessibilityRole="button" onPress={() => blockPerson(listing.user_id, listing.seller_name)}>
                <Text style={styles.safetyLink}>Block owner</Text>
              </Pressable>
            </View>
          )}

          {isOwner ? (
            <View style={styles.actions}>
              <Text style={styles.actionsTitle}>This is your listing</Text>
              {listing.review_only && <Text style={styles.actionNote}>Test home for Apple App Review. It isn’t a real property and can never be published.</Text>}
              {listing.status === 'draft' && !listing.review_only && <Text style={styles.actionNote}>This is a private draft. Only you can see it. Buyers can’t see it until you put it on the market from the Sell tab.</Text>}
              <Button title="Offers on this home" onPress={() => go('/offers?tab=selling')} />
              <Button title="Inspection requests" variant="outline" onPress={() => go(`/inspect/${listing.id}`)} />
              <Button title="Messages" variant="outline" onPress={() => go('/messages')} />
            </View>
          ) : listing.status === 'active' ? (
            <View style={styles.actions}>
              {listing.interested ? (
                <View style={styles.interested}>
                  <Text style={styles.interestedText}>✓ You’ve registered your interest</Text>
                  <Pressable onPress={withdrawInterest} hitSlop={8}><Text style={styles.withdraw}>Withdraw</Text></Pressable>
                </View>
              ) : <>
                <Button title="Register your interest" onPress={() => go(`/interest/${listing.id}`)} />
                <Text style={styles.actionNote}>Verify your ID and answer a few questions. It’s not an offer. Your email and phone stay private.</Text>
              </>}
              <Button title="Make an offer" variant={listing.interested ? 'primary' : 'outline'} onPress={() => go(`/offer/${listing.id}`)} />
              <Button title="Request an inspection" variant="outline" onPress={() => go(`/inspect/${listing.id}`)} />
              <Button title="Message the owner" variant="outline" onPress={() => go(`/contact/${listing.id}`)} />
            </View>
          ) : (
            <View style={styles.actions}><Text style={styles.actionNote}>The owner has accepted an offer on this home.</Text></View>
          )}

          {(listing.live_open_homes || []).some(lo => !lo.past) && (
            <>
              <Text style={styles.h3}>Live open home</Text>
              {(listing.live_open_homes || []).filter(lo => !lo.past).map(lo => {
                const when = new Date(lo.starts_at).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
                const isLive = lo.live_status === 'live';
                return (
                  <View key={lo.id} style={styles.liveRow}>
                    <Text style={styles.liveWhen}>{isLive ? '● Live now' : when}</Text>
                    {lo.room ? (
                      <Pressable
                        style={[styles.liveBtn, !isLive && styles.liveBtnOutline]}
                        onPress={() => (isOwner ? Linking.openURL(`${SITE_URL}/live/${lo.id}`) : router.push(`/live/${lo.id}` as Href))}
                      >
                        <Text style={[styles.liveBtnText, !isLive && { color: colors.brand }]}>{isOwner ? 'Go live (opens browser)' : isLive ? 'Watch live' : 'You’re invited'}</Text>
                      </Pressable>
                    ) : lo.url ? (
                      <Pressable style={[styles.liveBtn, styles.liveBtnOutline]} onPress={() => Linking.openURL(lo.url!)}>
                        <Text style={[styles.liveBtnText, { color: colors.brand }]}>Join link</Text>
                      </Pressable>
                    ) : <Text style={styles.muted}>By invitation</Text>}
                  </View>
                );
              })}
            </>
          )}

          <Text style={styles.h3}>Comments{comments.length ? ` (${comments.length})` : ''}</Text>
          {comments.length === 0 && <Text style={styles.muted}>No comments yet. Ask the owner a question.</Text>}
          {comments.map(c => (
            <Pressable key={c.id} style={styles.comment} onLongPress={() => commentOptions(c)} delayLongPress={350}
              accessibilityHint={c.user_id && c.user_id !== user?.id ? 'Press and hold to report the comment or block the person' : undefined}>
              <Text style={styles.commentText}><Text style={{ fontWeight: '700' }}>{c.name} </Text>{c.body}</Text>
              <Text style={styles.commentTime}>{timeAgo(c.created_at, true)}</Text>
            </Pressable>
          ))}
          {comments.some(c => c.user_id && c.user_id !== user?.id) && <Text style={styles.commentTime}>Press and hold a comment to report it or block the person.</Text>}
          <View style={styles.composer}>
            <TextInput accessibilityLabel="Add a comment"
              style={styles.composerInput}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              maxLength={500}
              multiline
            />
            <Pressable onPress={postComment} disabled={posting || !draft.trim()} hitSlop={8}>
              <Text style={[styles.postBtn, (!draft.trim() || posting) && { opacity: 0.4 }]}>Post</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.barPrice}>{priceText(listing)}</Text>
          <Text style={styles.barPlace} numberOfLines={1}>{listing.suburb}</Text>
        </View>
        <Pressable style={[styles.saveBtn, saved && styles.saveBtnOn]} onPress={toggleSave} accessibilityLabel={saved ? 'Remove from saved' : 'Save'}>
          <Icon name={saved ? 'bookmarkFill' : 'bookmark'} size={20} color={saved ? colors.white : colors.brand} />
          <Text style={[styles.saveText, saved && { color: colors.white }]}>{saved ? 'Saved' : 'Save'}</Text>
        </Pressable>
      </View>
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  errTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  errText: { color: colors.muted, textAlign: 'center' },
  counter: { position: 'absolute', right: 12, bottom: 12, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  counterText: { color: colors.white, fontWeight: '700', fontSize: 12.5 },
  body: { padding: 18, gap: 6 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { backgroundColor: colors.brandSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: colors.brand, fontWeight: '700', fontSize: 12 },
  type: { color: colors.muted, fontSize: 13.5 },
  price: { fontSize: 28, fontWeight: '800', color: colors.ink, marginTop: 6 },
  address: { fontSize: 15.5, color: colors.ink },
  facts: { flexDirection: 'row', gap: 10, marginVertical: 14 },
  fact: { flex: 1, alignItems: 'center', backgroundColor: colors.bgAlt, borderRadius: radius.md, paddingVertical: 12, gap: 2 },
  factValue: { fontSize: 17, fontWeight: '800', color: colors.ink },
  factLabel: { fontSize: 12, color: colors.muted },
  h2: { fontFamily: serif, fontSize: 22, color: colors.ink, marginTop: 4 },
  h3: { fontSize: 17, fontWeight: '700', color: colors.ink, marginTop: 18, marginBottom: 4 },
  desc: { fontSize: 15.5, lineHeight: 23, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.brandSoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: colors.brandDark, fontSize: 13.5, fontWeight: '600' },
  seller: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.white, fontSize: 18, fontWeight: '700' },
  sellerLabel: { fontSize: 12.5, color: colors.muted },
  sellerName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  sellerNote: { fontSize: 12.5, color: colors.brand, marginTop: 2 },
  muted: { color: colors.muted, fontSize: 14.5 },
  contract: { backgroundColor: colors.brandSoft, borderRadius: radius.md, padding: 12, marginTop: 10 },
  contractText: { fontSize: 14.5, color: colors.ink, lineHeight: 20 },
  safetyRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10 },
  safetyLink: { color: colors.muted, fontSize: 13.5, fontWeight: '600', textDecorationLine: 'underline' },
  actions: { gap: 10, marginTop: 18 },
  actionsTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  actionNote: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  interested: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.brandSoft, borderRadius: radius.md, padding: 12 },
  interestedText: { color: colors.brandDeep, fontWeight: '700', fontSize: 15 },
  withdraw: { color: colors.brand, fontWeight: '700', fontSize: 14 },
  liveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  liveWhen: { fontSize: 15, fontWeight: '600', color: colors.ink, flexShrink: 1 },
  liveBtn: { backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  liveBtnOutline: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.brand },
  liveBtnText: { color: colors.white, fontWeight: '700', fontSize: 14 },
  comment: { paddingVertical: 6, gap: 2 },
  commentText: { fontSize: 14.5, color: colors.ink, lineHeight: 20 },
  commentTime: { fontSize: 12, color: colors.muted },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  composerInput: { flex: 1, fontSize: 15, color: colors.ink, maxHeight: 100 },
  postBtn: { color: colors.brand, fontWeight: '700', fontSize: 15 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.bg },
  barPrice: { fontSize: 17, fontWeight: '800', color: colors.ink },
  barPlace: { fontSize: 13, color: colors.muted },
  saveBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 18, height: 46 },
  saveBtnOn: { backgroundColor: colors.brand },
  saveText: { color: colors.brand, fontWeight: '700', fontSize: 15 },
});
