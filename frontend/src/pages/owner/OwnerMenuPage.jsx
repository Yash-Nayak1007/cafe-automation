import { ownerApi } from '../../api'
import { MenuManagementView } from '../../components/menu/MenuManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function OwnerMenuPage() {
  useDocumentTitle('Menu Management')
  return <MenuManagementView roleApi={ownerApi} />
}
