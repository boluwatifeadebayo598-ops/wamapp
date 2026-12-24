import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from 'react';
import { Alert, AppState } from 'react-native';
import { mockInsideGeofence } from '../data/mock';
import {
  dayStateFromEvents,
  fetchTodayAttendanceEvents,
  friendlyAttendanceError,
  recordCheckIn,
  recordCheckOut,
  sweepMissedClockouts,
} from '../lib/attendance';
import { markSwrDirty } from '../utils/swrCache';
import { allowDemoLogin } from '../lib/appEnv';
import {
  DEFAULT_GEOFENCE,
  evaluateGeofence,
  fetchMyBranchGeofence,
  onBranchLocationChanged,
  isFenceExempt,
  getCurrentCoords,
} from '../lib/geofence';
import { checkHomeClockIn } from '../lib/homeLocation';
import { lateLabel } from '../lib/attendanceState';
import { supabase, supabaseConfigured } from '../lib/supabase';
import type { BranchGeofence } from '../utils/geo';
import { formatDuration } from '../utils/time';
import { orgClock12, orgToday } from '../lib/orgTime';
import { earlyOpensAt, loadCheckInRules, nextWorkDay, prettyDay } from '../lib/checkInRules';
import { useOrgTimeZone } from '../hooks/useOrgTimeZone';

/** Live placeholder when org branch has no lat/lng — not Ikeja demo coords. */
const UNSET_GEOFENCE: BranchGeofence = {
  branchId: '',
  name: 'Location not set',
  lat: 0,
  lng: 0,
  radius_m: -1,
};

function fenceIsConfigured(f: BranchGeofence): boolean {
  return f.radius_m > 0 && Number.isFinite(f.lat) && Number.isFinite(f.lng) && !!f.branchId;
}

type Status = 'out' | 'in' | 'done';

type Ctx = {
  status: Status;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  checkInLabel: string;
  checkOutLabel: string;
  timeSpentLabel: string;
  insideGeofence: boolean;
  setInsideGeofence: (v: boolean) => void;
  toggleCheck: () => void;
  circleLabel: string;
  circleSub: string;
  /** Minutes late for today's check-in, from the worker's shift (null = on time / unknown). */
  lateMinutes: number | null;
  live: boolean;
  refreshing: boolean;
  branchLabel: string;
  refreshGeofence: () => Promise<void>;
  /** Metres from the branch centre at the last good reading (null = not known yet). */
  distanceM: number | null;
  /** Metres allowed around the branch centre. */
  allowedM: number | null;
  /** How precise the last position reading was, in metres (null = not known). Smaller is better. */
  accuracyM: number | null;
  /** Why the position could not be read last time (weak GPS, permission...), or null. */
  geoNote: string | null;
  /** True while the location is being re-read. */
  geoBusy: boolean;
  /** True while a check-in / check-out is being saved (button shows a spinner and ignores taps). */
  busy: boolean;
  /** Set when today is complete: "You've already checked in and out today. Next check-in: …" */
  doneMessage: string | null;
};

const AttendanceContext = createContext<Ctx | null>(null);

