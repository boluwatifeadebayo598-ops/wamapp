import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

export type VoiceResult = { uri: string; durationMs: number };
export type VoicePhase = 'idle' | 'starting' | 'holding' | 'locked';

const MIN_MS = 700; // shorter than this = accidental tap, discard

/**
 * Press-and-hold voice recording (expo-audio).
 * begin() on press-in → end('send' | 'cancel' | 'lock') on release.
 * 'lock' keeps recording hands-free until send() / cancel() is called.
 */
export function useVoiceRecorder(onRecorded: (v: VoiceResult) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 150);
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const phaseRef = useRef<VoicePhase>('idle');
  const startedAt = useRef(0);
  const pendingEnd = useRef<null | 'send' | 'cancel' | 'lock'>(null);
  const cb = useRef(onRecorded);
  cb.current = onRecorded;

  const setPh = (p: VoicePhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const finish = useCallback(async (mode: 'send' | 'cancel') => {
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
    } catch {
      // nothing recorded
    }
    const durationMs = Date.now() - startedAt.current;
    setPh('idle');
    void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    if (mode === 'send' && uri && durationMs >= MIN_MS) {
      cb.current({ uri, durationMs });
    }
  }, [recorder]);

  const applyEnd = useCallback(
    (how: 'send' | 'cancel' | 'lock') => {
      if (how === 'lock') {
        setPh('locked');
        return;
      }
      void finish(how);
    },
    [finish],
  );

  const begin = useCallback(async () => {
    if (phaseRef.current !== 'idle') return;
    setPh('starting');
    pendingEnd.current = null;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setPh('idle');
        Alert.alert(
          'Microphone access',
          'Allow microphone access to send voice messages.',
          perm.canAskAgain === false
            ? [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open settings', onPress: () => void Linking.openSettings() },
              ]
            : [{ text: 'OK' }],
        );
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      setPh('holding');
      // Finger was already released while we were preparing.
      if (pendingEnd.current) {
        const how = pendingEnd.current;
        pendingEnd.current = null;
        applyEnd(how);
      }
    } catch (err) {
      setPh('idle');
      Alert.alert('Voice message', err instanceof Error ? err.message : 'Could not start recording.');
    }
  }, [recorder, applyEnd]);

  const end = useCallback(
    (how: 'send' | 'cancel' | 'lock') => {
      if (phaseRef.current === 'starting') {
        pendingEnd.current = how;
        return;
      }
      if (phaseRef.current === 'holding') applyEnd(how);
    },
    [applyEnd],
  );

  /** Locked mode buttons */
  const send = useCallback(() => {
    if (phaseRef.current === 'locked') void finish('send');
  }, [finish]);
  const cancel = useCallback(() => {
    if (phaseRef.current === 'locked' || phaseRef.current === 'holding') void finish('cancel');
  }, [finish]);

  // Stop the mic if the screen unmounts mid-recording.
  useEffect(
    () => () => {
      if (phaseRef.current === 'holding' || phaseRef.current === 'locked') {
        void recorder.stop().catch(() => undefined);
      }
    },
    [recorder],
  );

  const elapsedMs = phase === 'holding' || phase === 'locked' ? Math.max(state.durationMillis, 0) : 0;
  return { phase, elapsedMs, begin, end, send, cancel };
}
