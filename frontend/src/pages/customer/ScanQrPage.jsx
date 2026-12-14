import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning'
import { Html5Qrcode } from 'html5-qrcode'
import {
  ArrowLeft,
  Camera,
  CameraOff,
  HelpCircle,
  ImageUp,
  QrCode,
  Settings,
  ShieldAlert,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { customerApi } from '../../api'
import { apiClient } from '../../api/client'
import { Badge, Button, Input, ThemeToggle } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'
import { parseAppQrUrl } from '../../utils/qrSession'

function classifyCameraError(err) {
  const name = err?.name || ''
  const rawMessage = String(err?.message || err || '')
  const lower = rawMessage.toLowerCase()

  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      code: 'insecure_context',
      title: 'HTTPS required for camera',
      message:
        'Browser camera access requires HTTPS (or localhost). Open this app over HTTPS, or upload a QR photo / paste the link below.',
      showEnableHint: true,
    }
  }

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    lower.includes('permission') ||
    lower.includes('denied') ||
    lower.includes('not allowed')
  ) {
    return {
      code: 'permission_denied',
      title: 'Camera permission blocked',
      message:
        'Camera permission was denied or blocked. Allow camera access in your browser/app site settings and tap Start Camera again.',
      showEnableHint: true,
    }
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    lower.includes('no camera') ||
    lower.includes('requested device not found')
  ) {
    return {
      code: 'no_camera',
      title: 'No camera detected',
      message:
        'No usable camera device was found on this device. You can upload a QR image or enter the link manually below.',
      showEnableHint: false,
    }
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    lower.includes('in use') ||
    lower.includes('could not start video source')
  ) {
    return {
      code: 'camera_in_use',
      title: 'Camera already in use',
      message:
        'Your camera appears to be used by another application or browser tab. Close it and retry.',
      showEnableHint: false,
    }
  }

  if (name === 'SecurityError' || lower.includes('permissions policy')) {
    return {
      code: 'security_policy',
      title: 'Camera blocked by security policy',
      message:
        'Camera access is blocked by browser security or Permissions-Policy headers. Ensure the page runs over HTTPS with camera enabled.',
      showEnableHint: true,
    }
  }

  return {
    code: 'unknown',
    title: 'Unable to open camera',
    message:
      rawMessage ||
      'Camera preview could not start. Upload a QR photo or enter the QR link manually below.',
    showEnableHint: true,
  }
}

