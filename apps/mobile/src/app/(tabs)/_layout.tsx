import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { AppMenuProvider } from '../../context/AppMenuContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/translations';

export default function TabsLayout() {
  const { session, initializing } = useAuth();
  const { t } = useLanguage();

  if (!initializing && !session) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <AppMenuProvider>
      <Tabs
        tabBar={() => null}
        screenOptions={{
          headerShown: false,
          tabBarStyle: { display: 'none' },
        }}
      >
        <Tabs.Screen name="dashboard" options={{ title: t('overview') }} />
        <Tabs.Screen name="tree" options={{ title: t('familyTrees') }} />
        <Tabs.Screen name="match-maker" options={{ title: t('matchMaker') }} />
        <Tabs.Screen name="milestones" options={{ title: t('milestones') }} />
        <Tabs.Screen name="profile" options={{ title: t('profile') }} />
      </Tabs>
    </AppMenuProvider>
  );
}
