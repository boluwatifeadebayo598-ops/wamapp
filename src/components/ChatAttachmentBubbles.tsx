import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import type { ChatMessage } from '../data/mock';
import { docTypeLabel, formatBytes } from '../lib/chatMedia';
import { formatClock } from '../utils/voice';
import { colors, font } from '../theme/tokens';
import { Icon } from './Icon';

/** Bodies the app stores when a file is sent without a caption: never shown as a caption. */
const DEFAULT_BODIES = new Set(['image attachment', 'video attachment', 'photo', 'video', 'file attachment', '']);

export function attachmentCaption(m: Pick<ChatMessage, 'text' | 'attachment'>): string {
  const t = (m.text ?? '').trim();
  if (DEFAULT_BODIES.has(t.toLowerCase())) return '';
  if (m.attachment && t === m.attachment) return ''; // documents default to their file name
  return t;
}

export type BubbleHandlers = {
  onPressSender?: () => void;
  /** Open the picture / video full screen. */
  onOpen?: (m: ChatMessage) => void;
  onRetry?: (m: ChatMessage) => void;
  onDiscard?: (m: ChatMessage) => void;
  /** Chat v2: long-press opens the message action sheet. */
  onLongPress?: (m: ChatMessage) => void;
};

type Props = BubbleHandlers & { msg: ChatMessage };

const MAX_W_FRACTION = 0.7;
const MAX_W = 320;
const MIN_W = 150;
const FALLBACK_RATIO = 4 / 3;

function fitBox(screenW: number, screenH: number, ratio: number): { w: number; h: number } {
  const maxW = Math.min(MAX_W, Math.round(screenW * MAX_W_FRACTION));
  const maxH = Math.min(440, Math.round(screenH * 0.5));
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  // a very narrow picture keeps a usable bubble width; the picture itself is letterboxed (contain), never cropped
  w = Math.max(w, MIN_W);
  return { w: Math.round(w), h: Math.round(h) };
}

function Ticks({ m, onMedia }: { m: ChatMessage; onMedia?: boolean }) {
  if (!m.fromMe) return null;
  if (m.sendState === 'sending') return <Text style={[styles.tick, { color: onMedia ? '#fff' : 'rgba(255,255,255,0.8)' }]}>🕓</Text>;
  if (m.sendState === 'failed') return <Text style={[styles.tick, { color: '#FCA5A5' }]}>!</Text>;
  const color = m.readAt ? '#7DD3FC' : onMedia ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.65)';
  return (
    <Text style={[styles.tick, { color }]} accessibilityLabel={m.readAt ? 'Read' : 'Sent'}>
      {m.readAt ? '✓✓' : '✓'}
    </Text>
  );
}

function SenderName({ m, onPressSender }: { m: ChatMessage; onPressSender?: () => void }) {
  if (m.fromMe || !m.fromName) return null;
  return onPressSender ? (
    <Pressable onPress={onPressSender} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Open ${m.fromName}'s profile`}>
      <Text style={styles.from}>{m.fromName}</Text>
    </Pressable>
  ) : (
    <Text style={styles.from}>{m.fromName}</Text>
  );
}

