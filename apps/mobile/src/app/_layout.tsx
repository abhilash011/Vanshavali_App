import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UpdateBanner } from '../components/UpdateBanner';
import { AuthProvider } from '../context/AuthContext';
import { UpdateProvider } from '../context/UpdateContext';
import { LanguageProvider } from '../i18n/translations';
import { COLORS } from '../theme/tokens';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AuthProvider>
          <UpdateProvider>
            <StatusBar style="dark" />
            <View style={{ flex: 1, backgroundColor: COLORS.bgCream }}>
              <UpdateBanner />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bgCream } }} />
            </View>
          </UpdateProvider>
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
