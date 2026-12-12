import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Coffee, MapPin, Phone, QrCode, Search, Store } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { customerApi } from '../../api'
import {
  Badge,
  Button,
  CardSkeletonGrid,
  EmptyState,
  ErrorState,
  Input,
  ThemeToggle,
} from '../../components'
import { useDebounce } from '../../hooks/useDebounce'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { parseApiError } from '../../utils/apiErrors'

export function CafeDirectoryPage() {
  useDocumentTitle('Explore Cafes')
  const navigate = useNavigate()

  const [cafes, setCafes] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 12
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)
  const [tableByCafe, setTableByCafe] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchCafes = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { limit, offset }
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      const data = await customerApi.listCafes(params)
      setCafes(data.cafes || [])
      setTotal(data.total || 0)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load cafes')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, offset])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) fetchCafes()
    })
    return () => {
      active = false
    }
  }, [fetchCafes])

  const openMenu = (cafeId) => {
    const tableVal = (tableByCafe[cafeId] || '').trim()
    navigate(
      `/c/${cafeId}/menu${tableVal ? `?table=${encodeURIComponent(tableVal)}` : ''}`,
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fcf9f4] dark:bg-[#16100c] text-[#27160c] dark:text-[#f6efe4]">
      <header className="border-b border-[#e5d5c1] dark:border-[#433227] bg-white/90 dark:bg-[#221913]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9c4a11] text-white">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-bold text-base leading-tight">Cafe Automation</p>
              <p className="text-xs text-[#845a3a] dark:text-[#bc9e82]">
                Multi-Cafe QR Ordering & Kitchen Suite
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center rounded-xl border border-[#dbc2a3] dark:border-[#433227] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#553520] dark:text-[#f6efe4] hover:bg-[#f6efe4] dark:hover:bg-[#2d2119] min-h-[40px]"
            >
              Staff Login
            </Link>
            <Link
              to="/register"
              className="hidden sm:inline-flex items-center rounded-xl bg-[#9c4a11] hover:bg-[#7c390d] px-3.5 py-2 text-sm font-semibold text-white min-h-[40px]"
            >
              Register Cafe
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 space-y-8">
        <section className="rounded-3xl border border-[#e5d5c1] dark:border-[#433227] bg-gradient-to-br from-[#fff9f1] via-[#f6efe4] to-[#ebdcca] dark:from-[#261b14] dark:via-[#201610] dark:to-[#18100c] p-6 sm:p-10 shadow-sm">
          <div className="max-w-2xl space-y-4">
            <Badge tone="accent">
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              Scan Table QR or Select a Cafe
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
              Order straight from your table, track every pour live.
            </h1>
            <p className="text-sm sm:text-base text-[#6d472c] dark:text-[#d6c2b0]">
              Choose a participating cafe below to browse its live menu, customize drinks and food,
              apply promo codes, and track preparation in real time.
            </p>
            <div className="relative max-w-md pt-2">
              <Search
                className="h-4 w-4 text-[#845a3a] absolute left-3.5 top-[22px]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setOffset(0)
                  setSearch(e.target.value)
                }}
                placeholder="Search cafe by name, slug, or address..."
                aria-label="Search cafes"
                className="w-full rounded-xl border border-[#dbc2a3] dark:border-[#433227] bg-white dark:bg-[#1a130e] pl-10 pr-4 py-2.5 text-sm min-h-[44px]"
              />
            </div>
          </div>
        </section>

        {loading ? (
          <CardSkeletonGrid count={6} />
        ) : error ? (
          <ErrorState title="Could not load cafes" message={error} onRetry={fetchCafes} />
        ) : cafes.length === 0 ? (
          <EmptyState
            icon={Store}
            title="No active cafes found"
            description={
              debouncedSearch
                ? `No cafes matched "${debouncedSearch}".`
                : 'No cafes are registered yet. Register a new cafe to get started!'
            }
            action={
              <Link to="/register">
                <Button>Register First Cafe</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {cafes.map((cafe) => (
                <article
                  key={cafe.cafe_id}
                  className="rounded-2xl border border-[#e5d5c1] dark:border-[#433227] bg-white dark:bg-[#221913] p-5 flex flex-col justify-between gap-4 shadow-xs hover:shadow-md transition-shadow"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-[#27160c] dark:text-[#f6efe4]">
                          {cafe.name}
                        </h2>
                        <p className="text-xs font-mono text-[#845a3a] dark:text-[#bc9e82]">
                          /{cafe.slug}
                        </p>
                      </div>
                      <Badge tone="neutral">{cafe.currency}</Badge>
                    </div>

                    {cafe.address && (
                      <p className="flex items-start gap-2 text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                        <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-[#9c4a11]" />
                        <span>{cafe.address}</span>
                      </p>
                    )}

                    {cafe.phone && (
                      <p className="flex items-center gap-2 text-xs text-[#6d472c] dark:text-[#d6c2b0]">
                        <Phone className="h-4 w-4 shrink-0 text-[#9c4a11]" />
                        <span>{cafe.phone}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-[#efe5d8] dark:border-[#362820]">
                    <div className="flex items-center gap-2">
                      <Input
                        placeholder="Table # (optional)"
                        aria-label={`Table number for ${cafe.name}`}
                        value={tableByCafe[cafe.cafe_id] || ''}
                        onChange={(e) =>
                          setTableByCafe((prev) => ({
                            ...prev,
                            [cafe.cafe_id]: e.target.value,
                          }))
                        }
                        containerClassName="flex-1"
                      />
                      <Button
                        onClick={() => openMenu(cafe.cafe_id)}
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        Menu
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {total > limit && (
              <div className="flex items-center justify-center gap-3">
                <Button
                  variant="outline"
                  disabled={offset <= 0}
                  onClick={() => setOffset(Math.max(0, offset - limit))}
                >
                  Previous
                </Button>
                <span className="text-xs font-semibold text-[#6d472c] dark:text-[#d6c2b0]">
                  {offset + 1}–{Math.min(offset + cafes.length, total)} of {total}
                </span>
                <Button
                  variant="outline"
                  disabled={offset + limit >= total}
                  onClick={() => setOffset(offset + limit)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
