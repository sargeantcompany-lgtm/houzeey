import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Check, Choice, ErrorText, Field } from '@/components/Form';
import { api, type ListingDetail } from '@/lib/api';
import { daysFromNow, fullAddress, priceText } from '@/lib/format';
import { colors, radius } from '@/lib/theme';

// Make an offer: price, deposit, settlement and conditions, straight to the owner (same as the website).
export default function MakeOfferScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [amount, setAmount] = useState('');
  const [deposit, setDeposit] = useState<'5' | '10'>('10');
  const [days, setDays] = useState<'30' | '42' | '60' | '90'>('42');
  const [finance, setFinance] = useState(true);
  const [bp, setBp] = useState(true);
  const [saleOfHome, setSaleOfHome] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api.listing(id).then(l => {
      setListing(l);
      if (Number(l.price) > 0) setAmount(String(Math.round(Number(l.price) / 1000) * 1000));
    }).catch(e => setError(e.message));
  }, [id]);

  async function submit() {
    if (!listing) return;
    const value = Number(amount.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(value) || value < 1000) return setError('Enter your offer in dollars, for example 850000.');
    setSending(true);
    setError('');
    try {
      const offer = await api.offers.submit({
        listing_id: listing.id,
        offer_price: value,
        deposit_amount: Math.round(value * Number(deposit) / 100),
        settlement_date: daysFromNow(Number(days)),
        finance_clause: finance,
        finance_days: finance ? 14 : null,
        building_inspection: bp,
        building_days: bp ? 14 : null,
        conditions: saleOfHome ? 'Subject to sale of the buyer\'s home' : null,
      });
      if (message.trim()) await api.startConversation(listing.id, listing.user_id, message.trim()).catch(() => {});
      router.replace(`/offers?tab=buying&id=${offer.id}` as Href);
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  }

  if (!listing) return error ? <View style={styles.pad}><ErrorText>{error}</ErrorText></View> : <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Text style={styles.muted}>{fullAddress(listing)} · {priceText(listing)}</Text>
        <Field label="Your offer ($)" value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="e.g. 850000" maxLength={11} />
        <Choice label="Deposit" value={deposit} onChange={setDeposit} options={[['5', '5%'], ['10', '10%']]} />
        <Choice label="Settlement" value={days} onChange={setDays} options={[['30', '30 days'], ['42', '42 days'], ['60', '60 days'], ['90', '90 days']]} />
        <View>
          <Text style={styles.label}>Conditions (leave all unticked for an unconditional offer)</Text>
          <Check label="Subject to finance" value={finance} onChange={setFinance} />
          <Check label="Subject to building and pest inspection" value={bp} onChange={setBp} />
          <Check label="Subject to sale of my home" value={saleOfHome} onChange={setSaleOfHome} />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Message to the owner (optional)</Text>
          <TextInput accessibilityLabel="Message to the owner (optional)" style={styles.input} multiline maxLength={1000} value={message} onChangeText={setMessage}
            placeholder="e.g. We're pre-approved and can be flexible on settlement." placeholderTextColor={colors.muted} />
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title="Send offer" onPress={submit} loading={sending} />
        <Text style={styles.muted}>An offer here isn’t legally binding. A sale is only agreed once both sides sign a contract of sale prepared by a conveyancer or solicitor.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 20, gap: 16, paddingBottom: 40 },
  muted: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink, marginBottom: 2 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, minHeight: 80, fontSize: 16, color: colors.ink, textAlignVertical: 'top' },
});
