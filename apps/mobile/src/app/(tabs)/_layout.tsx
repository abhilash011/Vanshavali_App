import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/translations';
import { COLORS } from '../../theme/tokens';

export default function TabsLayout() {
  const { session, initializing } = useAuth();
  const { t } = useLanguage();

  if (!initializing && !session) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.navy,
        tabBarInactiveTintColor: '#7C8596',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: COLORS.border,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t('overview'),
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⌂</Text>,
        }}
      />
      <Tabs.Screen
        name="tree"
        options={{
          title: t('familyTrees'),
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⌘</Text>,
        }}
      />
      <Tabs.Screen
        name="milestones"
        options={{
          title: t('milestones'),
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>✦</Text>,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('profile'),
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>◉</Text>,
        }}
      />
    </Tabs>
  );
}
