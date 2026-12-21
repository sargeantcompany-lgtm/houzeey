import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ErrorText, Field } from '@/components/Form';
import { Icon } from '@/components/Icon';
import { api, type SolicitorFirm } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { money, typeLabel } from '@/lib/format';
import { appendFile, MAX_PHOTOS, pickPhotos, pickVideo, recordVideo, takePhoto, uploadVideo, type Photo, type Video } from '@/lib/media';
import { canPublish, COMING_SOON_TEXT, COMING_SOON_TITLE, NSW_CONTRACT_NOTICE, NSW_CONTRACT_TICK, PUBLISH_STATES } from '@/lib/publishRules';
import { colors, radius, serif } from '@/lib/theme';

const STEPS = ['Address & details', 'Photos & video', 'Price & description', 'Your solicitor', 'Review'];
const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
const TYPES = ['house', 'apartment', 'townhouse', 'unit', 'land', 'rural'];
const FEATURES = ['Air conditioning', 'Built-in wardrobes', 'Dishwasher', 'Solar panels', 'Swimming pool', 'Garden', 'Balcony', 'Study', 'Ensuite', 'Waterfront'];
const PRICE_MODES = [
  { value: 'exact', label: 'Asking price' },
  { value: 'range', label: 'Price range' },
  { value: 'contact', label: 'Contact owner' },
] as const;

type Form = {
  address: string; suburb: string; state: string; postcode: string; propertyType: string;
  beds: number; baths: number; cars: number; size: string; headline: string; description: string;
  price: string; priceMax: string; priceDisplay: 'exact' | 'range' | 'contact'; features: string[];
  solicitor_name: string; solicitor_firm: string; solicitor_email: string; solicitor_phone: string;
  solicitor_licence: string; solicitor_choice: 'now' | 'list' | 'later'; solicitor_directory_id: string; confirm: boolean;
  showAddress: boolean;
  contractReady: boolean;
};

