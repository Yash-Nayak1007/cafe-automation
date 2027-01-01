import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, ErrorState, Skeleton } from '../index'
import { AddonGroupsPanel } from './AddonGroupsPanel'
import { CategoriesPanel } from './CategoriesPanel'
import { MenuItemsPanel } from './MenuItemsPanel'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'

export function MenuManagementView({ roleApi }) {
  const cafe = useAuthStore((s) => s.cafe)
  const currency = cafe?.currency || 'INR'

  const [tab, setTab] = useState('items')
  const [categories, setCategories] = useState([])
  const [menuItems, setMenuItems] = useState([])
  const [addonGroups, setAddonGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadAllMenuData = useCallback(async () => {
    setError('')
    try {
      const [catsRes, itemsRes, groupsRes] = await Promise.all([
        roleApi.listCategories({ limit: 200 }),
        roleApi.listMenuItems({ limit: 200 }),
        roleApi.listAddonGroups({ limit: 200 }),
      ])
      setCategories(catsRes.categories || [])
      setMenuItems(itemsRes.menu_items || [])
      setAddonGroups(groupsRes.addon_groups || [])
    } catch (err) {
      setError(parseApiError(err, 'Failed to load menu catalog').message)
    } finally {
      setLoading(false)
    }
  }, [roleApi])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadAllMenuData()
    })
    return () => {
      active = false
    }
  }, [loadAllMenuData])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Menu Management</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Organize categories, dishes, pricing variants, and add-on groups.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadAllMenuData}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh Catalog
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--surface-border)] pb-3">
        {[
          { id: 'items', label: `Menu Items (${menuItems.length})` },
          { id: 'categories', label: `Categories & Order (${categories.length})` },
          { id: 'addons', label: `Add-on Groups (${addonGroups.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2 text-sm font-bold min-h-[40px] cursor-pointer ${
              tab === t.id
                ? 'bg-[var(--bb-primary)] text-white shadow-xs'
                : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border border-[var(--surface-border)] hover:bg-[var(--bb-primary-soft)] hover:text-[var(--bb-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : error ? (
        <ErrorState title="Could not load menu catalog" message={error} onRetry={loadAllMenuData} />
      ) : tab === 'items' ? (
        <MenuItemsPanel
          items={menuItems}
          categories={categories}
          addonGroups={addonGroups}
          roleApi={roleApi}
          currency={currency}
          onChanged={loadAllMenuData}
        />
      ) : tab === 'categories' ? (
        <CategoriesPanel
          categories={categories}
          roleApi={roleApi}
          onChanged={loadAllMenuData}
        />
      ) : (
        <AddonGroupsPanel
          addonGroups={addonGroups}
          roleApi={roleApi}
          currency={currency}
          onChanged={loadAllMenuData}
        />
      )}
    </div>
  )
}
