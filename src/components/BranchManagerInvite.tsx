import { roleTitle } from '../lib/orgTermsStore';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from './Button';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { TextField } from './TextField';
import { useDismissTo, DEV_TOOLS_GUTTER } from '../lib/useDismissTo';
import { createInvite, emailAlreadyInvited, formatInviteEmailError, resendInvite, sendInviteEmail } from '../lib/invites';
import { colors, font, radius } from '../theme/tokens';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * CEO: invite the Branch Manager of one branch (name + email; the branch is fixed). Reuses the normal invite row + email
 * flow, so when they accept they land as that branch's manager (SQL 035 trigger) and can invite its HR/Admin and workers.
 * Also used from the "Who manages this branch?" step after creating a branch (multi-location companies only).
 */
export function BranchManagerInvite({
  branchId,
  branchName,
  backHref,
  doneHref,
  skippable = false,
}: {
  branchId: string;
  branchName: string;
  backHref: string;
  doneHref: string;
  /** Shown right after creating a branch: the manager can be added later from the branch screen. */
  skippable?: boolean;
}) {
  const router = useRouter();
  const dismissTo = useDismissTo(router);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<null | { inviteId?: string; mailed: boolean; live: boolean; error?: string }>(null);
  const valid = name.trim().length > 1 && EMAIL_RE.test(email.trim());

  const send = async () => {
    if (busy || !valid) return;
    setBusy(true);
    try {
      if (await emailAlreadyInvited(email)) {
        Alert.alert('Already invited', `${email.trim()} already has a pending invite or a Wamapp account. Use a different email, or resend the existing invite from the branch screen.`);
        return;
      }
      const r = await createInvite({
        email: email.trim(),
        fullName: name.trim(),
        role: 'Branch Manager',
        jobTitle: roleTitle('branch') ?? 'Branch Manager',
        branchId,
      });
      if (!r.ok) {
        Alert.alert('Invite failed', r.error ?? 'Try again');
        return;
      }
      let mailed = false;
      let error: string | undefined;
      if (r.usedLive && r.token) {
        const m = await sendInviteEmail({ email: email.trim(), fullName: name.trim(), token: r.token, inviteId: r.id });
        mailed = m.ok;
        error = m.ok ? undefined : m.error;
      }
      setSent({ inviteId: r.id, mailed, live: r.usedLive, error });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!sent?.inviteId || busy) return;
    setBusy(true);
    const m = await resendInvite(sent.inviteId);
    setBusy(false);
    setSent({ ...sent, mailed: m.ok, error: m.ok ? undefined : m.error });
  };

  return (
    <Screen scroll tabFriendly contentStyle={{ paddingBottom: 24 + DEV_TOOLS_GUTTER }}>
      <ScreenHeader title="Branch Manager" href={backHref as never} replace />
      {sent ? (
        <View style={styles.card}>
          <Text style={styles.h}>{sent.mailed ? 'Invite emailed' : sent.live ? 'Invite created' : 'Invite saved (demo)'}</Text>
          <Text style={styles.p}>
            {sent.mailed
              ? `${name.trim()} · ${email.trim()} will manage ${branchName}. They log in with that email, set a password, and see only this branch.`
              : sent.live
                ? `Invite stored for ${name.trim()} · ${email.trim()}, but the email could not be sent${sent.error ? ` (${formatInviteEmailError(sent.error)})` : ''}. Resend it from here or from the branch screen.`
                : 'Demo mode: no live session, nothing was emailed.'}
          </Text>
          {sent.live ? <Button label={busy ? 'Sending…' : 'Resend email'} variant="secondary" disabled={busy} onPress={resend} /> : null}
          <View style={{ height: 10 }} />
          <Button label="Done" onPress={() => dismissTo(doneHref as never)} />
        </View>
      ) : (
        <>
          <Text style={styles.h}>Who manages {branchName}?</Text>
          <Text style={styles.p}>
            They get an email invite as Branch Manager of this branch only. After they sign in they can invite this branch’s HR/Admin and workers.
          </Text>
          <TextField label="Full name" value={name} onChangeText={setName} style={{ marginBottom: 12 }} />
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            style={{ marginBottom: 12 }}
          />
          <View style={styles.fixed}>
            <Text style={styles.fixedL}>Branch</Text>
            <Text style={styles.fixedV}>{branchName}</Text>
          </View>
          <Button label={busy ? 'Sending…' : 'Send invite'} disabled={!valid || busy} onPress={send} />
          {skippable ? (
            <>
              <View style={{ height: 10 }} />
              <Button label="Skip for now" variant="ghost" onPress={() => dismissTo(doneHref as never)} />
              <Text style={styles.skipNote}>You can add or change the Branch Manager later from this branch’s screen (Team → branch).</Text>
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19, marginTop: 6, marginBottom: 16 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 16 },
  skipNote: { fontFamily: font.regular, fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 17 },
  fixed: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 16,
  },
  fixedL: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  fixedV: { fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginTop: 2 },
});
