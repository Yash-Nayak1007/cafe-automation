import { useState } from 'react'
import { Button } from '../../../components'
import { QrManagementView } from '../../../components/qr/QrManagementView'
import { StallQrSheetView } from '../../../components/qr/StallQrSheetView'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { useAuthStore } from '../../../store/authStore'

export function FcManagerQrPage() {
  useDocumentTitle('Food Court QR Management')
  const foodCourt = useAuthStore((s) => s.foodCourt)
  const [tab, setTab] = useState('stalls')

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap gap-2 border-b border-[#e5d5c1] dark:border-[#433227] pb-3">
        <Button
          variant={tab === 'stalls' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setTab('stalls')}
        >
          Stall QRs &amp; A4 Sheet
        </Button>
        <Button
          variant={tab === 'tables' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setTab('tables')}
        >
          Food Court Table QRs
        </Button>
      </div>

      {tab === 'stalls' ? (
        <StallQrSheetView foodCourtId={foodCourt?.food_court_id || null} />
      ) : (
        <QrManagementView
          apiPrefix="/foodcourt/manage"
          entityName={foodCourt?.name || 'Food Court'}
          entityType="food_court"
          entityId={foodCourt?.food_court_id}
        />
      )}
    </div>
  )
}
