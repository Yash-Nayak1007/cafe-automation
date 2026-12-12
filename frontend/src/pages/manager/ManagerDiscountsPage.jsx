import { managerApi } from '../../api'
import { DiscountsManagementView } from '../../components/discounts/DiscountsManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function ManagerDiscountsPage() {
  useDocumentTitle('Discounts')
  return <DiscountsManagementView roleApi={managerApi} canDelete={false} />
}
