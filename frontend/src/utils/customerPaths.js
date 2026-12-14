import { useLocation, useParams } from 'react-router-dom'

/**
 * Resolve unified outlet ID and route prefix for both /c/:cafeId/* and /s/:stallId/*.
 */
export function useOutletRouteContext() {
  const { cafeId, stallId } = useParams()
  const location = useLocation()
  const outletId = stallId || cafeId
  const isStallRoute = Boolean(stallId) || location.pathname.startsWith('/s/')
  const basePath = outletId ? `${isStallRoute ? '/s' : '/c'}/${outletId}` : ''
  return {
    cafeId: outletId,
    isStallRoute,
    basePath,
  }
}
