import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useActiveCall } from '../context/ActiveCallContext';
import type { CallKind } from '../lib/calls';
import { colors } from '../theme/tokens';

/** The /chats/call route only hands the call to the global ActiveCallHost and steps back. */
export function CallRouteLauncher({ group }: { group: string }) {
  const router = useRouter();
  const { openCall } = useActiveCall();
  const params = useLocalSearchParams<{
    callId?: string; channelId?: string; title?: string; kind?: string; role?: string; live?: string;
  }>();
  const callId = String(params.callId ?? '');
  const title = useMemo(() => {
    try { return decodeURIComponent(String(params.title ?? 'Chat')); } catch { return String(params.title ?? 'Chat'); }
  }, [params.title]);

  useEffect(() => {
    if (!callId) return;
    openCall({
      callId,
      channelId: params.channelId ? String(params.channelId) : undefined,
      title,
      kind: (params.kind === 'video' ? 'video' : 'voice') as CallKind,
      role: params.role === 'callee' ? 'callee' : 'caller',
      usedLive: params.live === '1',
    });
    if (router.canGoBack()) router.back();
    else if (params.channelId) router.replace(`/(${group})/chats/${params.channelId}` as never);
    else router.replace(`/(${group})/chats` as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  return <View style={{ flex: 1, backgroundColor: colors.tealDark }} />;
}
