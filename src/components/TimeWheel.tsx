import React, { useCallback, useEffect, useRef } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius } from '../theme/tokens';
import { fromParts, toParts, type Meridiem } from '../lib/workLogTime';

const ITEM_H = 44;
const VISIBLE = 5; // items visible; the middle one is the selected one
const HEIGHT = ITEM_H * VISIBLE;
const PAD = (HEIGHT - ITEM_H) / 2;

type WheelProps<T extends string | number> = {
  items: T[];
  selected: number; // index
  onSelect: (index: number) => void;
  label: (item: T) => string;
  width: number;
  accessibilityLabel: string;
};

/** One snapping column. The selected index is applied once on mount (remount with a new `key` to jump). */
function Wheel<T extends string | number>({ items, selected, onSelect, label, width, accessibilityLabel }: WheelProps<T>) {
  const ref = useRef<ScrollView>(null);
  const last = useRef(selected);

  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo({ y: selected * ITEM_H, animated: false }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settle = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const i = Math.max(0, Math.min(items.length - 1, Math.round(e.nativeEvent.contentOffset.y / ITEM_H)));
      if (i !== last.current) {
        last.current = i;
        onSelect(i);
      }
    },
    [items.length, onSelect],
  );

  return (
    <View style={{ width, height: HEIGHT }} accessibilityLabel={accessibilityLabel} accessibilityRole="adjustable">
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate="fast"
        nestedScrollEnabled
        onMomentumScrollEnd={settle}
        onScrollEndDrag={settle}
        contentContainerStyle={{ paddingVertical: PAD }}
      >
        {items.map((it, i) => (
          <Pressable
            key={String(it)}
            style={styles.item}
            onPress={() => {
              last.current = i;
              ref.current?.scrollTo({ y: i * ITEM_H, animated: true });
              onSelect(i);
            }}
          >
            <Text style={[styles.itemText, i === selected && styles.itemOn]}>{label(it)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const MERIDIEMS: Meridiem[] = ['AM', 'PM'];

type Props = {
  /** "HH:MM" (24 h). */
  value: string;
  onChange: (hm: string) => void;
};

/**
 * Clock-style time picker: hour, minute and AM/PM wheels. Remount (change `key`) to load a different time into it.
 * Every minute can be picked (8:59 is possible).
 */
export function TimeWheel({ value, onChange }: Props) {
  const p = toParts(value);
  const cur = useRef(p);
  cur.current = p;

  const emit = (next: Partial<{ hour: number; minute: number; meridiem: Meridiem }>) => {
    const c = cur.current;
    const n = { hour: next.hour ?? c.hour, minute: next.minute ?? c.minute, meridiem: next.meridiem ?? c.meridiem };
    cur.current = n;
    onChange(fromParts(n.hour, n.minute, n.meridiem));
  };

  return (
    <View style={styles.wrap}>
      <View pointerEvents="none" style={styles.band} />
      <Wheel items={HOURS} selected={HOURS.indexOf(p.hour)} onSelect={(i) => emit({ hour: HOURS[i] })} label={(h) => String(h)} width={84} accessibilityLabel="Hour" />
      <Text style={styles.colon}>:</Text>
      <Wheel items={MINUTES} selected={p.minute} onSelect={(i) => emit({ minute: MINUTES[i] })} label={(m) => String(m).padStart(2, '0')} width={84} accessibilityLabel="Minute" />
      <Wheel items={MERIDIEMS} selected={MERIDIEMS.indexOf(p.meridiem)} onSelect={(i) => emit({ meridiem: MERIDIEMS[i] })} label={(m) => m} width={84} accessibilityLabel="AM or PM" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: HEIGHT },
  band: {
    position: 'absolute',
    left: 8,
    right: 8,
    top: PAD,
    height: ITEM_H,
    borderRadius: radius.md,
    backgroundColor: colors.soft,
  },
  item: { height: ITEM_H, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontFamily: font.medium, fontSize: 20, color: colors.muted },
  itemOn: { fontFamily: font.bold, fontSize: 24, color: colors.teal },
  colon: { fontFamily: font.bold, fontSize: 24, color: colors.teal, marginHorizontal: -6, marginTop: -2 },
});
