import React, { useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from './Button';
import { deleteMyAccount } from '../lib/account';
import { colors } from '../theme/tokens';

/** In-app account deletion (required by Apple and Google Play). Two confirmations, honest outcome messages. */
export function DeleteAccountButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const res = await deleteMyAccount();
      if (!res.ok) {
        Alert.alert('Account not deleted', res.error ?? 'Try again.');
        return;
      }
      Alert.alert(
        'Account deleted',
        res.orgDeleted
          ? 'Your account and your organisation have been deleted.'
          : 'Your account has been deleted and your personal details removed.',
      );
      router.replace('/login');
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    Alert.alert(
      'Delete your account?',
      'This permanently removes your profile, e-mail and sign-in, and stops all notifications. ' +
        'Records your employer needs (attendance, requests, tickets, chat history) stay on the organisation under "Deleted user". ' +
        'If you are the only person in your organisation as CEO, the organisation is deleted too. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Are you absolutely sure?', 'Your account will be deleted now.', [
              { text: 'Keep my account', style: 'cancel' },
              { text: 'Delete forever', style: 'destructive', onPress: () => void run() },
            ]),
        },
      ],
    );
  };

  return <Button label="Delete account" variant="ghost" loading={busy} onPress={confirm} textStyle={{ color: colors.danger }} />;
}
