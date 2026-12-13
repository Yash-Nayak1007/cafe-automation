import { QrManagementView } from '../../../components/qr/QrManagementView'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { useAuthStore } from '../../../store/authStore'

export function FcManagerQrPage() {
  useDocumentTitle('Food Court Table QRs')
  const foodCourt = useAuthStore((s) => s.foodCourt)
  return (
    <QrManagementView
      apiPrefix="/foodcourt/manage"
      entityName={foodCourt?.name || 'Food Court'}
      entityType="food_court"
      entityId={foodCourt?.food_court_id}
    />
  )
}

