/**
 * Voice-message helpers. The duration travels in the stored file name
 * (`voice-<timestamp>-<durationMs>ms.m4a`) so no extra DB column is required.
 */
export function voiceFileName(durationMs: number): string {
  return `voice-${Date.now()}-${Math.max(0, Math.round(durationMs))}ms.m4a`;
}

export function parseVoiceDurationMs(name: string | null | undefined): number | undefined {
  const m = /-(\d+)ms\.[a-z0-9]+$/i.exec(name ?? '');
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
