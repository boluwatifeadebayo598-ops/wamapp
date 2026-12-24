import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';
import { notifyUsers } from './push';

/**
 * Voice / video calls, 1:1 and group.
 *
 * Signalling + membership live in Supabase (036_group_calls.sql):
 *   chat_calls (the call) + chat_call_participants (who is ringing / inside) + RPCs.
 * Media is a peer-to-peer WebRTC mesh (callMedia.ts) whose SDP/ICE messages travel over a
 * Supabase Realtime broadcast channel named `call:<callId>`.
 * There are NO mock calls: without a live session the app says so.
 */

export type CallKind = 'voice' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
export type ParticipantState = 'ringing' | 'joined' | 'declined' | 'missed' | 'busy' | 'left';

export type ChatCall = {
  id: string;
  orgId?: string;
  channelId: string;
  callerId: string;
  kind: CallKind;
  status: CallStatus;
  createdAt: string;
  answeredAt?: string;
  endedAt?: string;
  endedReason?: string;
  channelKind?: 'dm' | 'group' | 'general';
  channelName?: string;
  callerName?: string;
};

export type CallParticipant = {
  userId: string;
  name: string;
  initials?: string;
  state: ParticipantState;
  joinedAt?: string;
  invitedAt?: string;
};

export type CallSnapshot = {
  call: ChatCall;
  participants: CallParticipant[];
  myState: ParticipantState | null;
};

export type CallWriteResult = {
  ok: boolean;
  usedLive: boolean;
  call?: ChatCall;
  error?: string;
  /** start_call said a call is already running in this chat: join it instead. */
  inProgressCallId?: string;
  busyUserIds?: string[];
  ringingUserIds?: string[];
  /** accept said why it could not join (already_in_call, call_full, call_ended …) */
  code?: string;
};

export type RingingCall = {
  callId: string;
  channelId: string;
  kind: CallKind;
  callerId: string;
  callerName: string;
  invitedByName: string;
  channelKind: 'dm' | 'group' | 'general';
  channelName: string | null;
  invitedAt: string;
  joinedCount: number;
};

const NOT_LIVE = 'Sign in with your work account to place or receive calls.';

type RpcCall = {
  id: string;
  channel_id: string;
  caller_id: string;
  kind: CallKind;
  status: CallStatus;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  ended_reason: string | null;
  channel_kind?: 'dm' | 'group' | 'general';
  channel_name?: string | null;
};

function mapRpcCall(c: RpcCall): ChatCall {
  return {
    id: c.id,
    channelId: c.channel_id,
    callerId: c.caller_id,
    kind: c.kind,
    status: c.status,
    createdAt: c.created_at,
    answeredAt: c.answered_at ?? undefined,
    endedAt: c.ended_at ?? undefined,
    endedReason: c.ended_reason ?? undefined,
    channelKind: c.channel_kind,
    channelName: c.channel_name ?? undefined,
  };
}

function friendly(message: string): string {
  if (/Could not find the function|schema cache/i.test(message)) {
    return 'Calls need the latest database update (supabase/migrations/036_group_calls.sql). Ask an admin to run it.';
  }
  if (/all-hands channel/i.test(message)) {
    return 'Company calls need the latest database update (supabase/migrations/076_company_calls.sql). Ask an admin to run it.';
  }
  return message;
}

async function pushRing(input: {
  userIds: string[];
  channelId: string;
  callId: string;
  kind: CallKind;
  added: boolean;
}): Promise<void> {
  if (!input.userIds.length) return;
  try {
    const profile = await getMyProfile();
    const who = profile?.full_name?.trim() || 'A teammate';
    const group = input.userIds.length > 1;
    await notifyUsers({
      userIds: input.userIds,
      kind: 'call',
      title: group
        ? input.kind === 'video' ? 'Group video call' : 'Group voice call'
        : input.kind === 'video' ? 'Incoming video call' : 'Incoming voice call',
      body: input.added
        ? `${who} added you to a call`
        : group
          ? `${who} started a group ${input.kind} call — Join`
          : `${who} is calling…`,
      data: { channelId: input.channelId, callId: input.callId, kind: input.kind, type: 'call' },
    });
  } catch (err) {
    console.warn('call push', err);
  }
}

