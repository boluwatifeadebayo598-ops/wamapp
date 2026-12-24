import React, { useMemo } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { DEV_TOOLS_GUTTER, useDismissTo } from '../../../src/lib/useDismissTo';
import { Button, Screen, ScreenHeader } from '../../../src/components';
import { formatInviteEmailError, inviteDeepLink, inviteHttpsLink, inviteOpenLink } from '../../../src/lib/invites';
import { colors, font, radius } from '../../../src/theme/tokens';

export default function ActivationSent() {
  const { name, email, token, live, emailSent, emailError, from } = useLocalSearchParams<{
    name: string;
    email: string;
    token?: string;
    live?: string;
    emailSent?: string;
    emailError?: string;
    from?: string;
  }>();
  const doneHref = from === 'home' ? '/(national)/home' : '/(national)/team';
  const router = useRouter();
  const dismissTo = useDismissTo(router);
  const deepLink = token ? inviteDeepLink(String(token)) : null;
  const httpsLink = token ? inviteHttpsLink(String(token)) : null;
  const mailed = emailSent === '1';
  const mailFailed = live === '1' && emailSent === '0';

  const headline = useMemo(() => {
    if (live !== '1') return 'Invite saved (demo)';
    if (mailed) return 'Email sent';
    return 'Invite created';
  }, [live, mailed]);

  const body = useMemo(() => {
    const who = `${name || 'worker'} · ${email || 'their inbox'}`;
    if (live !== '1') {
      return `Invite for ${who}. Demo path (no live session) — share the sign-in instructions below.`;
    }
    if (mailed) {
      return `Invite emailed to ${email || 'invitee'}. They open Wamapp → Log in with that email → set their password (no email code).`;
    }
    return `Invite stored for ${who}. Couldn't auto-email — share the link below.`;
  }, [live, mailed, name, email]);

  const onShare = async () => {
    if (!deepLink) return;
    const openLink = token ? inviteOpenLink(String(token)) : deepLink;
    const message = [
      `You're invited to Wamapp.`,
      `Open Wamapp → Log in with email → enter ${email || 'your work email'} → set your password.`,
      `Optional link:`,
      openLink || deepLink,
      deepLink && openLink && deepLink !== openLink ? `APK link: ${deepLink}` : '',
      httpsLink && httpsLink !== openLink && httpsLink !== deepLink ? `Or: ${httpsLink}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ message, title: 'Wamapp invite' });
    } catch {
      Alert.alert('Share', 'Could not open share sheet. Copy the link manually.');
    }
  };

  return (
    <Screen scroll tabFriendly contentStyle={{ justifyContent: 'center', paddingRight: DEV_TOOLS_GUTTER, paddingBottom: DEV_TOOLS_GUTTER }}>
      <ScreenHeader title="Invite sent" href={doneHref} homeHref="/(national)/home" replace />
      <View style={styles.card}>
        <Text style={styles.icon}>{mailed ? '✓' : '✉'}</Text>
        <Text style={styles.h}>{headline}</Text>
        <Text style={styles.p}>{body}</Text>
        {mailFailed && emailError ? (
          <Text style={styles.err} selectable>
            {formatInviteEmailError(String(emailError))}
          </Text>
        ) : null}
        {mailFailed && deepLink ? (
          <>
            <Text style={styles.fallbackLabel}>Share this link instead</Text>
            <Text style={styles.link} selectable>
              {deepLink}
            </Text>
            <Button
              label="Share invite link"
              variant="secondary"
              onPress={onShare}
              style={{ marginTop: 12, alignSelf: 'stretch' }}
            />
          </>
        ) : null}
        {mailed && deepLink ? (
          <Text style={styles.note} selectable>
            Backup link: {deepLink}
          </Text>
        ) : null}
        {live !== '1' && deepLink ? (
          <>
            <Text style={styles.link} selectable>
              {deepLink}
            </Text>
            <Button
              label="Share invite link"
              variant="secondary"
              onPress={onShare}
              style={{ marginTop: 12, alignSelf: 'stretch' }}
            />
          </>
        ) : null}
        <Button
          label="Done"
          onPress={() => dismissTo(doneHref as never)}
          style={{ marginTop: 16, alignSelf: 'stretch' }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    alignItems: 'center',
  },
  icon: { fontSize: 36, marginBottom: 12 },
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink },
  p: {
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  err: {
    marginTop: 10,
    fontFamily: font.regular,
    fontSize: 12,
    color: '#B45309',
    textAlign: 'center',
  },
  fallbackLabel: {
    marginTop: 14,
    fontFamily: font.semibold,
    fontSize: 13,
    color: colors.ink,
  },
  link: {
    marginTop: 8,
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.teal,
    textAlign: 'center',
  },
  note: {
    marginTop: 10,
    fontFamily: font.regular,
    fontSize: 11,
    color: colors.muted,
    textAlign: 'center',
  },
});
