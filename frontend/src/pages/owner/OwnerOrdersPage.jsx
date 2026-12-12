import { ownerApi } from '../../api'
import { OrdersManagementView } from '../../components/orders/OrdersManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function OwnerOrdersPage() {
  useDocumentTitle('Owner Orders & Live Feed')
  return (
    <OrdersManagementView
      roleApi={ownerApi}
      title="Orders & Live Feed"
      subtitle="Monitor live orders remotely, manage status transitions, and settle payments."
      enableLiveToggle
      defaultLive
    />
  )
}