export async function startCall(channelId: string, kind: CallKind): Promise<CallWriteResult> {
  if (!channelId) return { ok: false, usedLive: false, error: 'Missing chat' };
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, error: NOT_LIVE };
  }
  const { data, error } = await supabase.rpc('start_call', { p_channel_id: channelId, p_kind: kind });
  if (error) return { ok: false, usedLive: true, error: friendly(error.message) };
  const r = data as {
    ok: boolean;
    error?: string;
    call_id?: string;
    ringing?: string[];
    busy?: string[];
    status?: CallStatus;
  };
  if (!r?.ok) {
    if (r?.error === 'call_in_progress' && r.call_id) {
      return { ok: false, usedLive: true, error: 'call_in_progress', inProgressCallId: r.call_id };
    }
    if (r?.error === 'already_in_call') {
      return { ok: false, usedLive: true, error: 'You are already on another call.' };
    }
    return { ok: false, usedLive: true, error: r?.error ?? 'Could not start the call.' };
  }
  void pushRing({ userIds: r.ringing ?? [], channelId, callId: r.call_id!, kind, added: false });
  const snap = await fetchCallState(r.call_id!);
  return {
    ok: true,
    usedLive: true,
    call: snap?.call,
    busyUserIds: r.busy ?? [],
    ringingUserIds: r.ringing ?? [],
  };
}

export async function acceptCall(callId: string): Promise<CallWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, error: NOT_LIVE };
  }
  const { data, error } = await supabase.rpc('respond_to_call', {
    p_call_id: callId,
    p_action: 'accept',
  });
  if (error) return { ok: false, usedLive: true, error: friendly(error.message) };
  const r = data as { ok: boolean; error?: string };
  if (!r?.ok) {
    const code = r?.error ?? 'failed';
    const text =
      code === 'call_ended'
        ? 'This call has already ended.'
        : code === 'already_in_call'
          ? 'You are already on another call.'
          : code === 'call_full'
            ? 'This call is full. For now a call takes up to 10 people.'
            : 'Could not join the call.';
    return { ok: false, usedLive: true, error: text, code };
  }
  const snap = await fetchCallState(callId);
  return { ok: true, usedLive: true, call: snap?.call };
}

export async function declineCall(callId: string): Promise<CallWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, error: NOT_LIVE };
  }
  const { error } = await supabase.rpc('respond_to_call', { p_call_id: callId, p_action: 'decline' });
  if (error) return { ok: false, usedLive: true, error: friendly(error.message) };
  return { ok: true, usedLive: true };
}

/** Leave the call. It keeps going for others; it ends by itself when you were the last person. */
export async function leaveCall(callId: string): Promise<CallWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, error: NOT_LIVE };
  }
  const { error } = await supabase.rpc('leave_call', { p_call_id: callId });
  if (error) return { ok: false, usedLive: true, error: friendly(error.message) };
  return { ok: true, usedLive: true };
}

/** End for everyone (only the person who started the call). */
export async function endCallForAll(callId: string): Promise<CallWriteResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, error: NOT_LIVE };
  }
  const { error } = await supabase.rpc('end_call_for_all', { p_call_id: callId });
  if (error) return { ok: false, usedLive: true, error: friendly(error.message) };
  return { ok: true, usedLive: true };
}

export type InviteResult = {
  ok: boolean;
  error?: string;
  ringing: string[];
  busy: string[];
  skipped: { user_id: string; reason: string }[];
};

