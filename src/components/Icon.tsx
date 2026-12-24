import React from 'react';
import { View, ViewStyle } from 'react-native';
import { Ionicons, Feather } from '@expo/vector-icons';
import { colors } from '../theme/tokens';

export type IconName =
  | 'home'
  | 'team'
  | 'requests'
  | 'tickets'
  | 'chats'
  | 'bell'
  | 'back'
  | 'chevron'
  | 'search'
  | 'plus'
  | 'map'
  | 'globe'
  | 'user'
  | 'users'
  | 'clipboard'
  | 'ticket'
  | 'chat'
  | 'alert'
  | 'award'
  | 'edit'
  | 'file'
  | 'download'
  | 'check'
  | 'hash'
  | 'megaphone'
  | 'clock'
  | 'building'
  | 'send'
  | 'paperclip'
  | 'image'
  | 'camera'
  | 'more'
  | 'filter'
  | 'info'
  | 'star'
  | 'trash'
  | 'settings'
  | 'shield'
  | 'phone'
  | 'videocam'
  | 'mic'
  | 'mic-off'
  | 'call-end'
  | 'person-add'
  | 'speaker'
  | 'speaker-off'
  | 'bluetooth'
  | 'earpiece'
  | 'camera-flip'
  | 'videocam-off'
  | 'calendar'
  | 'close';

const ion: Partial<Record<IconName, keyof typeof Ionicons.glyphMap>> = {
  home: 'home-outline',
  team: 'people-outline',
  requests: 'clipboard-outline',
  tickets: 'pricetag-outline',
  chats: 'chatbubble-ellipses-outline',
  bell: 'notifications-outline',
  back: 'chevron-back',
  chevron: 'chevron-forward',
  search: 'search',
  plus: 'add',
  map: 'location-outline',
  globe: 'globe-outline',
  user: 'person-outline',
  users: 'people-outline',
  clipboard: 'clipboard-outline',
  ticket: 'pricetag-outline',
  chat: 'chatbubble-outline',
  alert: 'warning-outline',
  award: 'ribbon-outline',
  edit: 'create-outline',
  file: 'document-text-outline',
  download: 'download-outline',
  check: 'checkmark',
  hash: 'grid-outline',
  megaphone: 'megaphone-outline',
  clock: 'time-outline',
  building: 'business-outline',
  send: 'send',
  paperclip: 'attach',
  image: 'image-outline',
  camera: 'camera-outline',
  more: 'ellipsis-vertical',
  filter: 'options-outline',
  info: 'information-circle-outline',
  star: 'star-outline',
  trash: 'trash-outline',
  settings: 'settings-outline',
  shield: 'shield-outline',
  phone: 'call-outline',
  videocam: 'videocam-outline',
  mic: 'mic-outline',
  'mic-off': 'mic-off-outline',
  'call-end': 'call',
  'person-add': 'person-add-outline',
  speaker: 'volume-high-outline',
  'speaker-off': 'volume-low-outline',
  bluetooth: 'bluetooth-outline',
  earpiece: 'call-outline',
  'camera-flip': 'camera-reverse-outline',
  'videocam-off': 'videocam-off-outline',
  calendar: 'calendar-outline',
  close: 'close',
};

const ionFilled: Partial<Record<IconName, keyof typeof Ionicons.glyphMap>> = {
  home: 'home',
  team: 'people',
  requests: 'clipboard',
  tickets: 'pricetag',
  chats: 'chatbubble-ellipses',
};

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  filled?: boolean;
  style?: ViewStyle;
};

export function Icon({ name, size = 22, color = colors.ink, filled, style }: Props) {
  const glyph =
    (filled ? ionFilled[name] : undefined) || ion[name] || ('ellipse-outline' as const);
  return (
    <View style={style}>
      <Ionicons name={glyph} size={size} color={color} />
    </View>
  );
}

/** Feather fallback helper for a few glyphs */
export function FeatherIcon({
  name,
  size = 20,
  color = colors.ink,
}: {
  name: keyof typeof Feather.glyphMap;
  size?: number;
  color?: string;
}) {
  return <Feather name={name} size={size} color={color} />;
}
