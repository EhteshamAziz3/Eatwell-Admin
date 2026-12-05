import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Alert, Platform } from 'react-native';

import api from './api';

type NotificationsModule = typeof import('expo-notifications');

const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let handlerConfigured = false;

async function getNotificationsSafely(): Promise<NotificationsModule | null> {
  try {
    const Notifications = await import('expo-notifications');

    if (!handlerConfigured && typeof Notifications.setNotificationHandler === 'function') {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
      handlerConfigured = true;
    }

    return Notifications;
  } catch (err) {
    console.log('Notifications native module fallback skipped:', err);
    return null;
  }
}

export async function registerAdminPushToken(authToken: string): Promise<void> {
  try {
    if (!authToken || !Device.isDevice) return;

    if (isExpoGo) {
      Alert.alert(
        'Push Info',
        'Expo Go detected: remote push token ke liye APK / Dev build chahiye.'
      );
      return;
    }

    const Notifications = await getNotificationsSafely();
    if (!Notifications) {
      return;
    }

    if (Platform.OS === 'android') {
      try {
        await Notifications.setNotificationChannelAsync('new_orders_v3', {
          name: 'New Online Orders',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'new_order.wav',
          vibrationPattern: [0, 250, 250, 250],
        });
      } catch (channelErr: any) {
        console.log('Channel error:', channelErr);
      }
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      Alert.alert(
        'Permission Needed',
        'Notification permission allow karo taaki background order alert aaye.'
      );
      return;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const pushTokenResponse = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const pushToken = pushTokenResponse.data;

    if (!pushToken || !pushToken.startsWith('ExponentPushToken[')) {
      Alert.alert('Push Token Error', `Invalid token: ${String(pushToken)}`);
      return;
    }

    await api.post(
      '/auth/admin/push-token',
      { pushToken },
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      }
    );

    Alert.alert('Push Ready', 'Admin push token successfully registered!');
  } catch (err: any) {
    const msg =
      err?.response?.data?.message ||
      err?.message ||
      String(err);
    Alert.alert('Push Setup Failed', msg);
  }
}