/** Add people to a live call: rings their phones (in-app ring + push). */
export async function inviteToCall(call: ChatCall, userIds: string[]): Promise<InviteResult> {
  if (!userIds.length) return { ok: true, ringing: [], busy: [], skipped: [] };
  const { data, error } = await supabase.rpc('invite_to_call', {
    p_call_id: call.id,
    p_user_ids: userIds,
  });
  if (error) return { ok: false, error: friendly(error.message), ringing: [], busy: [], skipped: [] };
  const r = data as {
    ok: boolean;
    error?: string;
    ringing?: string[];
    busy?: string[];
    skipped?: { user_id: string; reason: string }[];
  };
  if (!r?.ok) {
    return {
      ok: false,
      error: r?.error === 'call_ended' ? 'The call has ended.' : r?.error ?? 'Could not add people.',
      ringing: [],
      busy: [],
      skipped: [],
    };
  }
  void pushRing({
    userIds: r.ringing ?? [],
    channelId: call.channelId,
    callId: call.id,
    kind: call.kind,
    added: true,
  });
  return { ok: true, ringing: r.ringing ?? [], busy: r.busy ?? [], skipped: r.skipped ?? [] };
}

type RpcSnapshot = {
  ok: boolean;
  error?: string;
  call?: RpcCall;
  participants?: {
    user_id: string;
    name: string;
    initials: string | null;
    state: ParticipantState;
    joined_at: string | null;
    invited_at: string | null;
  }[];
  my_state?: ParticipantState | null;
};

function mapSnapshot(r: RpcSnapshot): CallSnapshot | null {
  if (!r?.ok || !r.call) return null;
  return {
    call: mapRpcCall(r.call),
    participants: (r.participants ?? []).map((p) => ({
      userId: p.user_id,
      name: p.name,
      initials: p.initials ?? undefined,
      state: p.state,
      joinedAt: p.joined_at ?? undefined,
      invitedAt: p.invited_at ?? undefined,
    })),
    myState: r.my_state ?? null,
  };
}

export async function fetchCallState(callId: string): Promise<CallSnapshot | null> {
  if (!supabaseConfigured || !(await hasLiveSession())) return null;
  const { data, error } = await supabase.rpc('call_state', { p_call_id: callId });
  if (error) return null;
  return mapSnapshot(data as RpcSnapshot);
}

/** Heartbeat + fresh state. `null` = request failed (network); a snapshot = server answered. */
export async function callHeartbeat(callId: string): Promise<CallSnapshot | null> {
  if (!supabaseConfigured) return null;
  try {
    const { data, error } = await supabase.rpc('call_heartbeat', { p_call_id: callId });
    if (error) return null;
    return mapSnapshot(data as RpcSnapshot);
  } catch {
    return null;
  }
}

export async function getCall(callId: string): Promise<ChatCall | null> {
  return (await fetchCallState(callId))?.call ?? null;
}

/** Calls ringing for me right now (also sweeps stale calls server-side). */
export async function listRingingCalls(): Promise<RingingCall[]> {
  if (!supabaseConfigured || !(await hasLiveSession())) return [];
  const { data, error } = await supabase.rpc('my_ringing_calls');
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    callId: String(r.call_id),
    channelId: String(r.channel_id),
    kind: (r.kind === 'video' ? 'video' : 'voice') as CallKind,
    callerId: String(r.caller_id),
    callerName: String(r.caller_name ?? 'Teammate'),
    invitedByName: String(r.invited_by_name ?? r.caller_name ?? 'Teammate'),
    channelKind: (r.channel_kind as 'dm' | 'group' | 'general') ?? 'dm',
    channelName: (r.channel_name as string | null) ?? null,
    invitedAt: String(r.invited_at ?? ''),
    joinedCount: Number(r.joined_count ?? 0),
  }));
}

export type InvitablePerson = {
  userId: string;
  name: string;
  initials: string;
  role: string;
  branchId: string | null;
  callState: ParticipantState | null;
};

