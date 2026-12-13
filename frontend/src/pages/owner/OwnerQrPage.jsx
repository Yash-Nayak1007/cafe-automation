import { QrManagementView } from '../../components/qr/QrManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'

export function OwnerQrPage() {
  useDocumentTitle('Table QR Codes')
  const cafe = useAuthStore((s) => s.cafe)
  return (
    <QrManagementView
      apiPrefix="/owner"
      entityName={cafe?.name || 'Cafe'}
      entityType="cafe"
      entityId={cafe?.cafe_id}
    />
  )
}

