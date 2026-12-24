import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, RefreshControl, Platform, Vibration } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Screen, colors } from '../../src/components/ui';
import { t } from '../../src/i18n/en';
import { useAuth } from '../../src/auth';
import {
  normalizeLocationKey,
  prefetchCategories,
  prefetchFindWork,
  prefetchProviderHome,
  prefetchServiceSearch,
} from '../../src/api/queryConfig';
import { shouldPrewarmHome } from '../../src/auth/startupController';
import { useLocation } from '../../src/store/location';
import { BulaoWordmark } from '../../src/components/BulaoWordmark';
import { AppPressable } from '../../src/components/AppPressable';
import { AppText as Text } from '../../src/components/AppText';
import { warmStoryManifests } from '../../src/utils/storyImageLoading';

const actions = [
  {
    title: 'findWork',
    hint: 'Look for a job near you',
    icon: 'briefcase-outline',
    tint: '#EEF7EF',
    iconColor: '#176342',
    path: '/find-work',
  },
  {
    title: 'hire',
    hint: 'Find a person to do your work',
    icon: 'people-outline',
    tint: '#EEF7EF',
    iconColor: '#90632D',
    path: '/provider-home',
  },
  {
    title: 'findService',
    hint: 'Find help for a task',
    icon: 'construct-outline',
    tint: '#EEF7EF',
    iconColor: '#397277',
    path: '/find-service',
  },
] as const;

export default function Home() {
  const { session, user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id || session?.userId || null;
  const token = session?.token || null;
  const location = useLocation((state) => state.location);
  const confirmedUserId = useLocation((state) => state.confirmedUserId);
  const areaName = location?.area?.split(',').map((part) => part.trim()).find(Boolean) || '';
  const [refreshing, setRefreshing] = useState(false);
  const lastPrewarmKeyRef = useRef<string | null>(null);

  const warmDestination = useCallback(
    (title: (typeof actions)[number]['title']) => {
      if (title === 'findWork') {
        prefetchFindWork(queryClient, { userId, token, location });
      } else if (title === 'hire') {
        prefetchProviderHome(queryClient, { userId, token });
      } else if (title === 'findService') {
        prefetchServiceSearch(queryClient, location, { userId, token });
      }
    },
    [location, queryClient, token, userId],
  );

  useEffect(() => {
    if (!shouldPrewarmHome({ userId, confirmedUserId, location })) {
      return;
    }
    const prewarmKey = `${userId}:${normalizeLocationKey(location)}`;
    if (lastPrewarmKeyRef.current === prewarmKey) {
      return;
    }
    // Non-blocking background pre-warming after launch location onboarding completes
    const timer = setTimeout(() => {
      lastPrewarmKeyRef.current = prewarmKey;
      void warmStoryManifests();
      prefetchCategories(queryClient);
      prefetchFindWork(queryClient, { userId, token, location });
    }, 350);
    return () => clearTimeout(timer);
  }, [confirmedUserId, location, queryClient, token, userId]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (Platform.OS === 'android') {
      Vibration.vibrate(15);
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
    setRefreshing(false);
  }, []);

  return (
    <Screen
      backgroundColor={colors.oatMilk}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#176342"
          colors={['#176342']}
        />
      }
    >
      <View style={styles.content}>
        <View style={styles.header}>
          <BulaoWordmark size={26} color="#0D3B27" />
          <AppPressable
            accessibilityRole="button"
            accessibilityLabel={areaName || 'Choose area'}
            accessibilityHint="Change your area"
            onPress={() => useLocation.getState().setLocationSheetVisible(true)}
            style={styles.locationButton}
          >
            <View style={styles.locationIcon}>
              <Ionicons name="location-outline" size={15} color="#176342" />
            </View>
            <Text style={styles.locationText} numberOfLines={1}>
              {areaName || 'Choose area'}
            </Text>
            <Ionicons name="chevron-down" size={14} color="#52705E" />
          </AppPressable>

        </View>

        <View style={styles.hero}>
          <LinearGradient
            pointerEvents="none"
            colors={['#0D382F', '#155542']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroGradient}
          />
          <View pointerEvents="none" style={styles.heroGlow} />
          <View style={styles.heroCopy}>
            <View style={styles.heroTag}>
              <Text style={styles.heroTagText}>NEAR YOU</Text>
            </View>
            <Text style={styles.heroTitle}>Find what you need.</Text>
            <Text style={styles.heroSubtitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              Work, people and services nearby.
            </Text>
          </View>
          <View style={styles.heroMark}>
            <Ionicons name="briefcase" size={23} color="#103F34" />
            <View style={styles.heroPin}>
              <Ionicons name="location-sharp" size={10} color="#FFFFFF" />
            </View>
          </View>
        </View>

        <View style={styles.actionsList}>
          {actions.map((action) => (
            <AppPressable
              key={action.title}
              accessibilityRole="button"
              accessibilityLabel={t(action.title)}
              accessibilityHint={action.hint}
              onPressIn={() => warmDestination(action.title)}
              onPress={() => {
                warmDestination(action.title);
                router.push(action.path as any);
              }}
              style={({ pressed }) => [
                styles.actionCard,
                pressed && styles.actionCardPressed,
              ]}
            >
              <View style={[styles.actionIcon, { backgroundColor: action.tint }]}>
                <Ionicons name={action.icon} size={23} color={action.iconColor} />
              </View>
              <View style={styles.actionCopy}>
                <Text style={styles.actionTitle}>{t(action.title)}</Text>
                <Text style={styles.actionHint}>{action.hint}</Text>
              </View>
              <View style={styles.arrowCircle}>
                <Ionicons name="arrow-forward" size={16} color="#176342" />
              </View>
            </AppPressable>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, marginTop: -4, paddingBottom: 8 },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  locationButton: {
    maxWidth: '68%',
    flexShrink: 1,
    marginLeft: 'auto',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 7,
    paddingRight: 12,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8DF',
  },
  locationIcon: {
    width: 29,
    height: 29,
    borderRadius: 15,
    backgroundColor: '#EEF7EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
  },
  hero: {
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: '#103F34',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1C5949',
  },
  heroGradient: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 24,
  },
  heroGlow: {
    position: 'absolute',
    width: 108,
    height: 108,
    borderRadius: 54,
    right: -34,
    top: -46,
    backgroundColor: 'rgba(216,233,162,0.08)',
  },
  heroCopy: { flex: 1, minWidth: 0, gap: 3 },
  heroTag: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
    transform: [{ translateY: -6 }],
  },
  heroTagText: {
    color: '#D8E9A2',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 22,
    letterSpacing: -0.35,
    transform: [{ translateY: -4 }],
  },
  heroSubtitle: {
    fontSize: 11.5,
    color: '#D1E2D9',
    lineHeight: 15,
    maxWidth: 250,
  },
  heroMark: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D8E9A2',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.72)',
    zIndex: 1,
    shadowColor: '#D8E9A2',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  heroPin: {
    position: 'absolute',
    right: -3,
    bottom: -2,
    width: 19,
    height: 19,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#176342',
    borderWidth: 2,
    borderColor: '#D8E9A2',
  },
  actionsList: {
    gap: 10,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E4ECE5',
  },
  actionCardPressed: {
    backgroundColor: '#EEF7EF',
  },
  actionIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCopy: {
    flex: 1,
    gap: 3,
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  actionHint: {
    fontSize: 12,
    color: '#475569',
  },
  arrowCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EEF7EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
