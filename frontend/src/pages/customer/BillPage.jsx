import { useCallback, useEffect, useRef, useState } from 'react'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import toast from 'react-hot-toast'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { customerApi } from '../../api'
import { Button, ErrorState, Skeleton } from '../../components'
import { BillReceipt } from '../../components/orders/BillReceipt'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'
import { useOutletRouteContext } from '../../utils/customerPaths'

export function BillPage() {
  const { orderId } = useParams()
  const { cafeId, basePath } = useOutletRouteContext()
  const { cafe } = useOutletContext() || {}
  const outletBase = basePath || `/c/${cafeId}`
  useDocumentTitle(`Bill — Order #${orderId}`)

  const receiptRef = useRef(null)
  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState(false)

  const loadOrder = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await customerApi.getOrder(cafeId, orderId)
      setOrder(res.order)
    } catch (err) {
      setError(parseApiError(err, 'Unable to load bill').message)
    } finally {
      setLoading(false)
    }
  }, [cafeId, orderId])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadOrder()
    })
    return () => {
      active = false
    }
  }, [loadOrder])

  const handleDownloadPdf = async () => {
    if (!receiptRef.current || !order) return
    setDownloading(true)
    try {
      const canvas = await html2canvas(receiptRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
      })
      const imgData = canvas.toDataURL('image/png')
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'pt',
        format: 'a4',
      })
      const pageWidth = pdf.internal.pageSize.getWidth()
      const margin = 28
      const imgWidth = pageWidth - margin * 2
      const imgHeight = (canvas.height * imgWidth) / canvas.width
      pdf.addImage(imgData, 'PNG', margin, margin, imgWidth, imgHeight)
      pdf.save(`cafe-order-${order.order_id}-bill.pdf`)
      toast.success('PDF downloaded')
    } catch (err) {
      toast.error(err?.message || 'Failed to generate PDF')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`${outletBase}/orders/${orderId}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--bb-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Order Tracking
        </Link>

        {order && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              leftIcon={<Printer className="h-4 w-4" />}
            >
              Print Bill
            </Button>
            <Button
              size="sm"
              loading={downloading}
              onClick={handleDownloadPdf}
              leftIcon={<Download className="h-4 w-4" />}
            >
              Download PDF
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="mx-auto max-w-xl space-y-3">
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorState title="Could not load bill" message={error} onRetry={loadOrder} />
      ) : (
        <BillReceipt ref={receiptRef} cafe={cafe} order={order} />
      )}
    </div>
  )
}
