import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from './ui';
import { colors, font, radius } from '../../theme/tokens';

/** Create a poll: a question, 2-10 options, optionally "pick many". The database decides who may create polls in this chat. */
export function PollCreateSheet({ visible, onClose, onCreate }: { visible: boolean; onClose: () => void; onCreate: (q: string, options: string[], multi: boolean) => Promise<string | null> }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const [multi, setMulti] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const clean = opts.map((o) => o.trim()).filter(Boolean);
  const ok = q.trim().length > 0 && clean.length >= 2;

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setErr(null);
    const e = await onCreate(q.trim(), clean, multi);
    setBusy(false);
    if (e) setErr(e);
    else {
      setQ('');
      setOpts(['', '']);
      setMulti(false);
      onClose();
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="New poll" keyboard maxHeight={0.9}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <TextInput style={st.input} placeholder="Ask a question" placeholderTextColor={colors.muted} value={q} onChangeText={setQ} maxLength={200} multiline />
        {opts.map((o, i) => (
          <View key={i} style={st.optRow}>
            <TextInput
              style={[st.input, { flex: 1, marginBottom: 0 }]}
              placeholder={`Option ${i + 1}`}
              placeholderTextColor={colors.muted}
              value={o}
              maxLength={100}
              onChangeText={(t) => setOpts((p) => p.map((x, j) => (j === i ? t : x)))}
            />
            {opts.length > 2 ? (
              <Pressable onPress={() => setOpts((p) => p.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Remove option">
                <Ionicons name="close-circle" size={22} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        ))}
        {opts.length < 10 ? (
          <Pressable onPress={() => setOpts((p) => [...p, ''])} style={st.add}>
            <Ionicons name="add-circle-outline" size={18} color={colors.teal} />
            <Text style={st.addText}>Add option</Text>
          </Pressable>
        ) : null}
        <View style={st.multi}>
          <Text style={st.multiText}>Allow picking more than one</Text>
          <Switch value={multi} onValueChange={setMulti} trackColor={{ true: colors.teal, false: colors.line }} />
        </View>
        {err ? <Text style={st.err}>{err}</Text> : null}
        <Pressable onPress={submit} disabled={!ok || busy} style={[st.btn, (!ok || busy) && { opacity: 0.45 }]} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.btnText}>Post poll</Text>}
        </Pressable>
      </ScrollView>
    </Sheet>
  );
}

const st = StyleSheet.create({
  input: { backgroundColor: colors.bg, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 11, fontFamily: font.regular, fontSize: 15, color: colors.ink, marginBottom: 10 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  addText: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  multi: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  multiText: { fontFamily: font.medium, fontSize: 14, color: colors.ink },
  err: { fontFamily: font.regular, fontSize: 13, color: colors.danger, marginBottom: 8 },
  btn: { backgroundColor: colors.teal, borderRadius: radius.full, alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  btnText: { fontFamily: font.bold, fontSize: 15, color: '#fff' },
});
