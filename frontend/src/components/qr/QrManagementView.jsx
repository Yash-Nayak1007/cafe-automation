import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { jsPDF } from 'jspdf'
import { QRCodeCanvas } from 'qrcode.react'
import {
  Copy,
  Download,
  FileDown,
  Layers,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { qrApi } from '../../api'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Skeleton,
} from '../index'
import { parseApiError } from '../../utils/apiErrors'

export function QrManagementView({
  apiPrefix,
  entityName = 'Cafe',
  entityType = 'cafe', // 'cafe' | 'food_court'
  entityId,
  readOnly = false,
}) {
  const [tables, setTables] = useState([])
  const [frontendUrl, setFrontendUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [bulkStart, setBulkStart] = useState('1')
  const [bulkEnd, setBulkEnd] = useState('10')
  const [bulkPrefix, setBulkPrefix] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)

  const [addOpen, setAddOpen] = useState(false)
  const [singleForm, setSingleForm] = useState({
    table_no: '',
    label: '',
    capacity: '',
  })
  const [singleSaving, setSingleSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [pdfExporting, setPdfExporting] = useState(false)

  const qrContainerRef = useRef(null)

  const baseOrigin = useMemo(() => {
    if (frontendUrl) return frontendUrl.replace(/\/$/, '')
    if (typeof window !== 'undefined') return window.location.origin
    return 'http://localhost:5173'
  }, [frontendUrl])

  const buildTableUrl = useCallback(
    (table) => {
      if (table.qr_url) return table.qr_url
      if (entityType === 'food_court') {
        return `${baseOrigin}/fc/${entityId}?table=${encodeURIComponent(table.table_no)}`
      }
      return `${baseOrigin}/c/${entityId}/menu?table=${encodeURIComponent(table.table_no)}`
    },
    [baseOrigin, entityId, entityType],
  )

  const loadTables = useCallback(async () => {
    if (!apiPrefix) return
    setLoading(true)
    setError('')
    try {
      const data = await qrApi.listTables(apiPrefix)
      setTables(data.tables || [])
      if (data.frontend_url) setFrontendUrl(data.frontend_url)
    } catch (err) {
      setError(parseApiError(err, 'Failed to load tables').message)
    } finally {
      setLoading(false)
    }
  }, [apiPrefix])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadTables()
    })
    return () => {
      active = false
    }
  }, [loadTables])

  const handleBulkGenerate = async (e) => {
    e.preventDefault()
    const startNo = Number(bulkStart)
    const endNo = Number(bulkEnd)
    if (!Number.isInteger(startNo) || !Number.isInteger(endNo) || startNo < 1 || endNo < startNo) {
      toast.error('Enter a valid table number range (start >= 1 and end >= start)')
      return
    }
    setBulkBusy(true)
    try {
      const res = await qrApi.bulkCreateTables(apiPrefix, {
        start_no: startNo,
        end_no: endNo,
        prefix: bulkPrefix.trim(),
      })
      toast.success(
        `Generated ${res.created_count} table(s)${
          res.skipped?.length ? ` (${res.skipped.length} already existed)` : ''
        }`,
      )
      await loadTables()
    } catch (err) {
      toast.error(parseApiError(err, 'Bulk table generation failed').message)
    } finally {
      setBulkBusy(false)
    }
  }

  const handleCreateSingle = async (e) => {
    e.preventDefault()
    if (!singleForm.table_no.trim()) {
      toast.error('Table number is required')
      return
    }
    setSingleSaving(true)
    try {
      const payload = {
        table_no: singleForm.table_no.trim(),
        label: singleForm.label.trim() || null,
      }
      if (singleForm.capacity && entityType === 'cafe') {
        payload.capacity = Number(singleForm.capacity)
      }
      await qrApi.createTable(apiPrefix, payload)
      toast.success(`Table ${singleForm.table_no.trim()} created`)
      setSingleForm({ table_no: '', label: '', capacity: '' })
      setAddOpen(false)
      await loadTables()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to create table').message)
    } finally {
      setSingleSaving(false)
    }
  }

  const handleToggleActive = async (table) => {
    try {
      await qrApi.updateTable(apiPrefix, table.table_id, { is_active: !table.is_active })
      toast.success(`Table ${table.table_no} ${table.is_active ? 'disabled' : 'enabled'}`)
      await loadTables()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update table').message)
    }
  }

  const handleDeleteTable = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await qrApi.deleteTable(apiPrefix, deleteTarget.table_id)
      toast.success(`Table ${deleteTarget.table_no} deleted`)
      setDeleteTarget(null)
      await loadTables()
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to delete table').message)
    } finally {
      setDeleting(false)
    }
  }

  const handleCopyUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('QR URL copied')
    } catch {
      toast.error('Unable to copy link')
    }
  }

  const getQrCanvas = (tableId) => {
    return qrContainerRef.current?.querySelector(`canvas[data-table-id="${tableId}"]`) || null
  }

  const handleDownloadPng = (table) => {
    const srcCanvas = getQrCanvas(table.table_id)
    if (!srcCanvas) {
      toast.error('QR canvas not ready')
      return
    }
    const pad = 28
    const headerHeight = 64
    const footerHeight = 42
    const exportCanvas = document.createElement('canvas')
    exportCanvas.width = srcCanvas.width + pad * 2
    exportCanvas.height = srcCanvas.height + headerHeight + footerHeight + pad

    const ctx = exportCanvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height)

    ctx.fillStyle = '#2a9d9f'
    ctx.font = 'bold 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(entityName.toUpperCase(), exportCanvas.width / 2, 30)

    ctx.fillStyle = '#18222f'
    ctx.font = 'bold 20px sans-serif'
    ctx.fillText(`Table ${table.table_no}`, exportCanvas.width / 2, 56)

    ctx.drawImage(srcCanvas, pad, headerHeight)

    ctx.fillStyle = '#526273'
    ctx.font = '12px sans-serif'
    ctx.fillText('Scan to view menu & order', exportCanvas.width / 2, headerHeight + srcCanvas.height + 24)

    const link = document.createElement('a')
    link.download = `${entityType}-table-${table.table_no}-qr.png`
    link.href = exportCanvas.toDataURL('image/png')
    link.click()
    toast.success(`Downloaded Table ${table.table_no} PNG`)
  }

  const handleDownloadPdfSheet = async () => {
    const activeTables = tables.filter((t) => t.is_active)
    if (activeTables.length === 0) {
      toast.error('No active tables to export')
      return
    }
    setPdfExporting(true)
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const cols = 3
      const margin = 30
      const gap = 14
      const cardW = (pageW - margin * 2 - gap * (cols - 1)) / cols
      const cardH = 205
      const qrSize = 118

      let yOffset = 58
      pdf.setFontSize(14)
      pdf.setTextColor('#18222f')
      pdf.text(`${entityName} — Table QR Codes`, margin, 36)

      activeTables.forEach((table, index) => {
        const slotOnPage = index % 9
        if (index > 0 && slotOnPage === 0) {
          pdf.addPage()
          pdf.setFontSize(14)
          pdf.setTextColor('#18222f')
          pdf.text(`${entityName} — Table QR Codes`, margin, 36)
        }

        const col = slotOnPage % cols
        const row = Math.floor(slotOnPage / cols)
        const x = margin + col * (cardW + gap)
        const y = yOffset + row * (cardH + gap)

        if (y + cardH > pageH - 20) return

        pdf.setDrawColor('#e4e9ec')
        pdf.setFillColor('#ffffff')
        pdf.roundedRect(x, y, cardW, cardH, 8, 8, 'FD')

        pdf.setFontSize(9)
        pdf.setTextColor('#2a9d9f')
        pdf.text(entityName.slice(0, 26), x + cardW / 2, y + 18, { align: 'center' })

        pdf.setFontSize(13)
        pdf.setTextColor('#18222f')
        pdf.text(`Table ${table.table_no}`, x + cardW / 2, y + 36, { align: 'center' })

        const canvas = getQrCanvas(table.table_id)
        if (canvas) {
          const imgData = canvas.toDataURL('image/png')
          pdf.addImage(imgData, 'PNG', x + (cardW - qrSize) / 2, y + 46, qrSize, qrSize)
        }

        pdf.setFontSize(8)
        pdf.setTextColor('#526273')
        pdf.text('Scan to order', x + cardW / 2, y + 180, { align: 'center' })
        const shortUrl = buildTableUrl(table).replace(/^https?:\/\//, '')
        pdf.text(shortUrl.slice(0, 34), x + cardW / 2, y + 194, { align: 'center' })
      })

      pdf.save(`${entityType}-tables-qr-sheet.pdf`)
      toast.success('QR PDF sheet downloaded')
    } catch (err) {
      toast.error(err?.message || 'Failed to generate PDF sheet')
    } finally {
      setPdfExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Table QR Codes</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage tables, preview QR codes for {entityName}, and download or print QR sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadTables}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
          {tables.length > 0 && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                leftIcon={<Printer className="h-4 w-4" />}
              >
                Print Sheet
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={pdfExporting}
                onClick={handleDownloadPdfSheet}
                leftIcon={<FileDown className="h-4 w-4" />}
              >
                Download PDF Sheet
              </Button>
            </>
          )}
          {!readOnly && (
            <Button
              size="sm"
              onClick={() => setAddOpen(true)}
              leftIcon={<Plus className="h-4 w-4" />}
            >
              Add Table
            </Button>
          )}
        </div>
      </div>

      {!readOnly && (
        <form
          onSubmit={handleBulkGenerate}
          className="no-print rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-[var(--shadow-card)] space-y-3"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--bb-primary)]" />
            <h2 className="text-base font-bold">Bulk Generate Tables (1..N)</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <Input
              label="Prefix (optional)"
              placeholder="e.g. T or leave blank"
              value={bulkPrefix}
              onChange={(e) => setBulkPrefix(e.target.value)}
            />
            <Input
              label="Start #"
              type="number"
              min="1"
              value={bulkStart}
              onChange={(e) => setBulkStart(e.target.value)}
              required
            />
            <Input
              label="End #"
              type="number"
              min="1"
              value={bulkEnd}
              onChange={(e) => setBulkEnd(e.target.value)}
              required
            />
            <Button
              type="submit"
              loading={bulkBusy}
              leftIcon={<QrCode className="h-4 w-4" />}
            >
              Generate QRs
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-72 w-full rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Could not load tables" message={error} onRetry={loadTables} />
      ) : tables.length === 0 ? (
        <EmptyState
          icon={QrCode}
          title="No tables created yet"
          description="Use Bulk Generate above to create QR codes for tables 1..10 in one click."
          action={
            !readOnly ? (
              <Button onClick={() => setAddOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
                Add First Table
              </Button>
            ) : null
          }
        />
      ) : (
        <div
          ref={qrContainerRef}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-3"
        >
          {tables.map((table) => {
            const url = buildTableUrl(table)
            return (
              <article
                key={table.table_id}
                className={`rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex flex-col items-center text-center gap-3 shadow-[var(--shadow-card)] print:shadow-none print:break-inside-avoid ${
                  !table.is_active ? 'opacity-65' : ''
                }`}
              >
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="text-left min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--bb-primary)] truncate">
                      {entityName}
                    </p>
                    <h3 className="text-lg font-extrabold">Table {table.table_no}</h3>
                    {table.label && table.label !== `Table ${table.table_no}` && (
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {table.label}
                      </p>
                    )}
                  </div>
                  <Badge tone={table.is_active ? 'success' : 'danger'} className="no-print">
                    {table.is_active ? 'Active' : 'Disabled'}
                  </Badge>
                </div>

                <div className="rounded-[12px] bg-white p-3 border border-[var(--surface-border)]">
                  <QRCodeCanvas
                    value={url}
                    size={168}
                    level="M"
                    includeMargin
                    data-table-id={table.table_id}
                  />
                </div>

                <p className="text-[11px] font-mono text-[var(--text-muted)] break-all">
                  {url}
                </p>

                <div className="no-print w-full flex flex-wrap items-center justify-center gap-1.5 pt-2 border-t border-[var(--surface-border)]">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyUrl(url)}
                    leftIcon={<Copy className="h-3.5 w-3.5" />}
                  >
                    Copy
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleDownloadPng(table)}
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                  >
                    PNG
                  </Button>
                  {!readOnly && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleActive(table)}
                      >
                        {table.is_active ? 'Disable' : 'Enable'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete Table ${table.table_no}`}
                        onClick={() => setDeleteTarget(table)}
                        className="text-[#b91c1c] dark:text-[#fca5a5]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Table"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-table-form" loading={singleSaving}>
              Save Table
            </Button>
          </>
        }
      >
        <form id="add-table-form" onSubmit={handleCreateSingle} className="space-y-4">
          <Input
            label="Table Number"
            placeholder="e.g. 11 or T5"
            value={singleForm.table_no}
            onChange={(e) => setSingleForm((f) => ({ ...f, table_no: e.target.value }))}
            required
          />
          <Input
            label="Label (optional)"
            placeholder="e.g. Patio Window"
            value={singleForm.label}
            onChange={(e) => setSingleForm((f) => ({ ...f, label: e.target.value }))}
          />
          {entityType === 'cafe' && (
            <Input
              label="Seating Capacity (optional)"
              type="number"
              min="1"
              value={singleForm.capacity}
              onChange={(e) => setSingleForm((f) => ({ ...f, capacity: e.target.value }))}
            />
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteTable}
        loading={deleting}
        title={deleteTarget ? `Delete Table ${deleteTarget.table_no}?` : 'Delete Table'}
        message="Existing orders keep their table number snapshot, but this table QR record will be removed."
        confirmLabel="Delete Table"
      />
    </div>
  )
}
