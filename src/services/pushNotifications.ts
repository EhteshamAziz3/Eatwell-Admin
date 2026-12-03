import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import api from './api';

const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerAdminPushToken(authToken: string): Promise<void> {
  try {
    console.log('[PUSH STEP 1] Starting registerAdminPushToken', {
      hasAuthToken: Boolean(authToken),
      isDevice: Device.isDevice,
      platform: Platform.OS,
      executionEnvironment: Constants.executionEnvironment,
      isExpoGo,
    });

    if (!authToken) {
      console.log('[PUSH STOP] Missing authToken');
      return;
    }

    if (!Device.isDevice) {
      console.log('[PUSH STOP] Not running on a physical device');
      return;
    }

    if (isExpoGo) {
      console.log(
        '[PUSH STOP] Expo Go detected: remote push token requires a development/APK build.'
      );
      return;
    }

    if (Platform.OS === 'android') {
      try {
        console.log('[PUSH STEP 2] Setting up Android notification channel');
        await Notifications.setNotificationChannelAsync('new-orders', {
          name: 'New Online Orders',
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          vibrationPattern: [0, 250, 250, 250],
        });
        console.log('[PUSH STEP 2 OK] Android channel ready');
      } catch (channelErr) {
        console.log('[PUSH STEP 2 WARN] Notification channel setup skipped:', channelErr);
      }
    }

    console.log('[PUSH STEP 3] Checking notification permissions');
    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    console.log('[PUSH STEP 3A] Existing permission status:', existingStatus);

    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
      console.log('[PUSH STEP 3B] Requested permission status:', finalStatus);
    }

    if (finalStatus !== 'granted') {
      console.log('[PUSH STOP] Push notification permission not granted');
      return;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    console.log('[PUSH STEP 4] Fetching Expo push token', {
      projectId: projectId || 'NOT_FOUND',
    });

    const pushTokenResponse = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const pushToken = pushTokenResponse.data;
    console.log('[PUSH STEP 5] Expo push token received:', pushToken);

    if (!pushToken || !pushToken.startsWith('ExponentPushToken[')) {
      console.log('[PUSH STOP] Invalid Expo push token format:', pushToken);
      return;
    }

    console.log('[PUSH STEP 6] Sending push token to backend /auth/admin/push-token');
    const response = await api.post(
      '/auth/admin/push-token',
      { pushToken },
      {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      }
    );

    console.log(
      '[PUSH STEP 7] ✅ Admin push token registered:',
      response.status,
      response.data
    );
  } catch (err: any) {
    console.log(
      '[PUSH ERROR] Register admin push token failed:',
      err?.response?.status,
      err?.response?.data || err?.message || err
    );
  }
}