export function ScanQrPage() {
  useDocumentTitle('Scan Table or Stall QR')
  const navigate = useNavigate()
  const baseId = useId().replace(/:/g, '_')
  const regionId = `${baseId}_cam`
  const fileRegionId = `${baseId}_file`

  const scannerRef = useRef(null)
  const regionElRef = useRef(null)
  const fileInputRef = useRef(null)
  const startingRef = useRef(false)
  const mountedRef = useRef(true)

  const isNative = Capacitor.isNativePlatform()

  const [scanning, setScanning] = useState(false)
  const [cameraError, setCameraError] = useState(null)
  const [manualInput, setManualInput] = useState('')
  const [validationError, setValidationError] = useState('')
  const [validating, setValidating] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)

  const stopAllVideoTracks = useCallback(() => {
    const container = regionElRef.current
    if (!container) return
    const videos = container.querySelectorAll('video')
    videos.forEach((video) => {
      const stream = video.srcObject
      if (stream && typeof stream.getTracks === 'function') {
        stream.getTracks().forEach((track) => {
          try {
            track.stop()
          } catch {
            // Ignore track stop failure
          }
        })
      }
      video.srcObject = null
    })
  }, [])

  const applyVideoAttributes = useCallback(() => {
    const container = regionElRef.current
    if (!container) return
    const videos = container.querySelectorAll('video')
    videos.forEach((video) => {
      video.setAttribute('playsinline', 'true')
      video.setAttribute('webkit-playsinline', 'true')
      video.setAttribute('muted', 'true')
      video.playsInline = true
      video.muted = true
    })
  }, [])

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current
    scannerRef.current = null
    try {
      if (scanner) {
        if (scanner.isScanning) {
          await scanner.stop()
        }
        await scanner.clear()
      }
    } catch {
      // Ignore scanner teardown errors
    } finally {
      stopAllVideoTracks()
      if (mountedRef.current) {
        setScanning(false)
      }
    }
  }, [stopAllVideoTracks])

  const validateAndRoute = useCallback(
    async (rawText) => {
      setValidationError('')
      const parsed = parseAppQrUrl(rawText)
      if (!parsed.valid) {
        setValidationError(parsed.error)
        return
      }

      setValidating(true)
      try {
        if (parsed.type === 'cafe' || parsed.type === 'stall') {
          const res = await customerApi.getCafe(
            parsed.id,
            parsed.table ? { table: parsed.table } : {},
          )
          if (parsed.type === 'cafe' && res?.cafe?.table_valid === false) {
            setValidationError(res.cafe.table_message || 'This table QR is currently disabled.')
            setValidating(false)
            return
          }
        } else if (parsed.type === 'foodcourt') {
          await apiClient.get(`/foodcourt/${parsed.id}`)
        }
        await stopScanner()
        navigate(parsed.route)
      } catch (err) {
        const apiErr = parseApiError(
          err,
          'This cafe, stall, or food court is currently inactive, suspended, or does not exist.',
        )
        setValidationError(apiErr.message)
      } finally {
        if (mountedRef.current) {
          setValidating(false)
        }
      }
    },
    [navigate, stopScanner],
  )

  const startNativeScanner = useCallback(async () => {
    setCameraError(null)
    setValidationError('')

    try {
      const { supported } = await BarcodeScanner.isSupported()
      if (!supported) {
        setCameraError({
          code: 'no_camera',
          title: 'Native scanner unsupported',
          message:
            'Barcode scanning is not supported on this device. Upload a QR image or enter the link below.',
          showEnableHint: false,
        })
        return
      }

      let perm = await BarcodeScanner.checkPermissions()
      if (perm.camera !== 'granted') {
        perm = await BarcodeScanner.requestPermissions()
      }

      if (perm.camera !== 'granted') {
        setCameraError({
          code: 'permission_denied',
          title: 'Camera permission needed',
          message:
            'Please allow Camera access in Android App Settings so we can scan QR codes.',
          showEnableHint: true,
          canOpenSettings: true,
        })
        return
      }

      if (Capacitor.getPlatform() === 'android') {
        try {
          const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()
          if (!available) {
            await BarcodeScanner.installGoogleBarcodeScannerModule()
          }
        } catch {
          // Proceed and let scan() report if module install failed
        }
      }

      setScanning(true)
      const { barcodes } = await BarcodeScanner.scan({
        formats: [BarcodeFormat.QrCode],
      })
      setScanning(false)

      const decoded = barcodes?.[0]?.rawValue || barcodes?.[0]?.displayValue
      if (decoded) {
        await validateAndRoute(decoded)
      }
    } catch (err) {
      setScanning(false)
      const msg = String(err?.message || '')
      if (msg.toLowerCase().includes('cancel')) return
      setCameraError(classifyCameraError(err))
    }
  }, [validateAndRoute])

  const startWebScanner = useCallback(async () => {
    if (startingRef.current) return
    startingRef.current = true
    setCameraError(null)
    setValidationError('')

    try {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setCameraError(classifyCameraError(new Error('Insecure context')))
        return
      }

      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraError({
          code: 'no_camera',
          title: 'Camera API unavailable',
          message:
            'This browser environment does not expose getUserMedia. Upload a QR image or enter the link manually below.',
          showEnableHint: true,
        })
        return
      }

      await stopScanner()

      // Explicitly request permission first with rear-camera preference, then immediately release
      // the probe stream before handing off to html5-qrcode.
      let probeStream = null
      try {
        probeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
      } finally {
        if (probeStream) {
          probeStream.getTracks().forEach((track) => track.stop())
        }
      }

      if (!mountedRef.current) return

      const html5Qr = new Html5Qrcode(regionId, { verbose: false })
      scannerRef.current = html5Qr
      setScanning(true)

      await html5Qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
          videoConstraints: {
            facingMode: { ideal: 'environment' },
          },
        },
        (decodedText) => {
          validateAndRoute(decodedText)
        },
        () => {
          // Ignore per-frame decode misses
        },
      )

      if (!mountedRef.current) {
        await stopScanner()
        return
      }

      applyVideoAttributes()
    } catch (err) {
      await stopScanner()
      if (mountedRef.current) {
        setCameraError(classifyCameraError(err))
      }
    } finally {
      startingRef.current = false
    }
  }, [applyVideoAttributes, regionId, stopScanner, validateAndRoute])

  const startScanner = isNative ? startNativeScanner : startWebScanner

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopScanner()
    }
  }, [stopScanner])

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setCameraError(null)
    setValidationError('')
    setUploadingImage(true)
    const fileScanner = new Html5Qrcode(fileRegionId, { verbose: false })
    try {
      const decodedText = await fileScanner.scanFile(file, false)
      await validateAndRoute(decodedText)
    } catch {
      setValidationError(
        'Could not detect a valid QR code in that image. Try a clearer crop or enter the URL manually.',
      )
    } finally {
      try {
        await fileScanner.clear()
      } catch {
        // Ignore cleanup failure
      }
      if (mountedRef.current) {
        setUploadingImage(false)
      }
    }
  }

  const handleManualSubmit = (e) => {
    e.preventDefault()
    validateAndRoute(manualInput)
  }

  const handleOpenNativeSettings = async () => {
    try {
      await BarcodeScanner.openSettings()
    } catch {
      // Ignore if unsupported
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4]">
      <header className="border-b border-[#e5d5c1] dark:border-[#433227] bg-white/90 dark:bg-[#221913]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6d472c] hover:text-[#9c4a11] dark:text-[#d6c2b0]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Cafes
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-xl px-4 py-6 space-y-6">
        <div className="text-center space-y-2">
          <Badge tone="accent">
            <QrCode className="h-3.5 w-3.5" />
            In-App QR Scanner
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight">Scan your cafe or stall QR</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Point your camera at a table QR, food court QR, or individual stall QR code.
          </p>
        </div>

        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-sm">
          {/* Keep html5-qrcode container separate from React conditional overlay children */}
          <div className="relative w-full min-h-[260px] rounded-xl bg-[#f6efe4] dark:bg-[#1a130e] border border-dashed border-[#dbc2a3] dark:border-[#433227] overflow-hidden">
            <div id={regionId} ref={regionElRef} className="w-full min-h-[260px]" />
            {!scanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 space-y-3 bg-[#f6efe4]/95 dark:bg-[#1a130e]/95">
                <Camera className="h-10 w-10 text-[#9c4a11]" />
                <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
                  {isNative
                    ? 'Tap Start Camera Scanner to launch the native Android QR scanner.'
                    : 'Camera preview is off. Tap Start Camera Scanner to allow camera access.'}
                </p>
              </div>
            )}
          </div>

          <div id={fileRegionId} className="hidden" aria-hidden="true" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />

          <div className="flex flex-wrap justify-center gap-2">
            {!scanning ? (
              <Button onClick={startScanner} leftIcon={<Camera className="h-4 w-4" />}>
                Start Camera Scanner
              </Button>
            ) : (
              !isNative && (
                <Button
                  variant="outline"
                  onClick={stopScanner}
                  leftIcon={<CameraOff className="h-4 w-4" />}
                >
                  Stop Camera
                </Button>
              )
            )}
            <Button
              type="button"
              variant="secondary"
              loading={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<ImageUp className="h-4 w-4" />}
            >
              Upload QR Image
            </Button>
          </div>

          {cameraError && (
            <div
              role="status"
              className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-3 text-xs text-[#92400e] dark:text-[#fcd34d] space-y-2"
            >
              <p className="font-bold text-sm">{cameraError.title}</p>
              <p>{cameraError.message}</p>
              {cameraError.showEnableHint && (
                <div className="rounded-lg bg-white/70 dark:bg-black/20 p-2.5 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                    How to enable camera
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>Tap the lock/tune icon next to the address bar and allow Camera.</li>
                    <li>Make sure the site opens over HTTPS (or localhost).</li>
                    <li>On Android, check Settings → Apps → Permissions → Camera.</li>
                  </ul>
                </div>
              )}
              {cameraError.canOpenSettings && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<Settings className="h-3.5 w-3.5" />}
                  onClick={handleOpenNativeSettings}
                >
                  Open App Camera Settings
                </Button>
              )}
            </div>
          )}

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:border-[#7f1d1d] dark:bg-[#3c1518] px-4 py-3 text-sm text-[#991b1b] dark:text-[#fca5a5] flex items-start gap-2.5"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Cannot open QR destination</p>
                <p className="text-xs mt-0.5">{validationError}</p>
              </div>
            </div>
          )}

          <form
            onSubmit={handleManualSubmit}
            className="pt-4 border-t border-[#efe5d8] dark:border-[#362820] space-y-3"
          >
            <Input
              label="Or enter QR link / code manually"
              placeholder="e.g. /s/2 or https://yourapp.netlify.app/c/1/menu?table=3"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
            />
            <Button type="submit" variant="secondary" loading={validating} className="w-full">
              Validate & Open Menu
            </Button>
          </form>
        </section>
      </main>
    </div>
  )
}
