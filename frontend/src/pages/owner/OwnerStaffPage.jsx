import { StaffManagementView } from '../../components/staff/StaffManagementView'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function OwnerStaffPage() {
  useDocumentTitle('Staff & Role Management')
  return <StaffManagementView mode="owner" />
}
