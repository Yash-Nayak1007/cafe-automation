import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { PushNotifications } from '@capacitor/push-notifications'
import { customerApi } from '../api'

export function isIosBrowser() {
  if (typeof window === 'undefined') return false
  const ua = window.navigator?.userAgent || ''
  return /iPhone|iPad|iPod/i.test(ua)
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false
  return Boolean(
    window.navigator?.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)')?.matches,
  )
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function subscribeNativeCapacitor(orderIds) {
  try {
    const localPerm = await LocalNotifications.requestPermissions()
    if (Capacitor.getPlatform() === 'android') {
      await LocalNotifications.createChannel({
        id: 'order-ready',
        name: 'Order Ready Alerts',
        description: 'High priority buzzer notifications when your order is ready.',
        importance: 5,
        vibration: true,
      })
    }

    let pushToken = null
    try {
      const pushPerm = await PushNotifications.requestPermissions()
      if (pushPerm.receive === 'granted') {
        pushToken = await new Promise((resolve) => {
          let settled = false
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true
              resolve(null)
            }
          }, 2500)

          PushNotifications.addListener('registration', (token) => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve(token?.value || null)
            }
          }).catch(() => {})

          PushNotifications.addListener('registrationError', () => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve(null)
            }
          }).catch(() => {})

          PushNotifications.register().catch(() => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve(null)
            }
          })
        })
      }
    } catch {
      // FCM not configured; degrade gracefully to local notifications + polling
    }

    if (pushToken) {
      await Promise.all(
        orderIds.map((id) =>
          customerApi.subscribePush(id, {
            platform: Capacitor.getPlatform(),
            fcm_token: pushToken,
          }),
        ),
      )
      return {
        ok: true,
        mode: 'fcm',
        message: 'Native push alerts enabled for this order.',
      }
    }

    return {
      ok: localPerm.display === 'granted',
      mode: 'local',
      message:
        localPerm.display === 'granted'
          ? 'Local alert notifications & in-app buzzer enabled (FCM not configured).'
          : 'In-app buzzer enabled. Allow Android Notifications for background chime alerts.',
    }
  } catch {
    return {
      ok: true,
      mode: 'polling',
      message: 'In-app buzzer active (5s live updates).',
    }
  }
}

export async function triggerNativeReadyNotification({ title, body, orderId }) {
  if (!Capacitor.isNativePlatform()) return
  try {
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') return
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Number(orderId || Date.now()) % 2147483647,
          title,
          body,
          channelId: 'order-ready',
          schedule: { at: new Date(Date.now() + 150) },
        },
      ],
    })
  } catch {
    // Degrade silently to in-page buzzer
  }
}

export async function subscribeOrderReadyNotifications(orderIdsInput) {
  const orderIds = Array.isArray(orderIdsInput) ? orderIdsInput : [orderIdsInput]
  const cleanIds = orderIds.filter(Boolean)
  if (cleanIds.length === 0) {
    return { ok: false, mode: 'none', reason: 'Missing order ID' }
  }

  if (Capacitor.isNativePlatform()) {
    return subscribeNativeCapacitor(cleanIds)
  }

  if (isIosBrowser() && !isStandalonePwa()) {
    return {
      ok: false,
      mode: 'ios-web-limitation',
      reason:
        'On iOS, Web Push works only after adding this site to your Home Screen (Share → Add to Home Screen). Keep this page open for sound & screen alerts.',
    }
  }

  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return {
      ok: false,
      mode: 'in-page-only',
      reason: 'Browser Push is unavailable here — keep this page open for 5s live buzzer alerts.',
    }
  }

  const permission = await window.Notification.requestPermission()
  if (permission !== 'granted') {
    return {
      ok: false,
      mode: 'denied',
      reason:
        'Notification permission was blocked. Enable notifications in browser site settings or keep this screen open for the in-page buzzer.',
    }
  }

  const vapidRes = await customerApi.getVapidPublicKey()
  if (!vapidRes?.configured || !vapidRes?.public_key) {
    return {
      ok: false,
      mode: 'vapid-unconfigured',
      reason:
        'Push server keys are not configured yet. Keep this screen open with Sound Alert enabled for buzzer alerts.',
    }
  }

  const registration = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready

  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidRes.public_key),
    })
  }

  const subJson = subscription.toJSON()
  await Promise.all(
    cleanIds.map((id) =>
      customerApi.subscribePush(id, {
        endpoint: subJson.endpoint,
        keys: subJson.keys,
        platform: 'web',
      }),
    ),
  )

  return {
    ok: true,
    mode: 'web-push',
    message: 'Web Push enabled — we will notify you even if your screen turns off!',
  }
}
