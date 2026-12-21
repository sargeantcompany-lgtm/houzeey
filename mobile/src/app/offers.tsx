import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Choice, ErrorText } from '@/components/Form';
import { ApiError, api, SITE_URL, type Offer } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { buyerLine, dateText, daysFromNow, money, priceText, termsText, timeAgo } from '@/lib/format';
import { useRequireLogin } from '@/lib/useRequireLogin';
import { colors, radius } from '@/lib/theme';

type Tab = 'buying' | 'selling';
const VERBS: Record<string, string> = { submitted: 'offered', countered: 'countered with', accepted: 'accepted', rejected: 'declined the offer', withdrawn: 'withdrew the offer' };

function OfferCard({ offer, tab, focus, onChanged }: { offer: Offer; tab: Tab; focus: boolean; onChanged: () => void }) {
  const mySide = tab === 'buying' ? 'buyer' : 'seller';
  const otherName = (tab === 'buying' ? offer.seller_name : offer.buyer_name) || '';
  const first = otherName.split(' ')[0];
  const active = offer.status === 'pending' || offer.status === 'countered';
  const myTurn = active && offer.current_offer_by !== mySide;
  const [countering, setCountering] = useState(false);
  const [amount, setAmount] = useState(String(Math.round(Number(offer.offer_price))));
  const [days, setDays] = useState<'30' | '42' | '60' | '90'>('42');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const status = offer.status === 'accepted' ? 'Agreed' : offer.status === 'rejected' ? 'Declined' : offer.status === 'withdrawn' ? 'Withdrawn'
    : myTurn ? 'Your turn to reply' : `Waiting for ${first}`;

  async function run(kind: 'accept' | 'reject' | 'withdraw') {
    setBusy(true);
    setError('');
    try {
      if (kind === 'accept') await api.offers.accept(offer.id);
      if (kind === 'reject') await api.offers.reject(offer.id);
      if (kind === 'withdraw') await api.offers.withdraw(offer.id);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'need_solicitor'
        ? `${e.message} Add your solicitor from My listings on houzeey.com.` : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirm(kind: 'accept' | 'reject' | 'withdraw') {
    const ok = kind === 'accept'
      ? await confirmAction(`Accept ${money(offer.offer_price)}?`, 'The other side will be told and the home will show as under offer.', 'Accept')
      : kind === 'reject' ? await confirmAction('Decline this offer?', undefined, 'Decline', true)
        : await confirmAction('Withdraw your offer?', undefined, 'Withdraw', true);
    if (ok) run(kind);
  }
  async function sendCounter() {
    const value = Number(amount.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(value) || value < 1000) return setError('Enter a counter-offer in dollars.');
    setBusy(true);
    setError('');
    try {
      await api.offers.counter(offer.id, { offer_price: value, settlement_date: daysFromNow(Number(days)), ...(note.trim() ? { note: note.trim() } : {}) });
      setCountering(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sendMessage() {
    if (!message.trim()) return;
    try {
      const r = await api.startConversation(offer.listing_id, tab === 'buying' ? offer.seller_id : offer.buyer_id, message.trim());
      setMessage('');
      router.push(`/messages/${r.conversation_id}` as Href);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const address = [offer.listing_address, offer.listing_suburb].filter(Boolean).join(', ');
  return (
    <View style={[styles.card, focus && styles.cardFocus]}>
      <View style={[styles.pill, myTurn && styles.pillTurn, offer.status === 'accepted' && styles.pillOk]}>
        <Text style={[styles.pillText, (myTurn || offer.status === 'accepted') && { color: colors.white }]}>{status}</Text>
      </View>
      <Pressable onPress={() => router.push(`/listing/${offer.listing_id}` as Href)}>
        <Text style={styles.address}>{address}</Text>
      </Pressable>
      <Text style={styles.muted}>{priceText({ price: offer.listing_price, price_max: null, price_display: offer.listing_price_display })} · {tab === 'buying' ? `Owner: ${otherName}` : `Buyer: ${otherName}`}</Text>
      <Text style={styles.big}>{money(offer.offer_price)}</Text>
      <Text style={styles.muted}>{offer.status === 'accepted' ? 'Agreed price. ' : 'On the table. '}{termsText(offer)}</Text>
      {tab === 'selling' && !!buyerLine(offer) && <Text style={styles.buyer}>About the buyer: {buyerLine(offer)}</Text>}

      <View style={styles.timeline}>
        {offer.history.map((h, i) => {
          const mine = h.made_by_role === mySide;
          const who = mine ? 'You' : h.made_by_role === 'buyer' ? offer.buyer_name || 'Buyer' : offer.seller_name || 'Owner';
          const showPrice = h.offer_price && ['submitted', 'countered', 'accepted'].includes(h.action);
          return (
            <View key={i} style={styles.event}>
              <Text style={styles.eventText}><Text style={{ fontWeight: '700' }}>{who}</Text> {VERBS[h.action] || h.action}{showPrice ? <Text style={{ fontWeight: '700' }}> {money(h.offer_price)}</Text> : null}</Text>
              {!!h.settlement_date && h.action !== 'accepted' && <Text style={styles.muted}>Settlement {dateText(h.settlement_date)}</Text>}
              {!!h.note && <Text style={styles.note}>“{h.note}”</Text>}
              <Text style={styles.time}>{timeAgo(h.created_at)}</Text>
            </View>
          );
        })}
      </View>

      <ErrorText>{error}</ErrorText>
      {myTurn && !countering && (
        <View style={{ gap: 8 }}>
          <Button title={`Accept ${money(offer.offer_price)}`} onPress={() => confirm('accept')} disabled={busy} />
          <Button title="Counter-offer" variant="outline" onPress={() => setCountering(true)} disabled={busy} />
          {tab === 'selling'
            ? <Pressable onPress={() => confirm('reject')} disabled={busy}><Text style={styles.danger}>Decline</Text></Pressable>
            : <Pressable onPress={() => confirm('withdraw')} disabled={busy}><Text style={styles.danger}>Withdraw</Text></Pressable>}
        </View>
      )}
      {myTurn && countering && (
        <View style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Counter-offer ($)</Text>
            <TextInput accessibilityLabel="Counter-offer amount in dollars" style={styles.input} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={11} />
          </View>
          <Choice label="Settlement" value={days} onChange={setDays} options={[['30', '30 days'], ['42', '42 days'], ['60', '60 days'], ['90', '90 days']]} />
          <TextInput accessibilityLabel="Message with your counter-offer (optional)" style={[styles.input, { minHeight: 60 }]} value={note} onChangeText={setNote} multiline placeholder="Message (optional)" placeholderTextColor={colors.muted} />
          <Button title="Send counter-offer" onPress={sendCounter} loading={busy} />
          <Pressable onPress={() => setCountering(false)}><Text style={styles.link}>Cancel</Text></Pressable>
        </View>
      )}
      {active && !myTurn && (
        <View style={styles.row}>
          <Text style={styles.muted}>Waiting for {first} to reply</Text>
          {tab === 'buying' && <Pressable onPress={() => confirm('withdraw')} disabled={busy}><Text style={styles.danger}>Withdraw</Text></Pressable>}
        </View>
      )}
      {offer.status === 'accepted' && (
        <View style={styles.handover}>
          <Text style={styles.handoverTitle}>Next: hand the deal to your solicitors</Text>
          <Text style={styles.muted}>Each side adds their solicitor or conveyancer, and Houzeey emails them the agreed terms. Then follow each step to settlement on the deal checklist.</Text>
          <Button title="Open the deal checklist" variant="outline" onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/offers?id=${offer.id}`)} />
          <Text style={styles.time}>Opens houzeey.com. Sign in there with the same account.</Text>
        </View>
      )}
      {active && (
        <View style={styles.composer}>
          <TextInput accessibilityLabel="Message without changing the offer" style={styles.composerInput} value={message} onChangeText={setMessage} placeholder="Message without changing the offer" placeholderTextColor={colors.muted} />
          <Pressable onPress={sendMessage} disabled={!message.trim()} hitSlop={8}><Text style={[styles.link, !message.trim() && { opacity: 0.4 }]}>Send</Text></Pressable>
        </View>
      )}
    </View>
  );
}

export default function OffersScreen() {
  const params = useLocalSearchParams<{ tab?: string; id?: string }>();
  const requireLogin = useRequireLogin();
  const [buying, setBuying] = useState<Offer[] | null>(null);
  const [selling, setSelling] = useState<Offer[] | null>(null);
  const [tab, setTab] = useState<Tab | null>(params.tab === 'selling' || params.tab === 'buying' ? params.tab : null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    return Promise.all([api.offers.mine(), api.offers.received()])
      .then(([m, r]) => { setBuying(m); setSelling(r); setError(''); })
      .catch(e => setError(e.message));
  }, []);
  useFocusEffect(useCallback(() => { requireLogin(() => { load(); }); }, [load, requireLogin]));

  const shown: Tab = tab || (buying && selling && !buying.length && selling.length ? 'selling' : params.id && selling?.some(o => o.id === params.id) ? 'selling' : 'buying');
  const items = (shown === 'buying' ? buying : selling) || [];
  const turn = (list: Offer[] | null, side: string) => (list || []).some(o => ['pending', 'countered'].includes(o.status) && o.current_offer_by !== side);

  return (
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load().finally(() => setRefreshing(false)); }} />}>
      <View style={styles.tabs}>
        {(['buying', 'selling'] as Tab[]).map(t => (
          <Pressable key={t} style={[styles.tab, shown === t && styles.tabOn]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: shown === t }}>
            <Text style={[styles.tabText, shown === t && { color: colors.white }]}>
              {t === 'buying' ? 'Offers I’ve made' : 'Offers on my homes'}{turn(t === 'buying' ? buying : selling, t === 'buying' ? 'buyer' : 'seller') ? ' •' : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      {buying === null ? <ActivityIndicator color={colors.brand} style={{ marginTop: 30 }} />
        : items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{shown === 'buying' ? 'You haven’t made any offers yet' : 'No offers on your homes yet'}</Text>
            <Text style={styles.muted}>{shown === 'buying' ? 'Open any home for sale and tap Make an offer.' : 'When buyers make offers they appear here for you to accept, counter or decline.'}</Text>
          </View>
        ) : items.map(o => <OfferCard key={o.id} offer={o} tab={shown} focus={o.id === params.id} onChanged={load} />)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 40 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, borderWidth: 1.5, borderColor: colors.brand, borderRadius: radius.pill, paddingVertical: 9, alignItems: 'center' },
  tabOn: { backgroundColor: colors.brand },
  tabText: { color: colors.brand, fontWeight: '700', fontSize: 14 },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 16, gap: 6 },
  cardFocus: { borderColor: colors.brand, borderWidth: 2 },
  pill: { alignSelf: 'flex-start', backgroundColor: colors.bgAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  pillTurn: { backgroundColor: colors.alert },
  pillOk: { backgroundColor: colors.success },
  pillText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  address: { fontSize: 16.5, fontWeight: '700', color: colors.ink },
  big: { fontSize: 26, fontWeight: '800', color: colors.ink, marginTop: 4 },
  muted: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  buyer: { fontSize: 13.5, color: colors.brandDeep, backgroundColor: colors.brandSoft, borderRadius: radius.sm, padding: 8, marginTop: 4 },
  timeline: { borderLeftWidth: 2, borderLeftColor: colors.line, paddingLeft: 12, gap: 10, marginVertical: 10 },
  event: { gap: 2 },
  eventText: { fontSize: 14.5, color: colors.ink },
  note: { fontSize: 14, fontStyle: 'italic', color: colors.ink },
  time: { fontSize: 12, color: colors.muted },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.ink },
  danger: { color: '#dc2626', fontWeight: '700', fontSize: 15, textAlign: 'center', paddingVertical: 8 },
  link: { color: colors.brand, fontWeight: '700', fontSize: 15, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  handover: { backgroundColor: colors.bgAlt, borderRadius: radius.md, padding: 12, gap: 8, marginTop: 6 },
  handoverTitle: { fontSize: 15.5, fontWeight: '700', color: colors.ink },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, marginTop: 8 },
  composerInput: { flex: 1, fontSize: 15, color: colors.ink },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 40 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
});
