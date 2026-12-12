import { StaffManagementView } from '../../components/staff/StaffManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function ManagerStaffPage() {
  useDocumentTitle('Staff Roster')
  return <StaffManagementView mode="manager" />
}
