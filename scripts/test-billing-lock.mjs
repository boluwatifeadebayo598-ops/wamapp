// The view-only rules: what is refused when an organisation's plan has ended, and what stays open.
import assert from 'node:assert/strict';
import { setBillingState, isBlockedTable, isBlockedRpc, blockedQuery, getBillingState, VIEW_ONLY_MESSAGE } from '../src/lib/billingLock.ts';

let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok -', m); };

// not locked: nothing is refused
for (const st of ['unknown', 'trial', 'active', 'grace']) {
  setBillingState(st);
  ok(!isBlockedTable('messages') && !isBlockedRpc('create_department_with_head'), `state "${st}": nothing is refused`);
}

setBillingState('locked');
ok(getBillingState() === 'locked', 'locked state is stored');
for (const t of ['messages', 'tickets', 'requests', 'work_logs', 'attendance_events', 'profiles', 'invites']) ok(isBlockedTable(t), `locked: changes to "${t}" are refused`);
for (const t of ['push_tokens', 'device_tokens', 'notifications', 'message_reads', 'client_errors']) ok(!isBlockedTable(t), `locked: "${t}" stays open`);
for (const f of ['create_or_get_dm', 'start_call', 'clock_out', 'send_message', 'decide_request', 'set_org_terms', 'save_company_schedule', 'report_content', 'approve_something', 'assign_person_shift']) ok(isBlockedRpc(f), `locked: ${f}() is refused`);
for (const f of ['chat_list_overview', 'home_dashboard_stats', 'standing_report', 'billing_status', 'ensure_my_profile', 'accept_pending_invite_for_me', 'delete_my_account', 'complete_onboarding', 'register_push_token', 'mark_channel_messages_read', 'leave_call', 'end_call_for_all', 'call_heartbeat', 'lookup_email_join_status', 'chat_open', 'my_ringing_calls'])
  ok(!isBlockedRpc(f), `locked: ${f}() stays open (reading, set-up, leaving a call)`);

// the stand-in query answers the same way however it is chained
const r1 = await blockedQuery();
ok(r1.error.code === 'VIEW_ONLY' && r1.error.message === VIEW_ONLY_MESSAGE && r1.data === null, 'a refused change resolves to a clear error');
const r2 = await blockedQuery().select('id').single();
ok(r2.error && r2.error.code === 'VIEW_ONLY', 'chained .select().single() still resolves to the error');
ok(!/pay|price|upgrade|subscri|\$/i.test(VIEW_ONLY_MESSAGE), 'the message says nothing about money (store rules)');
console.log(`${pass} view-only checks passed`);
