import { QrManagementView } from '../../components/qr/QrManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useAuthStore } from '../../store/authStore'

export function ManagerQrPage() {
  useDocumentTitle('Table QR Codes')
  const cafe = useAuthStore((s) => s.cafe)
  return (
    <QrManagementView
      apiPrefix="/manager"
      entityName={cafe?.name || 'Cafe'}
      entityType="cafe"
      entityId={cafe?.cafe_id}
    />
  )
}

