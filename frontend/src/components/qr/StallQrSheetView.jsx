import { useCallback, useEffect, useRef, useState } from 'react'
import { jsPDF } from 'jspdf'
import { QRCodeCanvas } from 'qrcode.react'
import { Copy, Download, FileDown, Printer, QrCode, RefreshCw, Store } from 'lucide-react'
import toast from 'react-hot-toast'
import { foodCourtApi } from '../../api'
import { Badge, Button, EmptyState, ErrorState, Skeleton } from '../index'
import { parseApiError } from '../../utils/apiErrors'
import { downloadBlob } from '../../utils/fileDownload'

export function StallQrSheetView({ foodCourtId = null }) {
  const [data, setData] = useState({ food_court: null, stalls: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloadingId, setDownloadingId] = useState(null)
  const [pdfExporting, setPdfExporting] = useState(false)
  const containerRef = useRef(null)

  const queryParams = foodCourtId ? { food_court_id: foodCourtId } : {}

  const loadStallQrs = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await foodCourtApi.listStallQrs(foodCourtId ? { food_court_id: foodCourtId } : {})
      setData({ food_court: res.food_court, stalls: res.stalls || [] })
    } catch (err) {
      setError(parseApiError(err, 'Failed to load stall QR codes').message)
    } finally {
      setLoading(false)
    }
  }, [foodCourtId])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadStallQrs()
    })
    return () => {
      active = false
    }
  }, [loadStallQrs])

  const getQrCanvas = (cafeId) =>
    containerRef.current?.querySelector(`[data-stall-qr="${cafeId}"] canvas`) || null

  const handleDownloadPng = async (stall) => {
    setDownloadingId(stall.cafe_id)
    try {
      const blob = await foodCourtApi.downloadStallQrPngBlob(stall.cafe_id, queryParams)
      downloadBlob(blob, `stall-${stall.cafe_id}-${(stall.token_prefix || 'qr').toLowerCase()}.png`)
      toast.success(`Downloaded QR PNG for ${stall.name}`)
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to download QR PNG').message)
    } finally {
      setDownloadingId(null)
    }
  }

  const handleCopy = async (url, label) => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(`Copied ${label} link`)
    } catch {
      toast.error('Clipboard copy unavailable')
    }
  }

  const handleDownloadA4Sheet = async () => {
    const stalls = data.stalls || []
    if (stalls.length === 0) {
      toast.error('No stalls to export')
      return
    }
    setPdfExporting(true)
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const cols = 3
      const margin = 28
      const gap = 14
      const cardW = (pageW - margin * 2 - gap * (cols - 1)) / cols
      const cardH = 220
      const qrSize = 112
      const headerTitle = `${data.food_court?.name || 'Food Court'} — Stall QR Posters`

      pdf.setFontSize(14)
      pdf.setTextColor('#27160c')
      pdf.text(headerTitle, margin, 34)

      stalls.forEach((stall, index) => {
        const slot = index % 9
        if (index > 0 && slot === 0) {
          pdf.addPage()
          pdf.setFontSize(14)
          pdf.setTextColor('#27160c')
          pdf.text(headerTitle, margin, 34)
        }

        const col = slot % cols
        const row = Math.floor(slot / cols)
        const x = margin + col * (cardW + gap)
        const y = 52 + row * (cardH + gap)
        if (y + cardH > pageH - 16) return

        pdf.setDrawColor('#dbc2a3')
        pdf.setFillColor('#ffffff')
        pdf.roundedRect(x, y, cardW, cardH, 8, 8, 'FD')

        // Stall name + token badge
        pdf.setFontSize(11)
        pdf.setTextColor('#27160c')
        pdf.text(String(stall.name || `Stall #${stall.cafe_id}`).slice(0, 22), x + cardW / 2, y + 22, {
          align: 'center',
        })

        pdf.setFontSize(8.5)
        pdf.setTextColor('#9c4a11')
        pdf.text(
          `${stall.cuisine ? `${stall.cuisine.slice(0, 18)} • ` : ''}Token ${stall.token_prefix || 'A'}`,
          x + cardW / 2,
          y + 36,
          { align: 'center' },
        )

        const canvas = getQrCanvas(stall.cafe_id)
        if (canvas) {
          const imgData = canvas.toDataURL('image/png')
          pdf.addImage(imgData, 'PNG', x + (cardW - qrSize) / 2, y + 46, qrSize, qrSize)
        }

        pdf.setFontSize(9.5)
        pdf.setTextColor('#27160c')
        pdf.text('Scan to order & pay', x + cardW / 2, y + 176, { align: 'center' })

        pdf.setFontSize(7.5)
        pdf.setTextColor('#6d472c')
        const shortUrl = String(stall.qr_url || '').replace(/^https?:\/\//, '')
        pdf.text(shortUrl.slice(0, 32), x + cardW / 2, y + 194, { align: 'center' })
      })

      pdf.save(`foodcourt-${data.food_court?.food_court_id || 'all'}-stall-qrs-a4.pdf`)
      toast.success('A4 Stall QR sheet downloaded')
    } catch (err) {
      toast.error(err?.message || 'Failed to generate A4 PDF')
    } finally {
      setPdfExporting(false)
    }
  }

  return (
    <div className="space-y-5" ref={containerRef}>
      <div className="no-print flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[#9c4a11]" />
            Per-Stall QR Posters & Printable A4 Sheet
          </h2>
          <p className="text-xs text-[#6d472c] dark:text-[#d6c2b0]">
            Each stall QR opens <code>/s/:stallId</code> directly. Download individual PNGs or print
            all stalls on one A4 sheet.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadStallQrs}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={pdfExporting}
            onClick={handleDownloadA4Sheet}
            leftIcon={<FileDown className="h-4 w-4" />}
            disabled={!data.stalls?.length}
          >
            Download A4 Sheet (PDF)
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            leftIcon={<Printer className="h-4 w-4" />}
            disabled={!data.stalls?.length}
          >
            Print A4 Sheet
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Could not load stall QRs" message={error} onRetry={loadStallQrs} />
      ) : data.stalls.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No stalls assigned"
          description="Assign stalls to this food court to generate their QR codes and printable A4 poster sheet."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-3 print:gap-3">
          {data.stalls.map((stall) => (
            <article
              key={stall.cafe_id}
              className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 flex flex-col items-center text-center gap-3 shadow-xs break-inside-avoid print:border-[#cbd5e1] print:bg-white print:text-black print:p-3 print:shadow-none"
            >
              <div className="flex items-center gap-2.5">
                {stall.logo_url ? (
                  <img
                    src={stall.logo_url}
                    alt={stall.name}
                    className="h-9 w-9 rounded-xl object-cover border border-[#e5d5c1]"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f6efe4] text-[#9c4a11] shrink-0">
                    <Store className="h-4 w-4" />
                  </div>
                )}
                <div className="text-left min-w-0">
                  <p className="font-bold text-sm leading-tight truncate">{stall.name}</p>
                  <p className="text-[11px] text-[#845a3a] dark:text-[#bc9e82] print:text-[#475569]">
                    Token {stall.token_prefix || 'A'}
                    {stall.cuisine ? ` • ${stall.cuisine}` : ''}
                  </p>
                </div>
              </div>

              <div
                data-stall-qr={stall.cafe_id}
                className="rounded-xl bg-white p-3 border border-[#efe5d8]"
              >
                <QRCodeCanvas
                  value={stall.qr_url}
                  size={148}
                  level="M"
                  fgColor="#27160c"
                  bgColor="#ffffff"
                />
              </div>

              <p className="text-xs font-bold uppercase tracking-wide text-[#9c4a11] print:text-black">
                Scan to order &amp; pay
              </p>

              <p className="text-[11px] font-mono text-[#6d472c] dark:text-[#d6c2b0] break-all print:text-[#334155]">
                {stall.qr_url}
              </p>

              <div className="no-print flex flex-wrap justify-center gap-2 w-full pt-2 border-t border-[#efe5d8] dark:border-[#362820]">
                <Button
                  size="sm"
                  variant="outline"
                  loading={downloadingId === stall.cafe_id}
                  onClick={() => handleDownloadPng(stall)}
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                >
                  PNG
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleCopy(stall.qr_url, stall.name)}
                  leftIcon={<Copy className="h-3.5 w-3.5" />}
                >
                  Copy Link
                </Button>
                <Badge tone={stall.is_open ? 'success' : 'danger'}>
                  {stall.is_open ? 'Open' : 'Closed'}
                </Badge>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
