import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '../Avatar';
import { EmptyNote, Sheet } from './ui';
import { colors, font } from '../../theme/tokens';

export type WhoGroup = { title: string; users: { id: string; name: string; initials?: string | null }[] };

/** A short list of people: who reacted, who voted, who has seen a message. */
export function WhoSheet({ visible, title, groups, loading, emptyText, onClose, footer }: { visible: boolean; title: string; groups: WhoGroup[]; loading?: boolean; emptyText?: string; onClose: () => void; footer?: string }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} maxHeight={0.7}>
      {loading ? <ActivityIndicator color={colors.teal} style={{ marginVertical: 24 }} /> : null}
      {!loading && groups.every((g) => g.users.length === 0) ? <EmptyNote icon="people-outline" title={emptyText ?? 'Nobody yet'} /> : null}
      <ScrollView>
        {groups.map((g) =>
          g.users.length ? (
            <View key={g.title} style={{ marginBottom: 10 }}>
              <Text style={st.gt}>{g.title}</Text>
              {g.users.map((u) => (
                <View key={`${g.title}${u.id}`} style={st.row}>
                  <Avatar initials={u.initials || u.name.slice(0, 2).toUpperCase()} userId={u.id} size={34} />
                  <Text style={st.name}>{u.name}</Text>
                </View>
              ))}
            </View>
          ) : null,
        )}
        {footer ? <Text style={st.footer}>{footer}</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

const st = StyleSheet.create({
  gt: { fontFamily: font.bold, fontSize: 12, letterSpacing: 0.6, color: colors.muted, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  name: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
  footer: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 6, textAlign: 'center' },
});
