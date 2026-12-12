import { managerApi } from '../../api'
import { OrdersManagementView } from '../../components/orders/OrdersManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function ManagerOrdersPage() {
  useDocumentTitle('Manager Orders')
  return <OrdersManagementView roleApi={managerApi} enableLiveToggle defaultLive={false} />
}
