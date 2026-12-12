import { managerApi } from '../../api'
import { MenuManagementView } from '../../components/menu/MenuManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function ManagerMenuPage() {
  useDocumentTitle('Menu Management')
  return <MenuManagementView roleApi={managerApi} />
}
