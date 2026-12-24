import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, font, radius, shadow } from '../theme/tokens';
import { Icon } from './Icon';

export function BackLink({
  label = 'Back',
  href,
  showChevron = true,
}: {
  label?: string;
  href?: string;
  showChevron?: boolean;
}) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => (href ? router.push(href as never) : router.back())}
      style={styles.wrap}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.btn}>
        <Icon name="back" size={20} color={colors.ink} />
      </View>
      {!showChevron ? null : label && label !== 'Back' && !label.startsWith('←') ? (
        <Text style={styles.label}>{label}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  btn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  label: { fontFamily: font.medium, fontSize: 14, color: colors.teal },
});
