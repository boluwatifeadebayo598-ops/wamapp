import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName, RequireAuth} from '../../src/components';
import { colors, font } from '../../src/theme/tokens';
import { isOnTicketsIssue, setOnTicketsIssue, setPeopleFromProfile } from '../../src/utils/hrNav';
import { useChatUnread } from '../../src/lib/chatUnread';
import { useTabBadges } from '../../src/lib/tabBadges';
import { TAB_BACK_BEHAVIOR } from '../../src/lib/tabNav';
import { useTabStackHygiene } from '../../src/lib/useTabHygiene';


function TabIcon({
  name,
  focused,
  badge,
}: {
  name: IconName;
  focused: boolean;
  badge?: number;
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

export default function HrTabsLayout() {
  const hygiene = useTabStackHygiene();
  const chatUnread = useChatUnread().total;
  const badges = useTabBadges();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottom = Math.max(insets.bottom, 8);

  return (
    <RequireAuth role="hr">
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
        name="people"
        options={{
          title: 'People',
          tabBarLabel: ({ focused }) => <TabLabel label="People" focused={focused} />,
          tabBarIcon: ({ focused }) => <TabIcon name="team" focused={focused} badge={badges.team} />,
        }}
        listeners={{
          tabPress: () => {
            // People tab root has no back — clear profile origin.
            setPeopleFromProfile(false);
            router.replace('/(hr)/people' as never);
          },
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
        name="tickets"
        options={{
          title: 'Tickets',
          tabBarLabel: ({ focused }) => <TabLabel label="Tickets" focused={focused} />,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="tickets" focused={focused} badge={badges.tickets} />
          ),
        }}
        listeners={{
          // Only when user taps the Tickets tab itself — never on blur.
          // Blur used to replace → tickets and fought Home back (tab bar freeze).
          tabPress: () => {
            if (isOnTicketsIssue()) {
              setOnTicketsIssue(false);
              router.replace('/(hr)/tickets' as never);
            }
          },
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          tabBarLabel: ({ focused }) => <TabLabel label="Chats" focused={focused} />,
          tabBarIcon: ({ focused }) => <TabIcon name="chats" focused={focused} badge={chatUnread} />,
        }}
      />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="assign-shifts" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="remotes" options={{ href: null }} />
      <Tabs.Screen name="setup" options={{ href: null }} />
      <Tabs.Screen name="work-hours" options={{ href: null }} />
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
});
