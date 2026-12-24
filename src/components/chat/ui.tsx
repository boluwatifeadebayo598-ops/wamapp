import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatKind } from '../../data/mock';
import { useGroupAvatars } from '../../lib/groupAvatar';
import { colors, font, radius } from '../../theme/tokens';

type IonName = React.ComponentProps<typeof Ionicons>['name'];

// ------------------------------------------------------------------------------------------------ kinds

/** One look per kind of chat: a rounded tile with an icon, so a person sees at a glance what a chat is. */
export const KIND_STYLE: Record<ChatKind, { icon: IonName; bg: string; fg: string; label: string }> = {
  general: { icon: 'business-outline', bg: colors.teal, fg: '#fff', label: 'Company' },
  branch: { icon: 'location-outline', bg: colors.softGold, fg: colors.goldDeep, label: 'Branch' },
  department: { icon: 'people-outline', bg: colors.tealMist, fg: colors.tealDark, label: 'Department' },
  restricted: { icon: 'lock-closed-outline', bg: colors.softPurple, fg: colors.purple, label: 'Private' },
  group: { icon: 'chatbubbles-outline', bg: colors.softOrange, fg: '#C2410C', label: 'Group' },
  dm: { icon: 'person-outline', bg: colors.soft, fg: colors.teal, label: 'Direct' },
};

export function KindTile({ kind, size = 46, channelId }: { kind: ChatKind; size?: number; channelId?: string }) {
  const k = KIND_STYLE[kind] ?? KIND_STYLE.group;
  const pictures = useGroupAvatars();
  const picture = channelId ? pictures[channelId] : undefined;
  if (picture) {
    return <Image source={{ uri: picture }} style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: k.bg }} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: k.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={k.icon} size={size * 0.5} color={k.fg} />
    </View>
  );
}

export function Glyph({ name, size = 20, color = colors.ink }: { name: IonName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

// ------------------------------------------------------------------------------------------------ badges
/** WhatsApp-style unread bubble. */
export const UNREAD_GREEN = '#25D366';

export function UnreadBadge({ count, muted, mention }: { count: number; muted?: boolean; mention?: boolean }) {
  if (count <= 0 && !mention) return null;
  const text = count > 999 ? '999+' : String(count);
  const at = mention && !muted ? (
    <View style={[s.badge, s.badgeMention, count > 0 && { minWidth: 20, paddingHorizontal: 5 }]}>
      <Text style={s.badgeText}>@</Text>
    </View>
  ) : null;
  if (count <= 0) return at;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {at}
      <View style={[s.badge, muted ? s.badgeMuted : s.badgeOn]}>
        <Text style={[s.badgeText, muted && { color: colors.muted }]}>{text}</Text>
      </View>
    </View>
  );
}

export function Pill({ label, icon, onPress, tone = 'soft' }: { label: string; icon?: IonName; onPress?: () => void; tone?: 'soft' | 'teal' }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.pill, tone === 'teal' && s.pillTeal, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? <Ionicons name={icon} size={15} color={tone === 'teal' ? '#fff' : colors.teal} /> : null}
      <Text style={[s.pillText, tone === 'teal' && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

// ------------------------------------------------------------------------------------------------ bottom sheet

/**
 * Bottom sheet used for message actions, chat info pickers, profile card, forward, polls ...
 * Slides up over a dimmed backdrop; tap the backdrop (or Android back) to close. No third-party library.
 */
export function Sheet({
  visible,
  onClose,
  children,
  title,
  keyboard,
  maxHeight = 0.86,
  style,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  /** Lift the sheet above the keyboard (sheets with a text field). */
  keyboard?: boolean;
  maxHeight?: number;
  style?: ViewStyle;
}) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const y = useRef(new Animated.Value(visible ? 0 : 1)).current;
  const h = Dimensions.get('window').height;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(y, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(y, { toValue: 1, duration: 160, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, y]);

  if (!mounted) return null;
  const body = (
    <Animated.View
      style={[
        s.sheet,
        { maxHeight: h * maxHeight, paddingBottom: Math.max(insets.bottom, 12) + 8, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, h] }) }] },
        style,
      ]}
    >
      <View style={s.grab} />
      {title ? <Text style={s.sheetTitle}>{title}</Text> : null}
      {children}
    </Animated.View>
  );
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close" />
      {keyboard ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.kav} pointerEvents="box-none">
          {body}
        </KeyboardAvoidingView>
      ) : (
        <View style={s.kav} pointerEvents="box-none">
          {body}
        </View>
      )}
    </Modal>
  );
}

export function SheetRow({
  icon,
  label,
  sub,
  onPress,
  danger,
  right,
  disabled,
}: {
  icon?: IonName;
  label: string;
  sub?: string;
  onPress?: () => void;
  danger?: boolean;
  right?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      style={({ pressed }) => [s.sheetRow, pressed && { backgroundColor: colors.bg }, disabled && { opacity: 0.45 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? (
        <View style={[s.sheetIcon, danger && { backgroundColor: colors.softDanger }]}>
          <Ionicons name={icon} size={19} color={danger ? colors.danger : colors.teal} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[s.sheetRowText, danger && { color: colors.danger }]}>{label}</Text>
        {sub ? <Text style={s.sheetRowSub}>{sub}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function EmptyNote({ icon = 'chatbubble-ellipses-outline', title, body }: { icon?: IonName; title: string; body?: string }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Ionicons name={icon} size={26} color={colors.teal} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      {body ? <Text style={s.emptyBody}>{body}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  badge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  badgeOn: { backgroundColor: UNREAD_GREEN },
  badgeMention: { backgroundColor: colors.gold },
  badgeMuted: { backgroundColor: colors.segTrack },
  badgeText: { color: '#fff', fontFamily: font.bold, fontSize: 11 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.soft,
  },
  pillTeal: { backgroundColor: colors.teal },
  pillText: { fontFamily: font.semibold, fontSize: 12.5, color: colors.teal },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(26,28,30,0.45)' },
  kav: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  grab: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 10 },
  sheetTitle: { fontFamily: font.bold, fontSize: 16, color: colors.ink, marginBottom: 6, paddingHorizontal: 4 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 6, borderRadius: 12 },
  sheetIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  sheetRowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
  sheetRowSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 28 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink, textAlign: 'center' },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
