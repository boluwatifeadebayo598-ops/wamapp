import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName, RequireAuth} from '../../src/components';
import { colors, font } from '../../src/theme/tokens';
import { useChatUnread } from '../../src/lib/chatUnread';
import { useTabBadges } from '../../src/lib/tabBadges';
import { TAB_BACK_BEHAVIOR } from '../../src/lib/tabNav';
import { useTabStackHygiene } from '../../src/lib/useTabHygiene';

function TabIcon({
  name,
  focused,
  badge,
  dot,
}: {
  name: IconName;
  focused: boolean;
  badge?: number;
  dot?: boolean;
}) {
  return (
    <View style={styles.iconWrap}>
      <Icon
        name={name}
        size={22}
        color={focused ? colors.teal : colors.muted}
        filled={focused}
      />
      {badge && badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 999 ? '999+' : badge}</Text>
        </View>
      ) : null}
      {dot && !(badge && badge > 0) ? <View style={styles.dot} /> : null}
    </View>
  );
}

function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  return (
    <Text
      style={{
        fontFamily: focused ? font.semibold : font.medium,
        fontSize: 10,
        color: focused ? colors.teal : colors.muted,
        marginTop: 2,
      }}
    >
      {label}
    </Text>
  );
}

export default function WorkerTabsLayout() {
  const hygiene = useTabStackHygiene();
  const chatUnread = useChatUnread().total;
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);

  const badges = useTabBadges();

  return (
    <RequireAuth role="worker">
    <Tabs
      backBehavior={TAB_BACK_BEHAVIOR}
      screenListeners={hygiene as never}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 56 + bottom,
          paddingBottom: bottom,
          paddingTop: 6,
        },
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarLabel: ({ focused }) => <TabLabel label="Home" focused={focused} />,
          tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: 'Requests',
          tabBarLabel: ({ focused }) => <TabLabel label="Requests" focused={focused} />,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="requests" focused={focused} badge={badges.requests} />
          ),
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chat',
          tabBarLabel: ({ focused }) => <TabLabel label="Chat" focused={focused} />,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="chats" focused={focused} badge={chatUnread} />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Notifications',
          tabBarLabel: ({ focused }) => <TabLabel label="Notifications" focused={focused} />,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="bell" focused={focused} badge={badges.notices} />
          ),
        }}
      />
      <Tabs.Screen
        name="tickets"
        options={{
          title: 'Tickets',
          tabBarLabel: ({ focused }) => <TabLabel label="Tickets" focused={focused} />,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="tickets" focused={focused} badge={badges.tickets} />
          ),
        }}
      />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="complaints" options={{ href: null }} />
      <Tabs.Screen name="standing" options={{ href: null }} />
    </Tabs>
    </RequireAuth>
  );
}

const styles = StyleSheet.create({
  iconWrap: { width: 28, height: 24, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  badgeText: { color: '#fff', fontFamily: font.bold, fontSize: 9, lineHeight: 11 },
  dot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
});
