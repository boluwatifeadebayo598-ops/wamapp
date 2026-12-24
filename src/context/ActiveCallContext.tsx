import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CallSessionView } from '../components/CallSessionView';
import type { CallKind } from '../lib/calls';
import { colors } from '../theme/tokens';

export type ActiveCallParams = {
  callId: string;
  channelId?: string;
  title: string;
  kind: CallKind;
  role?: 'caller' | 'callee';
  usedLive?: boolean;
};

type Ctx = {
  active: ActiveCallParams | null;
  minimized: boolean;
  openCall: (p: ActiveCallParams) => void;
  minimize: () => void;
  expand: () => void;
};

const ActiveCallContext = createContext<Ctx | null>(null);

/**
 * Holds the running call ABOVE navigation, so moving to Home / Team / Tickets, popping the
 * call screen or backgrounding the app never unmounts the WebRTC session. The call only ends
 * when the user taps End/Leave or the call ends on the server.
 */
export function ActiveCallProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<ActiveCallParams | null>(null);
  const [minimized, setMinimized] = useState(false);
  const insets = useSafeAreaInsets();

  const openCall = useCallback((p: ActiveCallParams) => {
    setActive((cur) => (cur && cur.callId === p.callId ? cur : p));
    setMinimized(false);
  }, []);
  const minimize = useCallback(() => setMinimized(true), []);
  const expand = useCallback(() => setMinimized(false), []);
  const close = useCallback(() => {
    setActive(null);
    setMinimized(false);
  }, []);

  const value = useMemo(
    () => ({ active, minimized, openCall, minimize, expand }),
    [active, minimized, openCall, minimize, expand],
  );

  return (
    <ActiveCallContext.Provider value={value}>
      {children}
      {active ? (
        <>
          <View
            style={minimized ? styles.hidden : StyleSheet.absoluteFill}
            pointerEvents={minimized ? 'none' : 'auto'}
          >
            <CallSessionView
              key={active.callId}
              callId={active.callId}
              channelId={active.channelId}
              channelTitle={active.title}
              kind={active.kind}
              role={active.role}
              usedLive={active.usedLive}
              onClose={close}
              onMinimize={minimize}
            />
          </View>
          {minimized ? (
            <View pointerEvents="box-none" style={[styles.barWrap, { top: insets.top + 2 }]}>
              <Pressable onPress={expand} style={styles.bar} accessibilityLabel="Return to call" hitSlop={6}>
                <View style={styles.dot} />
                <Text style={styles.barText} numberOfLines={1}>
                  {active.kind === 'video' ? 'Video' : 'Voice'} call · tap to return
                </Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </ActiveCallContext.Provider>
  );
}

export function useActiveCall(): Ctx {
  const c = useContext(ActiveCallContext);
  if (!c) throw new Error('useActiveCall must be used inside ActiveCallProvider');
  return c;
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden', left: -10, top: -10 },
  // A small pill in the middle of the top edge: the back button on the left and the action icons on the right stay free.
  barWrap: { position: 'absolute', left: 0, right: 0, zIndex: 1000, elevation: 20, alignItems: 'center' },
  bar: {
    maxWidth: '52%',
    backgroundColor: colors.tealDark,
    borderRadius: 16,
    paddingVertical: 5,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4ade80', marginRight: 8 },
  barText: { color: '#fff', fontWeight: '600', fontSize: 12, flexShrink: 1 },
});
