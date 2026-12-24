import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  /** Friendly message. Renders nothing when null / empty. */
  error: string | null | undefined;
  onRetry: () => void;
  /**
   * true  -> the list still has rows from an earlier load: show a slim banner above them.
   * false -> nothing to show: show a full error card instead of the empty state.
   */
  hasData?: boolean;
  title?: string;
};

/** Shared error state for failed list queries: message + Retry. Use instead of an empty state when `error` is set. */
export function LoadErrorState({ error, onRetry, hasData = false, title = 'Couldn’t load this' }: Props) {
  if (!error) return null;
  if (hasData) {
    return (
      <View style={styles.banner} accessibilityRole="alert">
        <Text style={styles.bannerText} numberOfLines={2}>
          {error} Showing the last loaded list.
        </Text>
        <Pressable onPress={onRetry} style={styles.bannerBtn} accessibilityRole="button" accessibilityLabel="Retry">
          <Text style={styles.bannerBtnText}>Retry</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.card} accessibilityRole="alert">
      <View style={styles.iconWrap}>
        <Icon name="info" size={22} color={colors.warning} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{error}</Text>
      <Pressable onPress={onRetry} style={styles.btn} accessibilityRole="button" accessibilityLabel="Retry">
        <Text style={styles.btnText}>Retry</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    marginVertical: 12,
    gap: 8,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.softWarn,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  btn: {
    marginTop: 6,
    backgroundColor: colors.teal,
    borderRadius: radius.full,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  btnText: { fontFamily: font.semibold, fontSize: 14, color: '#fff' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.softWarn,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  bannerText: { flex: 1, fontFamily: font.regular, fontSize: 12, color: colors.warning },
  bannerBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.teal },
  bannerBtnText: { fontFamily: font.semibold, fontSize: 12, color: '#fff' },
});
