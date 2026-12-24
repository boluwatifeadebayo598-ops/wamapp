import React, { useEffect, useRef } from 'react';
import { Animated, Easing, ViewStyle, StyleProp } from 'react-native';

type Props = {
  children: React.ReactNode;
  /** ms before the entrance starts (use small steps for a staggered feel). */
  delay?: number;
  /** direction the element travels from */
  from?: 'bottom' | 'right' | 'left' | 'none';
  distance?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Small entrance animation (fade + slide) built on core Animated with the native driver
 * (no extra native module, safe in Expo Go). Give it a `key` to replay when content changes.
 */
export function Enter({ children, delay = 0, from = 'bottom', distance = 14, duration = 380, style }: Props) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.timing(v, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [v, delay, duration]);

  const offset = v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  const transform =
    from === 'bottom'
      ? [{ translateY: offset }]
      : from === 'right'
        ? [{ translateX: offset }]
        : from === 'left'
          ? [{ translateX: Animated.multiply(offset, -1) }]
          : [];
  return <Animated.View style={[{ opacity: v, transform }, style]}>{children}</Animated.View>;
}
