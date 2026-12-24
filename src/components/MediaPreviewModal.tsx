import React, { useEffect, useState } from 'react';
import {
  Image as RNImage,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PickedMedia } from '../utils/mediaPicker';
import { docTypeLabel, formatBytes } from '../lib/chatMedia';
import { VideoPlayerView } from './VideoPlayerView';
import { Icon } from './Icon';
import { colors, font } from '../theme/tokens';

export type PreviewSend = { media: PickedMedia; caption: string };

type Props = {
  /** null / empty = closed */
  items: PickedMedia[] | null;
  recipient?: string;
  onCancel: () => void;
  /** Called once with every item and its caption. The modal closes itself. */
  onSend: (items: PreviewSend[]) => void;
  /** Add more pictures from the library (shown for picture batches). */
  onAddMore?: () => void;
};

/**
 * WhatsApp-style preview after you pick or capture something: the WHOLE picture (contain, never stretched or cropped),
 * a caption box and a round Send button; X cancels. Several pictures show a thumbnail strip (each has its own caption).
 */
export function MediaPreviewModal({ items, recipient, onCancel, onSend, onAddMore }: Props) {
  const [list, setList] = useState<PickedMedia[]>([]);
  const [index, setIndex] = useState(0);
  const [captions, setCaptions] = useState<Record<string, string>>({});

  useEffect(() => {
    if (items && items.length) {
      setList(items);
      setIndex((i) => Math.min(i, items.length - 1));
    } else {
      setCaptions({});
      setIndex(0);
    }
  }, [items]);

  const open = !!items && items.length > 0;
  const current = list[Math.min(index, list.length - 1)];

  const remove = (id: string) => {
    const next = list.filter((m) => m.id !== id);
    if (next.length === 0) return onCancel();
    setList(next);
    setIndex((i) => Math.min(i, next.length - 1));
  };

  const send = () => onSend(list.map((m) => ({ media: m, caption: (captions[m.id] ?? '').trim() })));

  return (
    <Modal visible={open} animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <StatusBar backgroundColor="#000" barStyle="light-content" />
      <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.top}>
          <Pressable style={styles.round} onPress={onCancel} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel">
            <Icon name="close" size={22} color="#fff" />
          </Pressable>
          {recipient ? <Text style={styles.to} numberOfLines={1}>To {recipient}</Text> : <View style={{ flex: 1 }} />}
          {list.length > 1 ? (
            <Pressable style={styles.round} onPress={() => current && remove(current.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove this one">
              <Icon name="trash" size={18} color="#fff" />
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        <View style={styles.stage}>
          {current ? <Stage media={current} /> : null}
        </View>

        {list.length > 1 || (onAddMore && current?.kind === 'image') ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} keyboardShouldPersistTaps="handled">
            {list.map((m, i) => (
              <Pressable key={m.id} onPress={() => setIndex(i)} accessibilityRole="button" accessibilityLabel={`Preview ${i + 1}`} style={[styles.thumbWrap, i === index && styles.thumbOn]}>
                {m.kind === 'image' ? (
                  <RNImage source={{ uri: m.uri }} style={styles.thumb} resizeMode="cover" />
                ) : (
                  <View style={[styles.thumb, styles.thumbIcon]}>
                    <Icon name={m.kind === 'video' ? 'videocam' : 'file'} size={20} color="#fff" />
                  </View>
                )}
              </Pressable>
            ))}
            {onAddMore && current?.kind === 'image' ? (
              <Pressable onPress={onAddMore} style={[styles.thumbWrap, styles.addMore]} accessibilityLabel="Add more pictures">
                <Icon name="plus" size={22} color="#fff" />
              </Pressable>
            ) : null}
          </ScrollView>
        ) : null}

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.bottom}>
            <TextInput
              style={styles.caption}
              placeholder="Add a caption…"
              placeholderTextColor="rgba(255,255,255,0.6)"
              value={current ? captions[current.id] ?? '' : ''}
              onChangeText={(t) => current && setCaptions((c) => ({ ...c, [current.id]: t }))}
              multiline
              maxLength={1000}
            />
            <Pressable style={styles.send} onPress={send} accessibilityRole="button" accessibilityLabel="Send">
              <Icon name="send" size={22} color="#fff" />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function Stage({ media }: { media: PickedMedia }) {
  if (media.kind === 'image') {
    return <Image source={{ uri: media.uri }} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="none" />;
  }
  if (media.kind === 'video') {
    return (
      <View style={styles.videoWrap}>
        <VideoPlayerView uri={media.uri} style={StyleSheet.absoluteFill} />
        {media.size ? <Text style={styles.videoSize}>{formatBytes(media.size)}</Text> : null}
      </View>
    );
  }
  const label = docTypeLabel(media.label, media.mimeType);
  return (
    <View style={styles.doc}>
      <View style={styles.docIcon}>
        <Icon name="file" size={44} color="#fff" />
        <Text style={styles.docExt}>{label}</Text>
      </View>
      <Text style={styles.docName} numberOfLines={3}>{media.label}</Text>
      <Text style={styles.docSub}>{[label, formatBytes(media.size)].filter(Boolean).join(' · ')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 12 },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  to: { flex: 1, color: '#fff', fontFamily: font.medium, fontSize: 14, textAlign: 'center' },
  stage: { flex: 1, backgroundColor: '#000' },
  strip: { paddingHorizontal: 12, paddingVertical: 8, gap: 8, alignItems: 'center' },
  thumbWrap: { borderRadius: 8, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  thumbOn: { borderColor: '#fff' },
  thumb: { width: 54, height: 54 },
  thumbIcon: { backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  addMore: { width: 54, height: 54, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  caption: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
    color: '#fff',
    fontFamily: font.regular,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 13 : 10,
    paddingBottom: Platform.OS === 'ios' ? 13 : 10,
  },
  send: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  videoWrap: { flex: 1 },
  videoSize: { position: 'absolute', right: 12, bottom: 8, color: '#fff', fontFamily: font.medium, fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  doc: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, gap: 12 },
  docIcon: { width: 110, height: 130, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', gap: 4 },
  docExt: { color: '#fff', fontFamily: font.bold, fontSize: 14 },
  docName: { color: '#fff', fontFamily: font.semibold, fontSize: 16, textAlign: 'center' },
  docSub: { color: 'rgba(255,255,255,0.7)', fontFamily: font.regular, fontSize: 13 },
});
