import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { api, SITE_URL, type LiveMessage, type LiveRoom } from '@/lib/api';
import { colors, radius } from '@/lib/theme';

// Plays the owner's stream (Cloudflare Stream, WebRTC/WHEP) in a small web page.
// Watching only: the app never uses the camera here. Owners go live from the website.
function playerHtml(url: string) {
  const safeUrl = JSON.stringify(url).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#0f1d24;color:#fff;font-family:-apple-system,Roboto,sans-serif}
video{width:100%;height:100%;object-fit:contain;background:#0f1d24}
#msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px}
#snd{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);background:#1b6570;color:#fff;border:0;border-radius:999px;padding:12px 18px;font-size:15px;font-weight:700;display:none}
#live{position:absolute;top:10px;left:10px;background:#e0245e;font-weight:800;font-size:12px;padding:3px 8px;border-radius:5px;display:none}</style></head>
<body><video id="v" autoplay playsinline muted></video><div id="msg">Connecting to the live video…</div><span id="live">● LIVE</span><button id="snd">Tap for sound</button>
<script>
const URL_=${safeUrl};const v=document.getElementById('v'),msg=document.getElementById('msg'),snd=document.getElementById('snd'),live=document.getElementById('live');
snd.onclick=()=>{v.muted=false;v.play();snd.style.display='none'};
function ice(pc){return new Promise(r=>{if(pc.iceGatheringState==='complete')return r();const t=setTimeout(r,2500);pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);r()}})})}
async function start(){
  const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}],bundlePolicy:'max-bundle'});
  pc.addTransceiver('video',{direction:'recvonly'});pc.addTransceiver('audio',{direction:'recvonly'});
  const s=new MediaStream();pc.ontrack=e=>{s.addTrack(e.track);v.srcObject=s};
  try{
    await pc.setLocalDescription(await pc.createOffer());await ice(pc);
    const r=await fetch(URL_,{method:'POST',headers:{'Content-Type':'application/sdp'},body:pc.localDescription.sdp});
    if(!r.ok)throw new Error(r.status);
    await pc.setRemoteDescription({type:'answer',sdp:await r.text()});
    msg.style.display='none';live.style.display='block';if(v.muted)snd.style.display='block';
    pc.onconnectionstatechange=()=>{if(['failed','disconnected'].includes(pc.connectionState)){pc.close();msg.style.display='flex';live.style.display='none';setTimeout(start,3000)}};
  }catch(e){pc.close();setTimeout(start,4000)}
}
start();
</script></body></html>`;
}

function Stage({ room, height }: { room: LiveRoom; height: number }) {
  const source = useMemo(() => (room.play_url ? { html: playerHtml(room.play_url), baseUrl: SITE_URL } : null), [room.play_url]);
  if (room.is_owner) {
    return (
      <View style={[styles.stage, styles.stageMsg, { height }]}>
        <Text style={styles.stageTitle}>Go live from your browser</Text>
        <Text style={styles.stageText}>Houzeey Live streams from the Houzeey website. Open it in Safari or Chrome on this phone, then tap Go live.</Text>
        <Pressable style={styles.btn} onPress={() => Linking.openURL(`${SITE_URL}/live/${room.id}`)}>
          <Text style={styles.btnText}>Open in browser</Text>
        </Pressable>
      </View>
    );
  }
  if (!room.can_watch) {
    return (
      <View style={[styles.stage, styles.stageMsg, { height }]}>
        <Text style={styles.stageTitle}>{room.reason === 'blocked' ? 'You can’t join this live open home' : 'Verify your ID to watch'}</Text>
        <Text style={styles.stageText}>{room.reason === 'blocked' ? 'The owner has removed you from their live open homes.' : 'Live open homes are only for buyers with a verified ID.'}</Text>
        {room.reason !== 'blocked' && (
          <Pressable style={styles.btn} onPress={() => router.push('/verify-identity')}><Text style={styles.btnText}>Verify my ID</Text></Pressable>
        )}
      </View>
    );
  }
  if (room.status === 'ended') {
    return <View style={[styles.stage, styles.stageMsg, { height }]}><Text style={styles.stageTitle}>This live open home has finished</Text></View>;
  }
  if (!source) {
    const when = new Date(room.starts_at).toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
    return (
      <View style={[styles.stage, styles.stageMsg, { height }]}>
        <Text style={styles.stageTitle}>Starting {when}</Text>
        <Text style={styles.stageText}>Keep this screen open. The video starts here when the owner goes live.</Text>
      </View>
    );
  }
  return (
    <View style={[styles.stage, { height }]}>
      <WebView
        source={source}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        style={{ backgroundColor: '#0f1d24' }}
      />
    </View>
  );
}

export default function LiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState<LiveRoom | null>(null);
  const [missing, setMissing] = useState(false);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState<{ messageId?: number } | null>(null);
  const [reason, setReason] = useState('');
  const lastId = useRef(0);
  const listRef = useRef<FlatList<LiveMessage>>(null);

  const loadRoom = useCallback(() => api.live.get(id).then(setRoom).catch(e => { if (e.status === 404) setMissing(true); }), [id]);
  const loadChat = useCallback(() => api.live.chat(id, lastId.current).then(data => {
    if (!data.messages.length) return;
    lastId.current = data.messages[data.messages.length - 1].id;
    setMessages(list => [...list, ...data.messages].slice(-300));
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
  }).catch(() => {}), [id]);

  useEffect(() => {
    loadRoom();
    const timer = setInterval(loadRoom, 6000);
    return () => clearInterval(timer);
  }, [loadRoom]);

  const chatOpen = !!room && (room.is_owner || room.can_watch);
  useEffect(() => {
    if (!chatOpen) return;
    loadChat();
    const timer = setInterval(loadChat, 2500);
    return () => clearInterval(timer);
  }, [chatOpen, loadChat]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setError('');
    try {
      await api.live.send(id, body);
      setText('');
      loadChat();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function sendReport() {
    if (!reason.trim() || !report) return;
    try {
      await api.live.report(id, reason.trim(), report.messageId);
      setReport(null);
      setReason('');
      Alert.alert('Report sent', 'Thanks. Houzeey will check your report.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function messageMenu(m: LiveMessage) {
    if (!room) return;
    if (room.is_owner && !m.is_owner && m.user_id) {
      Alert.alert(m.name, m.body, [
        { text: 'Remove message', onPress: () => api.live.hide(id, m.id).then(() => setMessages(l => l.filter(x => x.id !== m.id))).catch(e => setError(e.message)) },
        { text: 'Block', style: 'destructive', onPress: () => api.live.block(id, m.user_id!).then(() => setMessages(l => l.filter(x => x.user_id !== m.user_id))).catch(e => setError(e.message)) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    } else if (!room.is_owner && !m.mine) {
      Alert.alert(m.name, m.body, [
        { text: 'Report message', onPress: () => setReport({ messageId: m.id }) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  }

  if (missing) {
    return (
      <View style={styles.center}>
        <Text style={styles.errTitle}>Live open home not found</Text>
        <Text style={styles.muted}>It may have been removed, or you weren’t invited.</Text>
      </View>
    );
  }
  if (!room) return <ActivityIndicator style={{ flex: 1 }} color={colors.brand} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stage room={room} height={Math.round(width * 9 / 16)} />
      <View style={styles.head}>
        <Text style={styles.place} numberOfLines={1}>Home in {room.listing.suburb}, {room.listing.state}</Text>
        {!room.is_owner && (
          <Pressable onPress={() => setReport({})} hitSlop={8}><Text style={styles.link}>Report stream</Text></Pressable>
        )}
      </View>
      {report && (
        <View style={styles.report}>
          <Text style={styles.reportLabel}>{report.messageId ? 'What’s wrong with this message?' : 'What’s wrong with this live stream?'}</Text>
          <TextInput accessibilityLabel={report.messageId ? "What’s wrong with this message?" : "What’s wrong with this live stream?"} style={styles.reportInput} value={reason} onChangeText={setReason} maxLength={1000} multiline placeholderTextColor={colors.muted} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable style={[styles.btnSm, !reason.trim() && { opacity: 0.4 }]} disabled={!reason.trim()} onPress={sendReport}><Text style={styles.btnText}>Send report</Text></Pressable>
            <Pressable style={styles.btnSmOutline} onPress={() => { setReport(null); setReason(''); }}><Text style={styles.btnOutlineText}>Cancel</Text></Pressable>
          </View>
        </View>
      )}
      {chatOpen ? (
        <>
          <FlatList
            ref={listRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 14, gap: 8 }}
            data={messages}
            keyExtractor={m => String(m.id)}
            ListEmptyComponent={<Text style={styles.muted}>No questions yet. Ask the owner anything.</Text>}
            renderItem={({ item: m }) => (
              <Pressable onLongPress={() => messageMenu(m)} delayLongPress={350}>
                <Text style={styles.msg}>
                  <Text style={[styles.msgName, m.is_owner && { color: colors.brand }]}>{m.mine ? 'You' : m.name} </Text>{m.body}
                </Text>
              </Pressable>
            )}
          />
          <Text style={styles.hint}>{room.is_owner ? 'Press and hold a message to remove it or block the person.' : 'Press and hold a message to report it.'}</Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          {room.status !== 'ended' && (
            <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
              <TextInput accessibilityLabel={room.is_owner ? 'Answer a question' : 'Ask a question'}
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder={room.is_owner ? 'Answer a question…' : 'Ask a question…'}
                placeholderTextColor={colors.muted}
                maxLength={300}
                onSubmitEditing={send}
                returnKeyType="send"
              />
              <Pressable onPress={send} disabled={!text.trim()} hitSlop={8}>
                <Text style={[styles.send, !text.trim() && { opacity: 0.4 }]}>Send</Text>
              </Pressable>
            </View>
          )}
        </>
      ) : <View style={{ flex: 1 }} />}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  errTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  stage: { backgroundColor: '#0f1d24', width: '100%' },
  stageMsg: { alignItems: 'center', justifyContent: 'center', padding: 20, gap: 8 },
  stageTitle: { color: colors.white, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  stageText: { color: '#cfe1e6', fontSize: 14, textAlign: 'center' },
  btn: { backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 11, marginTop: 6 },
  btnText: { color: colors.white, fontWeight: '700', fontSize: 15 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, gap: 10 },
  place: { flex: 1, fontSize: 15.5, fontWeight: '700', color: colors.ink },
  link: { color: colors.muted, textDecorationLine: 'underline', fontSize: 13.5 },
  report: { padding: 14, gap: 8, backgroundColor: colors.bgAlt },
  reportLabel: { fontWeight: '700', color: colors.ink },
  reportInput: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 10, minHeight: 70, color: colors.ink, backgroundColor: colors.bg, textAlignVertical: 'top' },
  btnSm: { backgroundColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  btnSmOutline: { borderWidth: 1.5, borderColor: colors.brand, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  btnOutlineText: { color: colors.brand, fontWeight: '700', fontSize: 15 },
  muted: { color: colors.muted, fontSize: 14.5, textAlign: 'center' },
  msg: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  msgName: { fontWeight: '700' },
  hint: { fontSize: 12, color: colors.muted, paddingHorizontal: 14, paddingBottom: 4 },
  error: { color: colors.alert, paddingHorizontal: 14, paddingBottom: 6 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 14, height: 44, fontSize: 15, color: colors.ink },
  send: { color: colors.brand, fontWeight: '700', fontSize: 16 },
});
