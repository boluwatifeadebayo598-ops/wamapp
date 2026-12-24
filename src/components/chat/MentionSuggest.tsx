import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '../Avatar';
import type { MentionGroup, MentionPerson } from '../../lib/chatV2';
import { colors, font } from '../../theme/tokens';

/** Suggestions that pop up above the composer while typing "@…": groups first (@everyone, @managers…), then people in this chat. */
export function MentionSuggest({ people, groups, onPickPerson, onPickGroup }: { people: MentionPerson[]; groups: MentionGroup[]; onPickPerson: (p: MentionPerson) => void; onPickGroup: (g: MentionGroup) => void }) {
  if (!people.length && !groups.length) return null;
  return (
    <View style={st.box} accessibilityLabel="Mention suggestions">
      {groups.slice(0, 4).map((g) => (
        <Pressable key={g.token} style={st.row} onPress={() => onPickGroup(g)} accessibilityRole="button">
          <View style={st.gi}>
            <Ionicons name="megaphone-outline" size={16} color={colors.teal} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.name}>@{g.label}</Text>
            <Text style={st.sub} numberOfLines={1}>{g.hint}</Text>
          </View>
        </Pressable>
      ))}
      {people.slice(0, 5).map((p) => (
        <Pressable key={p.id} style={st.row} onPress={() => onPickPerson(p)} accessibilityRole="button">
          <Avatar initials={p.initials || p.name.slice(0, 2).toUpperCase()} userId={p.id} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={st.name}>{p.name}</Text>
            {p.role ? <Text style={st.sub}>{p.role}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  box: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 4, maxHeight: 280 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  gi: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.tealMist, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.semibold, fontSize: 14.5, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 11.5, color: colors.muted },
});
