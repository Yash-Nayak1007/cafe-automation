import { useEffect, useState } from 'react'
import { Bell, BellRing, Info, Volume2, VolumeX } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Button } from '../index'
import { subscribeOrderReadyNotifications } from '../../utils/notifications'
import { isAlertAudioPrimed, primeAlertAudio, stopReadyBuzzer } from '../../utils/sound'

/**
 * Shared Ready-Alert controls ("Enable sound alert", "Notify me when ready", iOS hint)
 * plus the full-screen blocking ready overlay with "Stop alert" action.
 */
export function OrderReadyAlertControls({ orderIds, readyAlert, onDismissReadyAlert }) {
  const [soundArmed, setSoundArmed] = useState(() => isAlertAudioPrimed())
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [subscribing, setSubscribing] = useState(false)
  const [pushNote, setPushNote] = useState('')

  useEffect(() => {
    if (!readyAlert) return undefined
    const originalTitle = document.title
    const flashTitle = `READY: ${readyAlert.tokenLabel} @ ${readyAlert.stallName}`
    let toggle = false
    const intervalId = window.setInterval(() => {
      toggle = !toggle
      document.title = toggle ? flashTitle : originalTitle
    }, 800)

    return () => {
      window.clearInterval(intervalId)
      document.title = originalTitle
    }
  }, [readyAlert])

  useEffect(() => {
    return () => {
      stopReadyBuzzer()
    }
  }, [])

  const handleEnableSound = () => {
    const ok = primeAlertAudio()
    setSoundArmed(true)
    if (ok) {
      toast.success('Sound buzzer alert enabled for when your order is ready!')
    } else {
      toast('Keep this page open for on-screen ready alerts.')
    }
  }

  const handleSubscribePush = async () => {
    primeAlertAudio()
    setSoundArmed(true)
    setSubscribing(true)
    setPushNote('')
    try {
      const res = await subscribeOrderReadyNotifications(orderIds)
      if (res.ok) {
        setPushSubscribed(true)
        setPushNote(res.message || 'Ready notifications enabled.')
        toast.success(res.message || 'Notifications enabled!')
      } else {
        setPushNote(res.reason || 'Keep this screen open for in-page buzzer alerts.')
        toast(res.reason || 'Using live in-page sound alert.')
      }
    } catch (err) {
      const msg = err?.message || 'Could not enable push notifications; using in-page alert.'
      setPushNote(msg)
      toast.error(msg)
    } finally {
      setSubscribing(false)
    }
  }

  const handleStopAlert = () => {
    stopReadyBuzzer()
    onDismissReadyAlert?.()
  }

  return (
    <>
      <div className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-2.5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-[var(--bb-primary)]" aria-hidden="true" />
            <p className="text-sm font-bold">Pickup Ready Alerts</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={soundArmed ? 'secondary' : 'outline'}
              onClick={handleEnableSound}
              leftIcon={
                soundArmed ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />
              }
            >
              {soundArmed ? 'Sound Alert Armed' : 'Enable sound alert'}
            </Button>
            <Button
              type="button"
              size="sm"
              loading={subscribing}
              variant={pushSubscribed ? 'success' : 'primary'}
              onClick={handleSubscribePush}
              leftIcon={<Bell className="h-3.5 w-3.5" />}
            >
              {pushSubscribed ? 'Subscribed' : 'Notify me when ready'}
            </Button>
          </div>
        </div>

        {pushNote && (
          <p className="text-xs font-medium text-[#15803d] dark:text-[#86efac]">{pushNote}</p>
        )}

        <p className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--bb-primary)]" aria-hidden="true" />
          <span>
            Keep this page open to hear the pickup buzzer.{' '}
            <strong>iOS Safari note:</strong> Web Push notifications only work when you add this
            site to your Home Screen (Share → Add to Home Screen).
          </span>
        </p>
      </div>

      {readyAlert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Order Ready Alert"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-3xl border-4 border-[#16a34a] bg-[var(--surface-card)] p-6 sm:p-8 text-center space-y-5 shadow-2xl animate-pulse">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
              <BellRing className="h-9 w-9" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <Badge tone="success">Ready for Pickup</Badge>
              <h2 className="text-2xl sm:text-3xl font-black text-[var(--text-primary)]">
                Your order is ready: Token {readyAlert.tokenLabel}, collect from{' '}
                {readyAlert.stallName}
              </h2>
              {readyAlert.pickupCode && (
                <p className="text-sm text-[var(--text-secondary)]">
                  Show Pickup Code:{' '}
                  <strong className="text-lg font-black tracking-widest text-[var(--bb-primary)]">
                    {readyAlert.pickupCode}
                  </strong>
                </p>
              )}
            </div>

            <Button
              size="lg"
              variant="danger"
              className="w-full min-h-[52px] text-base font-black"
              onClick={handleStopAlert}
            >
              Stop alert
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
