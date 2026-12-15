import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Tabs, router } from 'expo-router';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '@/components/motion';
import { theme } from '@/components/ui';
import { useAiEnabled } from '@/lib/aiEnabled';
import { medium, select } from '@/lib/haptics';
import { useScheme } from '@/components/theme';

function icon(name: SFSymbol) {
  const TabBarIcon = ({ focused }: { focused: boolean }) => <TabIcon name={name} focused={focused} />;
  TabBarIcon.displayName = 'TabBarIcon';
  return TabBarIcon;
}

function TabIcon({ name, focused }: { name: SFSymbol; focused: boolean }) {
  useScheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(focused ? 1 : 0.92);
  useEffect(() => {
    if (reduced) {
      scale.value = 1;
      return;
    }
    // Selecting a tab lifts its icon slightly; leaving it settles back.
    scale.value = focused
      ? withSequence(withTiming(1.07, { duration: 110 }), withSpring(1, { damping: 24, stiffness: 260 }))
      : withSpring(0.92, { damping: 24, stiffness: 260 });
  }, [focused, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={animated}>
      <SymbolView name={name} tintColor={focused ? theme.moss : theme.muted} size={22} />
    </Animated.View>
  );
}

export default function TabLayout() {
  useScheme();
  // With AI turned off in Privacy, the assistant tab disappears.
  const aiOn = useAiEnabled();
  return (
    <Tabs
      // A light tick when a tab is pressed (silent when Haptics is off in Profile).
      screenListeners={{ tabPress: () => select() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.moss,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: {
          backgroundColor: theme.tabBar,
          borderTopColor: theme.line,
          height: Platform.OS === 'ios' ? 88 : 64,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
        sceneStyle: { backgroundColor: theme.paper },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('house.fill') }} />
      <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: icon('magnifyingglass') }} />
      <Tabs.Screen
        name="companion"
        options={{
          href: aiOn ? undefined : null,
          title: '',
          tabBarIcon: () => (
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: theme.clay,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 18,
                borderWidth: 4,
                borderColor: theme.paper,
              }}>
              <SymbolView name="sparkles" tintColor={theme.onClay} size={24} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="trips"
        // The full name does not fit under a tab icon; screen readers still get it.
        options={{
          title: 'Travel Spaces',
          tabBarLabel: 'Spaces',
          tabBarAccessibilityLabel: 'Travel Spaces',
          tabBarIcon: icon('briefcase.fill'),
        }}
        // Long-press the tab: the same "Create a New Trip" screen as the + menu.
        listeners={{
          tabLongPress: () => {
            medium();
            router.push('/new-space');
          },
        }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person.fill') }} />
    </Tabs>
  );
}
