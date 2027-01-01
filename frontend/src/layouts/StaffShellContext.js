import { createContext, useContext } from 'react'

export const StaffShellContext = createContext({
  searchQuery: '',
  setSearchQuery: () => {},
  searchPlaceholder: 'Search anything...',
  setSearchPlaceholder: () => {},
  posCartCount: null,
  setPosCartCount: () => {},
})

export function useStaffShell() {
  return useContext(StaffShellContext)
}