function Chips<T extends string>({ options, value, onChange, label }: { options: readonly { value: T; label: string }[]; value: T | T[]; onChange: (v: T) => void; label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View style={styles.chips}>
        {options.map(o => {
          const on = Array.isArray(value) ? value.includes(o.value) : value === o.value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} style={[styles.chip, on && styles.chipOn]} accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && { color: colors.white }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Counter({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.counter}>
      <Text style={styles.counterLabel}>{label}</Text>
      <View style={styles.counterRow}>
        <Pressable style={styles.counterBtn} onPress={() => onChange(Math.max(0, value - 1))} accessibilityLabel={`Fewer ${label}`}><Text style={styles.counterSign}>−</Text></Pressable>
        <Text style={styles.counterValue}>{value}</Text>
        <Pressable style={styles.counterBtn} onPress={() => onChange(Math.min(20, value + 1))} accessibilityLabel={`More ${label}`}><Text style={styles.counterSign}>+</Text></Pressable>
      </View>
    </View>
  );
}

export default function NewListingScreen() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>({
    address: '', suburb: '', state: 'NSW', postcode: '', propertyType: 'house',
    beds: 3, baths: 2, cars: 1, size: '', headline: '', description: '',
    price: '', priceMax: '', priceDisplay: 'exact', features: [], showAddress: false,
    solicitor_name: '', solicitor_firm: '', solicitor_email: '', solicitor_phone: '',
    solicitor_licence: '', solicitor_choice: 'later', solicitor_directory_id: '', confirm: false, contractReady: false,
  });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [video, setVideo] = useState<Video | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>('');
  const [listingId, setListingId] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [savedAsDraft, setSavedAsDraft] = useState(false);
  const [firms, setFirms] = useState<SolicitorFirm[] | null>(null);

  useEffect(() => {
    if (form.solicitor_choice !== 'list' || firms) return;
    api.sell.solicitorList(form.state).then(setFirms).catch(() => setFirms([]));
  }, [form.solicitor_choice, firms, form.state]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm(f => ({ ...f, [key]: value }));
    setError('');
  };
  const noRooms = form.propertyType === 'land' || form.propertyType === 'rural';
  const autoTitle = `${form.beds && !noRooms ? `${form.beds} bedroom ` : ''}${typeLabel(form.propertyType).toLowerCase()} in ${form.suburb || 'your suburb'}`;
  const priceLine = form.priceDisplay === 'contact' ? 'Contact owner'
    : form.priceDisplay === 'range' ? `${money(form.price)} – ${money(form.priceMax)}` : money(form.price);

  function validate() {
    if (step === 0 && (!form.address.trim() || !form.suburb.trim() || !/^\d{4}$/.test(form.postcode.trim()))) return 'Enter the street address, suburb and a 4-digit postcode.';
    if (step === 2) {
      if (form.priceDisplay !== 'contact' && !(Number(form.price) > 0)) return 'Enter an asking price, or choose “Contact owner”.';
      if (form.priceDisplay === 'range' && !(Number(form.priceMax) > Number(form.price))) return 'The top of your price range must be higher than the bottom.';
      if (form.description.trim().length < 40) return 'Describe your home in at least a couple of sentences (40 characters).';
    }
    if (step === 3 && form.solicitor_choice === 'now' && (!form.solicitor_name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.solicitor_email.trim()))) {
      return 'Add your solicitor or conveyancer’s name and email, or choose “Add later”.';
    }
    if (step === 3 && form.solicitor_choice === 'list' && !form.solicitor_directory_id) return 'Choose a firm from the list, or choose “Add later”.';
    if (step === 4 && !form.confirm) return 'Confirm that you own the property or are authorised to sell it.';
    return '';
  }

  const publishable = canPublish(form.state, form.contractReady);

  // The NSW contract rule, or "coming soon" for states Houzeey doesn't publish in yet.
  const stateNote = form.state === 'NSW' ? (
    <View style={styles.note} accessibilityRole="summary">
      <Text style={styles.noteText}>{NSW_CONTRACT_NOTICE}</Text>
      <View style={styles.confirm}>
        <Switch value={form.contractReady} onValueChange={v => set('contractReady', v)} trackColor={{ true: colors.brand }} accessibilityLabel={NSW_CONTRACT_TICK} />
        <Text style={styles.confirmText}>{NSW_CONTRACT_TICK}</Text>
      </View>
    </View>
  ) : !PUBLISH_STATES.includes(form.state) ? (
    <View style={styles.note} accessibilityRole="summary">
      <Text style={styles.noteText}><Text style={{ fontWeight: '700' }}>{COMING_SOON_TITLE}.</Text> {COMING_SOON_TEXT}</Text>
    </View>
  ) : null;

  function next(asDraft = false) {
    const problem = validate();
    if (problem) return setError(problem);
    setError('');
    if (step < STEPS.length - 1) setStep(s => s + 1);
    else submit(asDraft || !publishable);
  }

  async function addPhotos(source: 'camera' | 'library') {
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return setError(`You can add up to ${MAX_PHOTOS} photos.`);
    const added = source === 'camera' ? [await takePhoto()].filter((p): p is Photo => !!p) : await pickPhotos(room);
    setPhotos(p => [...p, ...added].slice(0, MAX_PHOTOS));
    setError('');
  }

  async function chooseVideo(source: 'camera' | 'library') {
    const v = source === 'camera' ? await recordVideo() : await pickVideo();
    if (typeof v === 'string') return setError(v);
    if (v) {
      setVideo(v);
      setError('');
    }
  }

  async function submit(asDraft = savedAsDraft) {
    setBusy(true);
    setError('');
    let id = listingId;
    try {
      if (!id) {
        setProgress('Sending your listing…');
        const fd = new FormData();
        fd.append('type', 'sale');
        fd.append('property_type', form.propertyType);
        fd.append('title', (form.headline.trim() || autoTitle).slice(0, 120));
        fd.append('address', form.address.trim());
        fd.append('show_address', form.showAddress ? 'true' : 'false');
        fd.append('suburb', form.suburb.trim());
        fd.append('state', form.state);
        fd.append('contract_ready', form.state === 'NSW' && form.contractReady ? 'true' : 'false');
        if (asDraft) fd.append('save_as_draft', 'true');
        fd.append('postcode', form.postcode.trim());
        if (!noRooms) {
          fd.append('beds', String(form.beds));
          fd.append('baths', String(form.baths));
        }
        fd.append('cars', String(form.cars));
        if (form.size) fd.append('land_size', form.size);
        fd.append('description', form.description.trim());
        fd.append('price', form.priceDisplay === 'contact' && !form.price ? '0' : form.price);
        fd.append('price_display', form.priceDisplay);
        if (form.priceDisplay === 'range') fd.append('price_max', form.priceMax);
        form.features.forEach(f => fd.append('features', f));
        fd.append('solicitor_choice', form.solicitor_choice);
        if (form.solicitor_choice === 'list') { fd.append('solicitor_directory_id', form.solicitor_directory_id); fd.append('solicitor_confirmed', 'true'); }
        if (form.solicitor_choice === 'now') {
          for (const key of ['solicitor_name', 'solicitor_firm', 'solicitor_email', 'solicitor_phone', 'solicitor_licence'] as const) {
            fd.append(key, form[key].trim());
          }
        }
        for (const p of photos) await appendFile(fd, 'images', p);
        const created = await api.sell.create(fd);
        id = created.id;
        setListingId(id);
        setSavedAsDraft(created.status === 'draft');
      }
      if (video) {
        setProgress('Preparing video upload…');
        const up = await api.sell.videoUploadUrl(id, video.type, video.size);
        await uploadVideo(video, up.uploadUrl, up.headers || {}, pct => setProgress(`Uploading video… ${pct}%`));
        setProgress('Starting video processing…');
        await api.sell.videoComplete(up.videoId);
      }
      setFinished(true);
    } catch (e) {
      const msg = (e as Error).message;
      setError(id ? `Your listing is saved, but the video upload didn’t finish (${msg}). Tap “Try video again”.` : msg);
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  if (finished) {
    return (
      <View style={[styles.done, { paddingBottom: insets.bottom + 20 }]}>
        <Stack.Screen options={{ title: savedAsDraft ? 'Draft saved' : 'Listing live' }} />
        <Icon name="check" size={52} color={colors.brand} />
        <Text style={styles.h1}>{savedAsDraft ? 'Your draft is saved' : 'Your home is live'}</Text>
        <Text style={styles.text}>
          {savedAsDraft ? 'Only you can see it. It isn’t shown to buyers, posted or emailed until you put it on the market from the Sell tab.' : 'Buyers can now find it on Houzeey.'}{!savedAsDraft && form.solicitor_choice === 'later' ? ' Remember to add your solicitor or conveyancer before you accept an offer.' : ''}
          {video ? ' Your video tour is being prepared and will appear shortly.' : ''}
        </Text>
        <View style={{ alignSelf: 'stretch' }}><Button title="Done" onPress={() => router.back()} /></View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: STEPS[step] }} />
      <View style={styles.progress}>
        {STEPS.map((s, i) => <View key={s} style={[styles.bar, i <= step && styles.barOn]} />)}
      </View>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={styles.stepCount}>Step {step + 1} of {STEPS.length}</Text>

        {step === 0 && (
          <>
            <Field label="Street address" value={form.address} onChangeText={v => set('address', v)} placeholder="e.g. 27 Wattle Ave" autoComplete="street-address" textContentType="streetAddressLine1" />
            <View style={styles.confirm}>
              <Switch value={form.showAddress} onValueChange={v => set('showAddress', v)} trackColor={{ true: colors.brand }} />
              <Text style={styles.confirmText}>Show my house number on the public listing. If this is off, buyers and Google see only the street and suburb.</Text>
            </View>
            <Field label="Suburb" value={form.suburb} onChangeText={v => set('suburb', v)} textContentType="addressCity" />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field label="Postcode" value={form.postcode} onChangeText={v => set('postcode', v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" textContentType="postalCode" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Land size (m²)" value={form.size} onChangeText={v => set('size', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Optional" />
              </View>
            </View>
            <Chips label="State" options={STATES.map(s => ({ value: s, label: s }))} value={form.state} onChange={v => set('state', v)} />
            {stateNote}
            <Chips label="Property type" options={TYPES.map(t => ({ value: t, label: typeLabel(t) }))} value={form.propertyType} onChange={v => set('propertyType', v)} />
            <View style={styles.counters}>
              {!noRooms && <Counter label="Beds" value={form.beds} onChange={n => set('beds', n)} />}
              {!noRooms && <Counter label="Baths" value={form.baths} onChange={n => set('baths', n)} />}
              <Counter label="Cars" value={form.cars} onChange={n => set('cars', n)} />
            </View>
            <Chips label="Features" options={FEATURES.map(f => ({ value: f, label: f }))} value={form.features}
              onChange={f => set('features', form.features.includes(f) ? form.features.filter(x => x !== f) : [...form.features, f])} />
          </>
        )}

        {step === 1 && (
          <>
            <Text style={styles.text}>Bright photos sell homes. The first photo is your cover. Long-press a photo to make it the cover.</Text>
            <View style={styles.grid}>
              {photos.map((p, i) => (
                <Pressable key={p.uri + i} style={styles.tile} onLongPress={() => setPhotos(list => [list[i], ...list.filter((_, k) => k !== i)])}>
                  <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  {i === 0 && <View style={styles.cover}><Text style={styles.coverText}>Cover</Text></View>}
                  <Pressable style={styles.remove} hitSlop={8} onPress={() => setPhotos(list => list.filter((_, k) => k !== i))} accessibilityLabel="Remove photo">
                    <Icon name="close" size={13} color={colors.white} />
                  </Pressable>
                </Pressable>
              ))}
            </View>
            <View style={styles.twoButtons}>
              <View style={{ flex: 1 }}><Button title="Take photo" variant="outline" onPress={() => addPhotos('camera')} /></View>
              <View style={{ flex: 1 }}><Button title="Choose photos" onPress={() => addPhotos('library')} /></View>
            </View>
            <Text style={styles.hint}>{photos.length} of {MAX_PHOTOS} photos</Text>

            <Text style={[styles.label, { marginTop: 14 }]}>Video tour (recommended)</Text>
            <Text style={styles.text}>Film a short vertical walk-through (under two minutes). It plays like a reel in the feed and in Tours.</Text>
            {video ? (
              <View style={styles.videoRow}>
                <Icon name="play" size={22} color={colors.brand} />
                <Text style={{ flex: 1, color: colors.ink, fontWeight: '600' }}>Video added · {Math.round(video.size / 1024 / 1024)} MB</Text>
                <Pressable onPress={() => setVideo(null)} hitSlop={8}><Text style={{ color: colors.alert, fontWeight: '700' }}>Remove</Text></Pressable>
              </View>
            ) : (
              <View style={styles.twoButtons}>
                <View style={{ flex: 1 }}><Button title="Record video" variant="outline" onPress={() => chooseVideo('camera')} /></View>
                <View style={{ flex: 1 }}><Button title="Choose video" variant="outline" onPress={() => chooseVideo('library')} /></View>
              </View>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <Chips label="How to show the price" options={PRICE_MODES} value={form.priceDisplay} onChange={v => set('priceDisplay', v)} />
            {form.priceDisplay !== 'contact' && (
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Field label={form.priceDisplay === 'range' ? 'From ($)' : 'Asking price ($)'} value={form.price} onChangeText={v => set('price', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="850000" />
                </View>
                {form.priceDisplay === 'range' && (
                  <View style={{ flex: 1 }}>
                    <Field label="To ($)" value={form.priceMax} onChangeText={v => set('priceMax', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="900000" />
                  </View>
                )}
              </View>
            )}
            <Field label="Headline (optional)" value={form.headline} onChangeText={v => set('headline', v)} placeholder={autoTitle} maxLength={120} />
            <Field
              label="Describe your home"
              value={form.description}
              onChangeText={v => set('description', v)}
              multiline
              style={styles.textarea}
              placeholder="What makes it special? The street, the light, the walk to the station, recent updates…"
              maxLength={5000}
            />
            <Text style={styles.hint}>{form.description.trim().length < 40 ? `${40 - form.description.trim().length} more characters needed` : 'Looks good'}</Text>
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.text}>You don’t need a solicitor or conveyancer to list, except in NSW, where your contract of sale must be ready before you advertise. You do need one before you accept an offer, because the agreed deal goes to them to prepare the contract.</Text>
            <Chips options={[{ value: 'now', label: 'Add now' }, { value: 'list', label: 'Choose from our list' }, { value: 'later', label: 'Add later' }] as const}
              value={form.solicitor_choice} onChange={v => set('solicitor_choice', v)} />
            {form.solicitor_choice === 'now' && (
              <>
                <Field label="Solicitor or conveyancer name" value={form.solicitor_name} onChangeText={v => set('solicitor_name', v)} />
                <Field label="Firm (optional)" value={form.solicitor_firm} onChangeText={v => set('solicitor_firm', v)} />
                <Field label="Email" value={form.solicitor_email} onChangeText={v => set('solicitor_email', v)} autoCapitalize="none" keyboardType="email-address" />
                <Field label="Phone (optional)" value={form.solicitor_phone} onChangeText={v => set('solicitor_phone', v)} keyboardType="phone-pad" />
                <Field label="Licence number (optional)" value={form.solicitor_licence} onChangeText={v => set('solicitor_licence', v)} />
              </>
            )}
            {form.solicitor_choice === 'list' && (
              <View style={styles.disclaimer} accessibilityRole="summary">
                <Text style={styles.reviewTitle}>Recommended solicitors</Text>
                <Text style={styles.hint}>These firms are suggestions only. You’re free to use any solicitor or conveyancer you choose. Houzeey isn’t a law firm and doesn’t give legal advice. Each firm is independent of Houzeey and is responsible for its own advice and work. Please check their fees and terms with them directly.</Text>
                {firms?.some(f => f.referral_fee) && <Text style={styles.hint}>Houzeey may receive a referral fee from some firms on this list.</Text>}
              </View>
            )}
            {form.solicitor_choice === 'list' && (
              firms === null ? <Text style={styles.hint}>Loading the list…</Text>
                : !firms.length ? <Text style={styles.text}>Our list is empty for now. Choose “Add now” to type in your own, or add one later.</Text>
                  : firms.map(f => {
                    const on = form.solicitor_directory_id === f.id;
                    return (
                      <Pressable key={f.id} style={[styles.firm, on && styles.firmOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}
                        onPress={async () => {
                          if (on) return;
                          const ok = await confirmAction('Choose this firm?', `You’re choosing ${f.firm}. They’re an independent firm, not part of Houzeey. Continue?`, 'Continue', false);
                          if (ok) set('solicitor_directory_id', f.id);
                        }}>
                        <Text style={styles.reviewTitle}>{f.firm}</Text>
                        <Text style={styles.hint}>{f.contact_name}{f.phone ? ` · ${f.phone}` : ''}</Text>
                        <Text style={styles.hint}>Serves {f.states.join(', ')}{f.suburbs ? ` · ${f.suburbs}` : ''}</Text>
                        {f.website && <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(f.website!)}>Visit their website ↗</Text>}
                      </Pressable>
                    );
                  })
            )}
          </>
        )}

        {step === 4 && (
          <>
            <View style={styles.review}>
              <View style={styles.reviewImg}>
                {photos[0] ? <Image source={{ uri: photos[0].uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Icon name="house" size={34} color={colors.white} />}
              </View>
              <Text style={styles.reviewPrice}>{priceLine}</Text>
              <Text style={styles.reviewTitle}>{form.headline.trim() || autoTitle}</Text>
              <Text style={styles.text}>{form.address}, {form.suburb} {form.state} {form.postcode}</Text>
              <Text style={styles.hint}>
                {photos.length} photo{photos.length === 1 ? '' : 's'}{video ? ' · video tour' : ''} · solicitor: {form.solicitor_choice === 'now' ? form.solicitor_name || 'added' : form.solicitor_choice === 'list' ? 'from our list' : 'adding later'}
              </Text>
            </View>
            {!publishable && stateNote}
            {!publishable && <Text style={styles.text}>Your listing will be saved as a private draft. Only you can see it until it can be published.</Text>}
            <View style={styles.confirm}>
              <Switch value={form.confirm} onValueChange={v => set('confirm', v)} trackColor={{ true: colors.brand }} />
              <Text style={styles.confirmText}>I own this property or am authorised to sell it, and the details are accurate.</Text>
            </View>
          </>
        )}

        <ErrorText>{error}</ErrorText>
        {!!progress && <Text style={styles.progressText}>{progress}</Text>}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {step > 0 && !listingId && (
          <View style={{ flex: 1 }}><Button title="Back" variant="outline" onPress={() => { setError(''); setStep(s => s - 1); }} disabled={busy} /></View>
        )}
        {step === STEPS.length - 1 && publishable && !listingId && (
          <View style={{ flex: 1 }}><Button title="Save draft" variant="outline" onPress={() => next(true)} disabled={busy} /></View>
        )}
        <View style={{ flex: 2 }}>
          <Button
            title={listingId ? 'Try video again' : step === STEPS.length - 1 ? (publishable ? 'Publish my listing' : 'Save as draft') : 'Continue'}
            onPress={listingId ? () => submit() : () => next()}
            loading={busy}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 4, paddingHorizontal: 18, paddingTop: 10 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line },
  barOn: { backgroundColor: colors.brand },
  wrap: { padding: 18, gap: 14, paddingBottom: 30 },
  stepCount: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  h1: { fontFamily: serif, fontSize: 26, color: colors.ink, textAlign: 'center' },
  text: { fontSize: 14.5, color: colors.muted, lineHeight: 20 },
  hint: { fontSize: 13, color: colors.muted },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 13, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  firm: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.md, padding: 12, gap: 2 },
  firmOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  disclaimer: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, gap: 4, marginBottom: 4 },
  link: { color: colors.brand, fontWeight: '600', marginTop: 4 },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  counters: { flexDirection: 'row', gap: 10 },
  counter: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 10, alignItems: 'center', gap: 6 },
  counterLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  counterBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  counterSign: { fontSize: 20, color: colors.brand, fontWeight: '700', lineHeight: 22 },
  counterValue: { fontSize: 18, fontWeight: '800', color: colors.ink, minWidth: 18, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '31.5%', aspectRatio: 1, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.bgAlt },
  cover: { position: 'absolute', left: 6, bottom: 6, backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  coverText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  remove: { position: 'absolute', top: 5, right: 5, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12, padding: 5 },
  twoButtons: { flexDirection: 'row', gap: 10 },
  videoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  textarea: { height: 150, paddingTop: 12, textAlignVertical: 'top' },
  review: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 14, gap: 6 },
  reviewImg: { height: 180, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  reviewPrice: { fontSize: 22, fontWeight: '800', color: colors.ink },
  reviewTitle: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  confirm: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  confirmText: { flex: 1, fontSize: 14.5, color: colors.ink, lineHeight: 20 },
  note: { backgroundColor: '#fff7e6', borderRadius: radius.md, padding: 12, gap: 10 },
  noteText: { fontSize: 14.5, color: '#5c3b00', lineHeight: 20 },
  progressText: { fontSize: 14.5, color: colors.brand, fontWeight: '700', textAlign: 'center' },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.bg },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14, backgroundColor: colors.bg },
});