/** People the signed-in person may add to this call (active, in scope — decided by the server). */
export async function listInvitablePeople(callId: string): Promise<{
  people: InvitablePerson[];
  error?: string;
}> {
  const { data, error } = await supabase.rpc('call_invitable_people', { p_call_id: callId });
  if (error) return { people: [], error: friendly(error.message) };
  const people = ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const name = String(r.full_name ?? 'Colleague');
    return {
      userId: String(r.user_id),
      name,
      initials:
        (r.initials as string | null)?.trim() ||
        name
          .split(/\s+/)
          .map((s) => s[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),
      role: String((r.job_title as string | null)?.trim() || r.role || 'worker'),
      branchId: (r.branch_id as string | null) ?? null,
      callState: (r.call_state as ParticipantState | null) ?? null,
    };
  });
  return { people };
}

export async function cleanupStaleCalls(): Promise<void> {
  if (!supabaseConfigured || !(await hasLiveSession())) return;
  const { error } = await supabase.rpc('cleanup_stale_calls');
  if (error) console.warn('cleanup_stale_calls', error.message);
}

/** Latest ringing/active call on a chat (used for the "call in progress · Join" banner). */
export async function getOpenCallForChannel(channelId: string): Promise<ChatCall | null> {
  if (!supabaseConfigured || !(await hasLiveSession())) return null;
  const { data, error } = await supabase
    .from('chat_calls')
    .select('id, org_id, channel_id, caller_id, kind, status, created_at, answered_at, ended_at')
    .eq('channel_id', channelId)
    .in('status', ['ringing', 'active'])
    .gt('created_at', new Date(Date.now() - 8 * 3600 * 1000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, string | null>;
  return {
    id: String(row.id),
    orgId: row.org_id ?? undefined,
    channelId: String(row.channel_id),
    callerId: String(row.caller_id),
    kind: row.kind === 'video' ? 'video' : 'voice',
    status: row.status as CallStatus,
    createdAt: String(row.created_at),
    answeredAt: row.answered_at ?? undefined,
    endedAt: row.ended_at ?? undefined,
  };
}

export type CallSubscription = { unsubscribe: () => void };

/** Row changes of calls in a chat (status changes) — drives the in-chat "Join" banner. */
export function subscribeChannelCalls(
  channelId: string,
  onChange: (call: ChatCall) => void,
): CallSubscription {
  if (!supabaseConfigured) return { unsubscribe: () => undefined };
  const channel = supabase
    .channel(`chat-calls:${channelId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_calls', filter: `channel_id=eq.${channelId}` },
      (payload) => {
        const row = (payload.new ?? payload.old) as Partial<RpcCall> & { id?: string };
        if (!row?.id || !row.status) return;
        onChange({
          id: row.id,
          channelId: row.channel_id ?? channelId,
          callerId: row.caller_id ?? '',
          kind: row.kind === 'video' ? 'video' : 'voice',
          status: row.status,
          createdAt: row.created_at ?? new Date().toISOString(),
          answeredAt: row.answered_at ?? undefined,
          endedAt: row.ended_at ?? undefined,
        });
      },
    )
    .subscribe();
  return { unsubscribe: () => void supabase.removeChannel(channel) };
}

/** Re-fetch trigger for one call: call row + its participants changed. */
export function subscribeCall(callId: string, onChange: () => void): CallSubscription {
  if (!supabaseConfigured) return { unsubscribe: () => undefined };
  const channel = supabase
    .channel(`call-state:${callId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_calls', filter: `id=eq.${callId}` },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_call_participants', filter: `call_id=eq.${callId}` },
      () => onChange(),
    )
    .subscribe();
  return { unsubscribe: () => void supabase.removeChannel(channel) };
}

/** Fires when someone starts ringing ME (new / updated participant row for my user). */
export function subscribeMyCallInvites(userId: string, onChange: () => void): CallSubscription {
  if (!supabaseConfigured || !userId) return { unsubscribe: () => undefined };
  const channel = supabase
    .channel(`call-invites:${userId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_call_participants', filter: `user_id=eq.${userId}` },
      () => onChange(),
    )
    .subscribe();
  return { unsubscribe: () => void supabase.removeChannel(channel) };
}

export async function myUserId(): Promise<string | null> {
  return getAuthUserId();
}
