import { ownerApi } from '../../api'
import { DiscountsManagementView } from '../../components/discounts/DiscountsManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function OwnerDiscountsPage() {
  useDocumentTitle('Discounts Management')
  return <DiscountsManagementView roleApi={ownerApi} canDelete />
}
