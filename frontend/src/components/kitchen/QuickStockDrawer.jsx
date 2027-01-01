import { useCallback, useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import toast from 'react-hot-toast'
import { managerApi, ownerApi } from '../../api'
import { Badge, Drawer, ErrorState, Skeleton } from '../index'
import { useAuthStore } from '../../store/authStore'
import { parseApiError } from '../../utils/apiErrors'

export function QuickStockDrawer({ open, onClose }) {
  const role = useAuthStore((s) => s.user?.role)
  const roleApi = role === 'owner' ? ownerApi : managerApi

  const [tab, setTab] = useState('items')
  const [search, setSearch] = useState('')
  const [menuItems, setMenuItems] = useState([])
  const [addonGroups, setAddonGroups] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busyKey, setBusyKey] = useState('')

  const fetchStock = useCallback(async () => {
    const [itemsRes, groupsRes] = await Promise.all([
      roleApi.listMenuItems({ limit: 200 }),
      roleApi.listAddonGroups({ limit: 200 }),
    ])
    return {
      items: itemsRes.menu_items || [],
      groups: groupsRes.addon_groups || [],
    }
  }, [roleApi])

  const retryLoad = () => {
    setLoading(true)
    setError('')
    fetchStock()
      .then((res) => {
        setMenuItems(res.items)
        setAddonGroups(res.groups)
      })
      .catch((err) => setError(parseApiError(err, 'Failed to load stock status').message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (!open) return undefined
    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setLoading(true)
        setError('')
        return fetchStock()
      })
      .then((res) => {
        if (active && res) {
          setMenuItems(res.items)
          setAddonGroups(res.groups)
        }
      })
      .catch((err) => {
        if (active) setError(parseApiError(err, 'Failed to load stock status').message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, fetchStock])

  const toggleItem = async (item) => {
    setBusyKey(`item-${item.item_id}`)
    try {
      const res = await roleApi.toggleMenuItemAvailability(item.item_id, {
        is_available: !item.is_available,
      })
      setMenuItems((prev) =>
        prev.map((m) => (m.item_id === item.item_id ? { ...m, ...res.menu_item } : m)),
      )
      toast.success(
        `${item.name} marked ${res.menu_item.is_available ? 'In Stock' : 'Out of Stock'}`,
      )
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update item availability').message)
    } finally {
      setBusyKey('')
    }
  }

  const toggleAddon = async (addon) => {
    setBusyKey(`addon-${addon.addon_id}`)
    try {
      const res = await roleApi.toggleAddonAvailability(addon.addon_id, {
        is_available: !addon.is_available,
      })
      setAddonGroups((prev) =>
        prev.map((grp) => ({
          ...grp,
          addons: (grp.addons || []).map((a) =>
            a.addon_id === addon.addon_id ? res.addon : a,
          ),
        })),
      )
      toast.success(
        `${addon.name} marked ${res.addon.is_available ? 'In Stock' : 'Out of Stock'}`,
      )
    } catch (err) {
      toast.error(parseApiError(err, 'Failed to update add-on availability').message)
    } finally {
      setBusyKey('')
    }
  }

  const q = search.trim().toLowerCase()
  const filteredItems = menuItems.filter(
    (item) =>
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.category_name || '').toLowerCase().includes(q),
  )

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Quick Out-of-Stock Toggles"
      subtitle="Instantly mark menu items or add-ons unavailable for customers"
      width="md"
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('items')}
            className={`flex-1 rounded-[10px] py-2.5 text-sm font-bold cursor-pointer transition-colors ${
              tab === 'items'
                ? 'bg-[var(--bb-primary)] text-white'
                : 'bg-[var(--surface-bg)] text-[var(--text-secondary)] border border-[var(--surface-border)]'
            }`}
          >
            Menu Items ({menuItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('addons')}
            className={`flex-1 rounded-[10px] py-2.5 text-sm font-bold cursor-pointer transition-colors ${
              tab === 'addons'
                ? 'bg-[var(--bb-primary)] text-white'
                : 'bg-[var(--surface-bg)] text-[var(--text-secondary)] border border-[var(--surface-border)]'
            }`}
          >
            Add-ons ({addonGroups.reduce((s, g) => s + (g.addons?.length || 0), 0)})
          </button>
        </div>

        <div className="relative">
          <Search
            className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${tab === 'items' ? 'menu items' : 'add-ons'}...`}
            className="w-full rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-bg)] text-[var(--text-primary)] pl-10 pr-4 py-2.5 text-sm focus:border-[var(--bb-primary)] focus:outline-none"
          />
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-14 w-full rounded-[10px]" />
            ))}
          </div>
        ) : error ? (
          <ErrorState title="Could not load stock" message={error} onRetry={retryLoad} />
        ) : tab === 'items' ? (
          <div className="space-y-2">
            {filteredItems.map((item) => (
              <div
                key={item.item_id}
                className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--text-primary)] truncate">{item.name}</p>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    {item.category_name || 'Uncategorized'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyKey === `item-${item.item_id}`}
                  onClick={() => toggleItem(item)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold min-h-[38px] cursor-pointer shrink-0 ${
                    item.is_available
                      ? 'bg-[#dcfce7] text-[#166534] hover:bg-[#bbf7d0] dark:bg-[#143522] dark:text-[#86efac]'
                      : 'bg-[#fee2e2] text-[#991b1b] hover:bg-[#fecaca] dark:bg-[#3c1518] dark:text-[#fca5a5]'
                  }`}
                >
                  {item.is_available ? 'In Stock' : 'Out of Stock'}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {addonGroups.map((group) => {
              const matched = (group.addons || []).filter(
                (a) =>
                  !q ||
                  a.name.toLowerCase().includes(q) ||
                  group.name.toLowerCase().includes(q),
              )
              if (matched.length === 0) return null
              return (
                <div key={group.group_id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {group.name}
                    </h3>
                    <Badge tone="neutral">{matched.length}</Badge>
                  </div>
                  {matched.map((addon) => (
                    <div
                      key={addon.addon_id}
                      className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-3"
                    >
                      <span className="text-sm font-semibold truncate">{addon.name}</span>
                      <button
                        type="button"
                        disabled={busyKey === `addon-${addon.addon_id}`}
                        onClick={() => toggleAddon(addon)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-bold min-h-[38px] cursor-pointer shrink-0 ${
                          addon.is_available
                            ? 'bg-[#dcfce7] text-[#166534] hover:bg-[#bbf7d0] dark:bg-[#143522] dark:text-[#86efac]'
                            : 'bg-[#fee2e2] text-[#991b1b] hover:bg-[#fecaca] dark:bg-[#3c1518] dark:text-[#fca5a5]'
                        }`}
                      >
                        {addon.is_available ? 'In Stock' : 'Out of Stock'}
                      </button>
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Drawer>
  )
}
