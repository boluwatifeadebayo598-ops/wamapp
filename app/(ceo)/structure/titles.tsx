import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { Screen, ScreenHeader } from '../../../src/components';
import { OrgTitlesEditor } from '../../../src/components/OrgTitlesEditor';
import { colors, font } from '../../../src/theme/tokens';

/** CEO: the organisation type and the titles people see (Senior Pastor, Principal, Teacher ...). */
export default function TitlesScreen() {
  return (
    <Screen scroll>
      <ScreenHeader title="Titles & wording" href="/(ceo)/structure" />
      <Text style={styles.h}>Titles & wording</Text>
      <OrgTitlesEditor />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4, marginBottom: 12 },
});
