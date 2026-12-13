import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { ArrowLeft, Camera, CameraOff, QrCode, ShieldAlert } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { customerApi } from '../../api'
import { apiClient } from '../../api/client'
import { Badge, Button, Input, ThemeToggle } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'
import { parseAppQrUrl } from '../../utils/qrSession'

export function ScanQrPage() {
  useDocumentTitle('Scan Table QR')
  const navigate = useNavigate()
  const regionId = useId().replace(/:/g, '_')
  const scannerRef = useRef(null)

  const [scanning, setScanning] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manualInput, setManualInput] = useState('')
  const [validationError, setValidationError] = useState('')
  const [validating, setValidating] = useState(false)

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current
    if (!scanner) return
    scannerRef.current = null
    try {
      if (scanner.isScanning) {
        await scanner.stop()
      }
      await scanner.clear()
    } catch {
      // Ignore scanner teardown errors
    } finally {
      setScanning(false)
    }
  }, [])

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
        if (parsed.type === 'cafe') {
          const res = await customerApi.getCafe(parsed.id, parsed.table ? { table: parsed.table } : {})
          if (res?.cafe?.table_valid === false) {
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
          'This cafe or food court is currently inactive, suspended, or does not exist.',
        )
        setValidationError(apiErr.message)
      } finally {
        setValidating(false)
      }
    },
    [navigate, stopScanner],
  )

  const startScanner = useCallback(async () => {
    setCameraError('')
    setValidationError('')
    await stopScanner()

    try {
      const html5Qr = new Html5Qrcode(regionId)
      scannerRef.current = html5Qr
      setScanning(true)
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          validateAndRoute(decodedText)
        },
        () => {
          // Ignore per-frame decode misses
        },
      )
    } catch (err) {
      setScanning(false)
      scannerRef.current = null
      setCameraError(
        err?.message ||
          'Camera access is unavailable or was denied. You can paste a QR URL below instead.',
      )
    }
  }, [regionId, stopScanner, validateAndRoute])

  useEffect(() => {
    return () => {
      stopScanner()
    }
  }, [stopScanner])

  const handleManualSubmit = (e) => {
    e.preventDefault()
    validateAndRoute(manualInput)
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
            In-App Table QR Scanner
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight">Scan your table QR code</h1>
          <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
            Point your camera at a table QR code for any participating cafe or food court.
          </p>
        </div>

        <section className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 space-y-4 shadow-sm">
          <div
            id={regionId}
            className="w-full min-h-[260px] rounded-xl bg-[#f6efe4] dark:bg-[#1a130e] border border-dashed border-[#dbc2a3] dark:border-[#433227] flex items-center justify-center overflow-hidden"
          >
            {!scanning && (
              <div className="text-center p-6 space-y-3">
                <Camera className="h-10 w-10 mx-auto text-[#9c4a11]" />
                <p className="text-sm text-[#6d472c] dark:text-[#d6c2b0]">
                  Camera preview is off. Tap Start Camera to scan.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {!scanning ? (
              <Button onClick={startScanner} leftIcon={<Camera className="h-4 w-4" />}>
                Start Camera Scanner
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={stopScanner}
                leftIcon={<CameraOff className="h-4 w-4" />}
              >
                Stop Camera
              </Button>
            )}
          </div>

          {cameraError && (
            <div
              role="status"
              className="rounded-xl border border-[#fcd34d] bg-[#fefce8] dark:border-[#78350f] dark:bg-[#2d210b] px-4 py-3 text-xs text-[#92400e] dark:text-[#fcd34d]"
            >
              {cameraError}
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
              label="Or enter QR link manually"
              placeholder="e.g. http://localhost:5173/c/1/menu?table=3"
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

