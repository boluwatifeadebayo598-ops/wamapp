import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { splitNotePhoto } from '../lib/ticketAttachment';
import { signTicketPhoto } from '../lib/ticketPhoto';
import { colors, font, radius } from '../theme/tokens';

export type TimelineEvent = { label: string; at: string; note: string };

/** The photo a worker attached to a note (signed on demand; private bucket). */
function NotePhoto({ path }: { path: string }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void signTicketPhoto(path).then((u) => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [path]);
  return uri ? (
    <Image source={{ uri }} style={styles.photo} resizeMode="cover" accessibilityLabel="Attached photo" />
  ) : (
    <View style={[styles.photo, { backgroundColor: colors.soft }]} />
  );
}

export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <View style={styles.wrap}>
      {events.map((ev, i) => {
        const { text, path } = splitNotePhoto(ev.note);
        return (
        <View key={`${ev.label}-${i}`} style={styles.item}>
          <View style={styles.rail}>
            <View style={[styles.dot, i === 0 && styles.dotActive]} />
            {i < events.length - 1 ? <View style={styles.line} /> : null}
          </View>
          <View style={styles.body}>
            <View style={styles.top}>
              <Text style={styles.label}>{ev.label}</Text>
              <Text style={styles.at}>{ev.at}</Text>
            </View>
            {text ? <Text style={styles.note}>{text}</Text> : null}
            {path ? <NotePhoto path={path} /> : null}
          </View>
        </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 0 },
  item: { flexDirection: 'row', gap: 12, minHeight: 64 },
  rail: { alignItems: 'center', width: 16 },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.line,
    marginTop: 4,
  },
  dotActive: { backgroundColor: colors.teal },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 4 },
  body: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    marginBottom: 10,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, flex: 1 },
  at: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  photo: { width: 160, height: 160, borderRadius: radius.sm, marginTop: 8 },
  note: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 6, lineHeight: 18 },
});
