import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ChatMediaViewer, type ViewerItem } from './ChatMediaViewer';
import type { PickedMedia } from '../utils/mediaPicker';
import {
  loadAttachments,
  MAX_COMPLAINT_ATTACHMENTS,
  peekAttachments,
  type AttachmentOwner,
  pickComplaintMedia,
  signComplaintPaths,
  type ComplaintAttachment,
} from '../lib/complaintMedia';
import { colors, font, radius } from '../theme/tokens';

const THUMB = 76;

/** Compose (complaints and requests): add photos/videos (library or camera), preview thumbnails, remove before sending. */
export function ComplaintAttachmentPicker({
  items,
  onChange,
  disabled,
}: {
  items: PickedMedia[];
  onChange: (next: PickedMedia[]) => void;
  disabled?: boolean;
}) {
  const [viewer, setViewer] = useState<ViewerItem | null>(null);
  const room = MAX_COMPLAINT_ATTACHMENTS - items.length;

  const add = async (kind: 'image' | 'video', source: 'library' | 'camera') => {
    const res = await pickComplaintMedia(kind, source);
    if (res.error) {
      Alert.alert('Attachments', res.error);
      return;
    }
    if (!res.items.length) return;
    const next = [...items, ...res.items].slice(0, MAX_COMPLAINT_ATTACHMENTS);
    if (items.length + res.items.length > MAX_COMPLAINT_ATTACHMENTS) {
      Alert.alert('Attachments', `You can attach up to ${MAX_COMPLAINT_ATTACHMENTS} photos or videos.`);
    }
    onChange(next);
  };

  const openMenu = () => {
    if (disabled) return;
    if (room <= 0) {
      Alert.alert('Attachments', `You can attach up to ${MAX_COMPLAINT_ATTACHMENTS} photos or videos.`);
      return;
    }
    Alert.alert('Add photo or video', undefined, [
      { text: 'Take photo or video', onPress: () => void add('image', 'camera') },
      { text: 'Photos from library', onPress: () => void add('image', 'library') },
      { text: 'Video from library', onPress: () => void add('video', 'library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <View style={styles.block}>
      <Text style={styles.label}>Photos & videos (optional)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((it) => (
          <View key={it.id} style={styles.thumbWrap}>
            <Pressable onPress={() => setViewer({ kind: it.kind === 'video' ? 'video' : 'image', uri: it.uri })}>
              <Thumb uri={it.uri} video={it.kind === 'video'} />
            </Pressable>
            {!disabled ? (
              <Pressable
                style={styles.remove}
                hitSlop={8}
                onPress={() => onChange(items.filter((x) => x.id !== it.id))}
                accessibilityLabel="Remove attachment"
              >
                <Ionicons name="close" size={14} color="#fff" />
              </Pressable>
            ) : null}
          </View>
        ))}
        {room > 0 ? (
          <Pressable style={[styles.add, disabled && { opacity: 0.5 }]} onPress={openMenu} accessibilityLabel="Add photo or video">
            <Ionicons name="camera-outline" size={22} color={colors.teal} />
            <Text style={styles.addText}>Add</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <ChatMediaViewer item={viewer} onClose={() => setViewer(null)} />
    </View>
  );
}

function Thumb({ uri, video }: { uri?: string; video: boolean }) {
  return (
    <View style={styles.thumb}>
      {uri && !video ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      {video ? (
        <View style={styles.videoTile}>
          <Ionicons name="play-circle" size={30} color="#fff" />
        </View>
      ) : null}
      {!uri ? <ActivityIndicator color={colors.teal} /> : null}
    </View>
  );
}

/** Detail: attachments of one complaint, loaded behind the screen (never blocks it). Tap = full size / play. */
export function ComplaintAttachmentsView({ complaintId }: { complaintId: string }) {
  return <AttachmentsView owner="complaint" id={complaintId} />;
}

/** Detail: attachments of one request (requests.attachments, SQL 078). */
export function RequestAttachmentsView({ requestId }: { requestId: string }) {
  return <AttachmentsView owner="request" id={requestId} />;
}

/** Shared viewer: photos/videos stored on a complaint or a request. Renders nothing until something is found. */
export function AttachmentsView({ owner, id }: { owner: AttachmentOwner; id: string }) {
  const [list, setList] = useState<ComplaintAttachment[]>(() => peekAttachments(owner, id) ?? []);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [viewer, setViewer] = useState<ViewerItem | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const l = await loadAttachments(owner, id);
      if (!alive) return;
      setList(l);
      if (l.length) {
        const m = await signComplaintPaths(l.map((a) => a.path));
        if (alive) setUrls(m);
      }
    })();
    return () => {
      alive = false;
    };
  }, [owner, id]);

  if (!list.length) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.label}>Attachments ({list.length})</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {list.map((a) => {
          const uri = urls.get(a.path);
          return (
            <Pressable
              key={a.path}
              disabled={!uri}
              onPress={() => uri && setViewer({ kind: a.kind, uri })}
              accessibilityLabel={a.kind === 'video' ? 'Play video' : 'View photo'}
            >
              <Thumb uri={uri} video={a.kind === 'video'} />
            </Pressable>
          );
        })}
      </ScrollView>
      <ChatMediaViewer item={viewer} onClose={() => setViewer(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginBottom: 16 },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, marginBottom: 8 },
  row: { gap: 10, paddingRight: 8 },
  thumbWrap: { position: 'relative' },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.md,
    backgroundColor: colors.line,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoTile: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#1F2937', alignItems: 'center', justifyContent: 'center' },
  remove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.teal,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { fontFamily: font.semibold, fontSize: 11, color: colors.teal, marginTop: 2 },
});