/** Dim layer on a picture/video while it uploads, or the retry prompt when it failed. */
function SendOverlay({ m, onRetry, onDiscard }: { m: ChatMessage; onRetry?: (m: ChatMessage) => void; onDiscard?: (m: ChatMessage) => void }) {
  if (m.sendState === 'sending') {
    const pct = Math.round((m.progress ?? 0) * 100);
    return (
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.ring}>
          <ActivityIndicator color="#fff" />
        </View>
        <Text style={styles.overlayText}>{pct > 0 ? `${pct}%` : 'Sending…'}</Text>
      </View>
    );
  }
  if (m.sendState === 'failed') {
    return (
      <View style={styles.overlay}>
        <Text style={styles.failedTitle}>Not sent</Text>
        <Text style={styles.failedBody} numberOfLines={3}>{m.sendError ?? 'Tap to retry'}</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <Pressable style={styles.retryBtn} onPress={() => onRetry?.(m)} accessibilityRole="button" accessibilityLabel="Retry sending">
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
          <Pressable style={[styles.retryBtn, { backgroundColor: 'rgba(255,255,255,0.2)' }]} onPress={() => onDiscard?.(m)} accessibilityRole="button" accessibilityLabel="Discard">
            <Text style={styles.retryText}>Remove</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return null;
}

/** WhatsApp-style picture: rounded, true aspect ratio (from the stored size), sharp, tap = full screen with zoom. */
export const ChatImageBubble = React.memo(function ChatImageBubble({ msg, onPressSender, onOpen, onRetry, onDiscard, onLongPress }: Props) {
  const { width: sw, height: sh } = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const known = msg.attachmentW && msg.attachmentH ? msg.attachmentW / msg.attachmentH : null;
  const ratio = known ?? measured ?? FALLBACK_RATIO;
  const { w, h } = fitBox(sw, sh, ratio);
  const caption = attachmentCaption(msg);
  const uri = msg.attachmentUri;

  return (
    <View style={[styles.bubble, msg.fromMe ? styles.me : styles.them]}>
      <SenderName m={msg} onPressSender={onPressSender} />
      <Pressable
        disabled={!uri || msg.sendState === 'sending'}
        onPress={() => (msg.sendState === 'failed' ? onRetry?.(msg) : onOpen?.(msg))}
        onLongPress={() => onLongPress?.(msg)}
        accessibilityRole="imagebutton"
        accessibilityLabel="Open picture"
      >
        <View style={{ width: w, height: h, borderRadius: 10, overflow: 'hidden', backgroundColor: msg.fromMe ? 'rgba(255,255,255,0.15)' : colors.line }}>
          {failed ? (
            <View style={styles.center}>
              <Icon name="image" size={28} color={colors.muted} />
              <Text style={styles.muted}>Picture unavailable</Text>
            </View>
          ) : uri ? (
            <Image
              source={{ uri }}
              style={{ width: w, height: h }}
              contentFit="contain"
              cachePolicy="memory-disk"
              recyclingKey={msg.id}
              transition={150}
              onLoad={(e) => {
                const { width, height } = e.source;
                if (!known && width > 0 && height > 0) setMeasured(width / height);
              }}
              onError={() => setFailed(true)}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View style={styles.center}>
              <ActivityIndicator color={colors.muted} />
            </View>
          )}
          <SendOverlay m={msg} onRetry={onRetry} onDiscard={onDiscard} />
          {!caption && !msg.sendState ? (
            <View style={styles.pill} pointerEvents="none">
              <Text style={styles.pillText}>{msg.at}</Text>
              <Ticks m={msg} onMedia />
            </View>
          ) : null}
        </View>
      </Pressable>
      {caption || msg.sendState ? (
        <View style={[styles.captionWrap, { width: w }]}>
          {caption ? <Text style={[styles.caption, msg.fromMe && { color: '#fff' }]}>{caption}</Text> : null}
          <View style={styles.metaRow}>
            <Text style={[styles.at, msg.fromMe && { color: 'rgba(255,255,255,0.75)' }]}>{msg.at}</Text>
            <Ticks m={msg} />
          </View>
        </View>
      ) : null}
    </View>
  );
});

/** Video: dark poster with a play button, duration and size; tap opens the in-app player. */
export const ChatVideoBubble = React.memo(function ChatVideoBubble({ msg, onPressSender, onOpen, onRetry, onDiscard, onLongPress }: Props) {
  const { width: sw, height: sh } = useWindowDimensions();
  const known = msg.attachmentW && msg.attachmentH ? msg.attachmentW / msg.attachmentH : 16 / 9;
  const { w, h } = fitBox(sw, sh, known);
  const caption = attachmentCaption(msg);
  const size = formatBytes(msg.attachmentSize);
  return (
    <View style={[styles.bubble, msg.fromMe ? styles.me : styles.them]}>
      <SenderName m={msg} onPressSender={onPressSender} />
      <Pressable
        disabled={!msg.attachmentUri || msg.sendState === 'sending'}
        onPress={() => (msg.sendState === 'failed' ? onRetry?.(msg) : onOpen?.(msg))}
        onLongPress={() => onLongPress?.(msg)}
        accessibilityRole="button"
        accessibilityLabel="Play video"
      >
        <View style={{ width: w, height: h, borderRadius: 10, overflow: 'hidden', backgroundColor: '#1F2937', alignItems: 'center', justifyContent: 'center' }}>
          {msg.sendState ? null : (
            <View style={styles.playCircle}>
              <Icon name="videocam" size={26} color="#fff" />
            </View>
          )}
          <View style={styles.videoMeta} pointerEvents="none">
            <Text style={styles.pillText}>▶ {msg.attachmentKind === 'video' && msg.audioDurationMs ? formatClock(msg.audioDurationMs) : size || 'Video'}</Text>
          </View>
          <SendOverlay m={msg} onRetry={onRetry} onDiscard={onDiscard} />
          {!caption && !msg.sendState ? (
            <View style={styles.pill} pointerEvents="none">
              <Text style={styles.pillText}>{msg.at}</Text>
              <Ticks m={msg} onMedia />
            </View>
          ) : null}
        </View>
      </Pressable>
      {caption || msg.sendState ? (
        <View style={[styles.captionWrap, { width: w }]}>
          {caption ? <Text style={[styles.caption, msg.fromMe && { color: '#fff' }]}>{caption}</Text> : null}
          <View style={styles.metaRow}>
            <Text style={[styles.at, msg.fromMe && { color: 'rgba(255,255,255,0.75)' }]}>{msg.at}</Text>
            <Ticks m={msg} />
          </View>
        </View>
      ) : null}
    </View>
  );
});

function fileTone(label: string): { bg: string; fg: string } {
  switch (label) {
    case 'PDF':
      return { bg: '#FEE2E2', fg: '#B91C1C' };
    case 'DOC':
    case 'DOCX':
      return { bg: '#DBEAFE', fg: '#1D4ED8' };
    case 'XLS':
    case 'XLSX':
    case 'CSV':
      return { bg: '#DCFCE7', fg: '#15803D' };
    case 'PPT':
    case 'PPTX':
      return { bg: '#FFEDD5', fg: '#C2410C' };
    default:
      return { bg: colors.softGold, fg: '#8A6D1F' };
  }
}

/** Document: icon tile, name, "PDF · 1.2 MB"; tap opens it in the phone's viewer / browser. */
export const ChatFileBubble = React.memo(function ChatFileBubble({ msg, onPressSender, onRetry, onDiscard, onLongPress }: Props) {
  const { width: sw } = useWindowDimensions();
  const label = docTypeLabel(msg.attachment, msg.attachmentMime);
  const tone = fileTone(label);
  const size = formatBytes(msg.attachmentSize);
  const caption = attachmentCaption(msg);
  const sending = msg.sendState === 'sending';
  const failed = msg.sendState === 'failed';
  const open = () => {
    if (failed) return onRetry?.(msg);
    if (msg.attachmentUri && msg.attachmentUri.startsWith('http')) void Linking.openURL(msg.attachmentUri);
  };
  const ink = msg.fromMe ? '#fff' : colors.ink;
  const sub = msg.fromMe ? 'rgba(255,255,255,0.75)' : colors.muted;
  return (
    <View style={[styles.bubble, msg.fromMe ? styles.me : styles.them, { width: Math.min(300, Math.round(sw * 0.74)) }]}>
      <SenderName m={msg} onPressSender={onPressSender} />
      <Pressable style={[styles.fileRow, { backgroundColor: msg.fromMe ? 'rgba(255,255,255,0.14)' : colors.bg }]} onPress={open} onLongPress={() => onLongPress?.(msg)} disabled={sending} accessibilityRole="button" accessibilityLabel={`Open ${msg.attachment ?? 'file'}`}>
        <View style={[styles.fileIcon, { backgroundColor: tone.bg }]}>
          <Icon name="file" size={20} color={tone.fg} />
          <Text style={[styles.fileExt, { color: tone.fg }]}>{label.slice(0, 4)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.fileName, { color: ink }]} numberOfLines={2}>{msg.attachment ?? 'File'}</Text>
          <Text style={[styles.fileSub, { color: failed ? '#FCA5A5' : sub }]} numberOfLines={2}>
            {sending
              ? `Uploading ${Math.round((msg.progress ?? 0) * 100)}%`
              : failed
                ? msg.sendError ?? 'Not sent · tap to retry'
                : [label, size].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {sending ? <ActivityIndicator color={ink} /> : failed ? <Text style={[styles.fileGlyph, { color: '#FCA5A5' }]}>↻</Text> : <Text style={[styles.fileGlyph, { color: sub }]}>↗</Text>}
      </Pressable>
      {sending ? (
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.max(4, Math.round((msg.progress ?? 0) * 100))}%` }]} />
        </View>
      ) : null}
      {failed ? (
        <Pressable onPress={() => onDiscard?.(msg)} hitSlop={8}>
          <Text style={[styles.discard, { color: sub }]}>Remove</Text>
        </Pressable>
      ) : null}
      {caption ? <Text style={[styles.caption, { color: ink, paddingHorizontal: 4, paddingTop: 6 }]}>{caption}</Text> : null}
      <View style={[styles.metaRow, { paddingHorizontal: 4 }]}>
        <Text style={[styles.at, msg.fromMe && { color: 'rgba(255,255,255,0.75)' }]}>{msg.at}</Text>
        <Ticks m={msg} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  bubble: { padding: 4, borderRadius: 14, alignSelf: 'flex-start' },
  me: { alignSelf: 'flex-end', backgroundColor: colors.teal },
  them: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  from: { fontFamily: font.semibold, fontSize: 11, color: colors.teal, paddingHorizontal: 6, paddingTop: 3, paddingBottom: 3 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  muted: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  pill: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  pillText: { fontFamily: font.regular, fontSize: 10, color: '#fff' },
  videoMeta: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.42)' },
  playCircle: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  tick: { fontFamily: font.semibold, fontSize: 11, letterSpacing: -0.5 },
  captionWrap: { paddingHorizontal: 6, paddingTop: 5, paddingBottom: 3 },
  caption: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end', marginTop: 2 },
  at: { fontFamily: font.regular, fontSize: 10, color: colors.muted },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 10 },
  ring: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', alignItems: 'center', justifyContent: 'center' },
  overlayText: { color: '#fff', fontFamily: font.semibold, fontSize: 12, marginTop: 6 },
  failedTitle: { color: '#fff', fontFamily: font.bold, fontSize: 14 },
  failedBody: { color: 'rgba(255,255,255,0.9)', fontFamily: font.regular, fontSize: 11, textAlign: 'center', marginTop: 2 },
  retryBtn: { backgroundColor: colors.teal, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6 },
  retryText: { color: '#fff', fontFamily: font.semibold, fontSize: 12 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, padding: 8 },
  fileIcon: { width: 44, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  fileExt: { fontFamily: font.bold, fontSize: 9, marginTop: 1 },
  fileName: { fontFamily: font.semibold, fontSize: 14, lineHeight: 18 },
  fileSub: { fontFamily: font.regular, fontSize: 11, marginTop: 2 },
  fileGlyph: { fontSize: 18, paddingHorizontal: 4 },
  bar: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 6, marginHorizontal: 4, overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: '#fff' },
  discard: { fontFamily: font.medium, fontSize: 11, paddingHorizontal: 6, paddingTop: 4 },
});
