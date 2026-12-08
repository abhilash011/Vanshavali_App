import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppUpdates } from '../context/UpdateContext';
import { COLORS } from '../theme/tokens';

export function UpdateBanner() {
  const { outcome, applying, bannerDismissed, dismissBanner, installNow } = useAppUpdates();

  const hasOtaReady = Boolean(outcome?.otaReadyToReload || outcome?.otaIsAvailable);
  const hasNativeUpdate = Boolean(outcome?.nativeUpdateUrl);
  const isForced = Boolean((hasOtaReady || hasNativeUpdate) && outcome?.serverStatus?.forceUpdate);

  if (!outcome || (!hasOtaReady && !hasNativeUpdate) || (bannerDismissed && !isForced)) {
    return null;
  }

  return (
    <View style={styles.banner}>
      <View style={styles.textWrap}>
        <Text style={styles.title}>
          {outcome.otaReadyToReload
            ? `Update Ready · v${outcome.serverStatus?.latestVersion ?? ''}`
            : `New Version Available · v${outcome.serverStatus?.latestVersion ?? ''}`}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
          {outcome.serverStatus?.releaseNotes || outcome.statusMessage}
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable
          style={styles.installBtn}
          onPress={() => void installNow()}
          disabled={applying}
        >
          {applying ? (
            <ActivityIndicator size="small" color={COLORS.navy} />
          ) : (
            <Text style={styles.installBtnText}>
              {outcome.otaReadyToReload ? 'Restart App' : 'Update'}
            </Text>
          )}
        </Pressable>
        {!isForced && (
          <Pressable style={styles.closeBtn} onPress={dismissBanner} accessibilityLabel="Dismiss update notice">
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: COLORS.navy,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderBottomWidth: 2,
    borderBottomColor: COLORS.gold,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    color: COLORS.gold,
    fontSize: 13,
    fontWeight: '800',
  },
  subtitle: {
    color: '#E2E8F0',
    fontSize: 12,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  installBtn: {
    backgroundColor: COLORS.gold,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  installBtnText: {
    color: COLORS.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 6,
  },
  closeText: {
    color: '#CBD5E1',
    fontSize: 15,
    fontWeight: '700',
  },
});
