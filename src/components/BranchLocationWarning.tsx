import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { getMyBranchLocationStatus, type BranchLocationStatus } from '../lib/geofence';
import { pushFromHome } from '../utils/navOrigin';
import { colors, font, radius, layout } from '../theme/tokens';

type Props = {
  /** Route that opens the "Set location" form; the branch id is passed as ?branchId=. */
  editRoute: string;
};

/**
 * Warning card for CEO / HR Home: shown only when their own branch has no latitude/longitude yet
 * (workers cannot check in until it is set). Renders nothing in demo mode or when the status can't be read.
 */
export function BranchLocationWarning({ editRoute }: Props) {
  const router = useRouter();
  const [st, setSt] = useState<BranchLocationStatus>({ state: 'unknown' });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getMyBranchLocationStatus(true).then((s) => {
        if (active) setSt(s);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  if (st.state !== 'missing') return null;
  const branchId = st.branchId;
  return (
    <View style={styles.card} accessibilityRole="alert">
      <Text style={styles.title}>Branch has no map position</Text>
      <Text style={styles.body}>
        {st.branchName} has no location set, so nobody in this branch can check in. Set the position now (use this
        phone’s location while you are at the branch, or type the coordinates).
      </Text>
      <Pressable
        style={styles.btn}
        onPress={() => pushFromHome(router, editRoute, { branchId })}
        accessibilityRole="button"
      >
        <Text style={styles.btnText}>Set location</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.softWarn,
    borderColor: colors.warning,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: layout.cardGap,
    gap: 8,
  },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.warning },
  body: { fontFamily: font.regular, fontSize: 13, color: colors.ink, lineHeight: 19 },
  btn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.teal,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  btnText: { fontFamily: font.semibold, fontSize: 13, color: '#fff' },
});