export function AttendanceProvider({ children }: { children: ReactNode }) {
  const orgTz = useOrgTimeZone(); // clock times are shown in company time (SQL 063)
  const formatTime = useCallback((d: Date) => orgClock12(d, orgTz), [orgTz]);
  const [status, setStatus] = useState<Status>('out');
  const [checkInAt, setCheckInAt] = useState<Date | null>(null);
  const [checkOutAt, setCheckOutAt] = useState<Date | null>(null);
  const [lateMinutes, setLateMinutes] = useState<number | null>(null);
  const [insideGeofence, setInsideGeofence] = useState(false); // never flash demo-inside before hydrate
  const [now, setNow] = useState(Date.now());
  const [live, setLive] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // sync guard: state updates are async, so a fast double tap could slip past `busy`
  const [workDays, setWorkDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [earlyGate, setEarlyGate] = useState<{ start: string; earlyMin: number | null; fixed: boolean } | null>(null);
  // Start unset — never flash Ikeja DEFAULT under a live session before hydrate.
  const [fence, setFence] = useState<BranchGeofence>(UNSET_GEOFENCE);
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const demoOverrideRef = useRef(false);
  /** Remote / hybrid staff are not fenced to a branch. */
  const fenceExemptRef = useRef(false);

  const refreshLocationVsFence = useCallback(async (activeFence: BranchGeofence, quiet = false) => {
    if (fenceExemptRef.current) {
      if (!demoOverrideRef.current) setInsideGeofence(true);
      return;
    }
    const loc = await getCurrentCoords({ quiet, fence: activeFence });
    if (!loc.ok) {
      // Say WHY we cannot tell (weak GPS, permission, GPS off) instead of silently keeping an old answer.
      if (!quiet) setGeoNote(loc.error);
      return;
    }
    const { inside, distanceM: d, weak } = evaluateGeofence(loc.coords, activeFence);
    // A rough reading no longer blocks check-in when the branch could be where the person is: tell them, and it is marked for HR.
    setGeoNote(weak && inside ? `Weak GPS signal (about ${Math.round(loc.coords.accuracy ?? 0)} m). You can still check in. It is marked so HR can see it.` : null);
    setDistanceM(Math.round(d));
    setAccuracyM(loc.coords.accuracy != null ? Math.round(loc.coords.accuracy) : null);
    if (!demoOverrideRef.current) {
      setInsideGeofence(inside);
    }
  }, []);

  const refreshGeofence = useCallback(async () => {
    setGeoBusy(true);
    try {
      fenceExemptRef.current = await isFenceExempt();
      const g = await fetchMyBranchGeofence();
      if (g) {
        setFence(g);
        await refreshLocationVsFence(g);
      } else if (live) {
        setFence(UNSET_GEOFENCE);
        setInsideGeofence(false);
        setDistanceM(null);
      } else {
        setFence(DEFAULT_GEOFENCE);
      }
    } finally {
      setGeoBusy(false);
    }
  }, [refreshLocationVsFence, live]);

  const hydrateFromLive = useCallback(async () => {
    if (!supabaseConfigured) {
      setLive(false);
      setFence(DEFAULT_GEOFENCE);
      setInsideGeofence(mockInsideGeofence);
      return;
    }
    setRefreshing(true);
    try {
      let events: Awaited<ReturnType<typeof fetchTodayAttendanceEvents>>;
      try {
        events = await fetchTodayAttendanceEvents();
      } catch {
        return; // offline / server error: keep showing the last known state instead of resetting to "not checked in"
      }
      if (events === null) {
        setLive(false);
        setFence(DEFAULT_GEOFENCE);
        setInsideGeofence(mockInsideGeofence);
        return;
      }
      setLive(true);
      sweepMissedClockouts();
      demoOverrideRef.current = false;
      const day = dayStateFromEvents(events);
      setStatus(day.status);
      setCheckInAt(day.checkInAt);
      setLateMinutes(day.lateMinutes ?? null);
      setCheckOutAt(day.checkOutAt);

      fenceExemptRef.current = await isFenceExempt();
      const g = await fetchMyBranchGeofence();
      if (fenceExemptRef.current) {
        if (g) setFence(g);
        setInsideGeofence(true);
      } else if (g) {
        setFence(g);
        await refreshLocationVsFence(g);
      } else {
        // Live session but branch coords missing — do not fall back to Ikeja demo.
        setFence(UNSET_GEOFENCE);
        setInsideGeofence(false);
      }
    } finally {
      setRefreshing(false);
    }
  }, [refreshLocationVsFence]);

  useEffect(() => {
    void hydrateFromLive();
    if (!supabaseConfigured) return;
    const { data } = supabase.auth.onAuthStateChange(() => {
      void hydrateFromLive();
    });
    return () => data.subscription.unsubscribe();
  }, [hydrateFromLive]);

  // A saved branch location / radius, or coming back to the app, reloads the branch circle and the position
  // (before this, the old circle was used until the app was restarted: "Blocked" right after setting the location).
  useEffect(() => {
    if (!live) return;
    const off = onBranchLocationChanged(() => void refreshGeofence());
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshGeofence();
    });
    return () => {
      off();
      sub.remove();
    };
  }, [live, refreshGeofence]);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => {
      void refreshLocationVsFence(fence, true);
    }, 45_000);
    return () => clearInterval(id);
  }, [live, fence, refreshLocationVsFence]);

  useEffect(() => {
    if (status !== 'in') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status]);

  const setInsideGeofenceDemo = useCallback(
    (v: boolean) => {
      // DEV override only when demo login allowed and not a live session
      if (!allowDemoLogin() || live) return;
      demoOverrideRef.current = true;
      setInsideGeofence(v);
    },
    [live],
  );

  /**
   * The location rule for BOTH clock-in and clock-out (the database enforces the same rule, supabase/migrations/054):
   * on-site: inside the branch circle; remote: inside the approved home circle; hybrid: either. Shows the reason when refused.
   */
  const passLocationGate = useCallback(
    async (verb: 'check in' | 'check out'): Promise<{ ok: boolean; coords?: { lat?: number; lng?: number; accuracy?: number | null } }> => {
      if (!live) {
        if (verb === 'check in' && !insideGeofence) {
          Alert.alert('Outside geofence', 'You appear to be outside the work location. Move closer to check in.');
          return { ok: false };
        }
        return { ok: true };
      }
      const exempt = await isFenceExempt();
      fenceExemptRef.current = exempt;
      if (exempt) {
        const loc = await getCurrentCoords({ allowRecent: true });
        if (!loc.ok) {
          Alert.alert('Location needed', loc.error);
          return { ok: false };
        }
        const verdict = await checkHomeClockIn(loc.coords);
        if (!verdict.ok) {
          Alert.alert(verdict.title, verdict.message);
          return { ok: false };
        }
        setInsideGeofence(true);
        return { ok: true, coords: { lat: loc.coords.lat, lng: loc.coords.lng, accuracy: loc.coords.accuracy } };
      }
      // fence lookup and GPS read are independent: run them together
      const [g, loc] = await Promise.all([
        fetchMyBranchGeofence(),
        getCurrentCoords({ allowRecent: true, fence: fenceIsConfigured(fence) ? fence : undefined }),
      ]);
      if (g) setFence(g);
      const activeFence = g ?? fence;
      if (!g || !fenceIsConfigured(activeFence)) {
        Alert.alert(
          'Location not set',
          `Your branch has no map position yet, so you cannot ${verb}. Please ask your HR/Admin or the CEO to set the branch location (Set location), then try again.`,
        );
        setInsideGeofence(false);
        return { ok: false };
      }
      if (!loc.ok) {
        Alert.alert('Location needed', loc.error);
        return { ok: false };
      }
      const { inside, distanceM } = evaluateGeofence(loc.coords, activeFence);
      setInsideGeofence(inside);
      if (!inside) {
        Alert.alert(
          'Outside geofence',
          `You are about ${Math.round(distanceM)} m from ${activeFence.name} (allowed ${activeFence.radius_m} m). Move closer to ${verb}.`,
        );
        return { ok: false };
      }
      return { ok: true, coords: { lat: loc.coords.lat, lng: loc.coords.lng, accuracy: loc.coords.accuracy } };
    },
    [live, insideGeofence, fence],
  );

  // Org work days + early check-in window (SQL 073) — loaded once in the background so a tap never waits on it.
  useEffect(() => {
    if (!live) return;
    void loadCheckInRules().then((r) => {
      if (!r) return;
      setWorkDays(r.workDays);
      setEarlyGate({ start: r.workStart, earlyMin: r.earlyMinutes, fixed: r.fixed });
    });
  }, [live]);

  const doneMessage = useMemo(() => {
    if (status !== 'done') return null;
    const next = nextWorkDay(orgToday(orgTz), workDays);
    return `You've already checked in and out today. Next check-in: ${prettyDay(next)}.`;
  }, [status, workDays, orgTz]);

  const toggleCheck = useCallback(() => {
    if (busyRef.current) return;
    if (status === 'done') {
      // ONE check-in and ONE check-out per work day (the database enforces the same rule, SQL 073)
      Alert.alert('Done for today', doneMessage ?? "You've already checked in and out today.");
      return;
    }
    if (status === 'out' && earlyGate) {
      const opens = earlyOpensAt(earlyGate, orgTz, workDays);
      if (opens && Date.now() < opens.getTime()) {
        Alert.alert('Too early', `Check-in opens at ${orgClock12(opens, orgTz)}.`);
        return;
      }
    }
    busyRef.current = true;
    setBusy(true);
    void (async () => {
      try {
        if (status === 'out') {
          const gate = await passLocationGate('check in');
          if (!gate.ok) return;
          const res = await recordCheckIn(gate.coords);
          if (!res.ok) {
            Alert.alert('Check-in failed', res.error ?? 'Could not save attendance.');
            return;
          }
          setCheckInAt(res.at ?? new Date());
          setLateMinutes(res.lateMinutes ?? null);
          setCheckOutAt(null);
          setStatus('in');
          if (res.usedLive) {
            setLive(true);
            markSwrDirty();
          }
          return;
        }
        const gate = await passLocationGate('check out');
        if (!gate.ok) return;
        const res = await recordCheckOut(gate.coords);
        if (!res.ok) {
          Alert.alert('Check-out failed', res.error ?? 'Could not save attendance.');
          return;
        }
        if (res.usedLive) {
          setLive(true);
          markSwrDirty(); // the attendance log / Home counts refresh on their next look
        }
        if (res.noClockIn) {
          // The server recorded a clock-out WITHOUT a clock-in: it is not a present day (SQL 055). Say so, and go back to "out".
          setCheckInAt(null);
          setCheckOutAt(null);
          setLateMinutes(null);
          setStatus('out');
          Alert.alert(
            'Clock-out without clock-in',
            res.message ?? 'You had not clocked in today, so today is marked Absent. Clock in first when you start work.',
          );
          return;
        }
        setCheckOutAt(res.at ?? new Date());
        setStatus('done');
      } catch (e) {
        Alert.alert('Attendance failed', friendlyAttendanceError(e instanceof Error ? e.message : '', status === 'out' ? 'check in' : 'check out') || 'Something went wrong. Please try again.');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    })();
  }, [status, passLocationGate, doneMessage, earlyGate, orgTz, workDays]);

  const timeSpentLabel = useMemo(() => {
    if (status === 'in' && checkInAt) {
      return formatDuration(now - checkInAt.getTime());
    }
    if (status === 'done' && checkInAt && checkOutAt) {
      return formatDuration(checkOutAt.getTime() - checkInAt.getTime());
    }
    return '—';
  }, [status, checkInAt, checkOutAt, now]);

  const branchLabel = fenceIsConfigured(fence) ? fence.name || 'Branch' : (live ? 'Location not set' : (fence.name || 'Headquarters'));

  const value = useMemo<Ctx>(
    () => ({
      status,
      checkInAt,
      checkOutAt,
      checkInLabel: checkInAt ? formatTime(checkInAt) : '—',
      checkOutLabel: checkOutAt ? formatTime(checkOutAt) : '—',
      timeSpentLabel,
      insideGeofence,
      setInsideGeofence: setInsideGeofenceDemo,
      toggleCheck,
      circleLabel: busy
        ? status === 'in'
          ? 'Checking out…'
          : 'Checking in…'
        : status === 'in'
          ? 'Check Out'
          : status === 'done'
            ? 'Done for today'
            : 'Check In',
      busy,
      doneMessage,
      circleSub: insideGeofence
        ? status === 'in' && checkInAt
          ? `Since ${formatTime(checkInAt)}${lateLabel(lateMinutes) ? ` · ${lateLabel(lateMinutes)}` : ''}`
          : status === 'done' && checkInAt && checkOutAt
            ? `${formatTime(checkInAt)} – ${formatTime(checkOutAt)}`
            : `${branchLabel} · Inside fence`
        : live && !fenceIsConfigured(fence) && !fenceExemptRef.current
          ? 'Branch has no map position · ask HR/CEO'
          : 'Outside geofence',
      lateMinutes,
      live,
      refreshing,
      branchLabel,
      refreshGeofence,
      distanceM,
      accuracyM,
      allowedM: fenceIsConfigured(fence) ? fence.radius_m : null,
      geoNote,
      geoBusy,
    }),
    [
      lateMinutes,
      status,
      checkInAt,
      checkOutAt,
      timeSpentLabel,
      insideGeofence,
      setInsideGeofenceDemo,
      toggleCheck,
      live,
      refreshing,
      branchLabel,
      refreshGeofence,
      distanceM,
      accuracyM,
      geoNote,
      geoBusy,
      fence,
      formatTime,
      busy,
      doneMessage,
    ],
  );

  return (
    <AttendanceContext.Provider value={value}>{children}</AttendanceContext.Provider>
  );
}

export function useAttendance() {
  const ctx = useContext(AttendanceContext);
  if (!ctx) throw new Error('useAttendance requires AttendanceProvider');
  return ctx;
}
