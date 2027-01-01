import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Coffee, MapPin, Phone, QrCode, Search, Store, UtensilsCrossed } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { customerApi, foodCourtApi } from '../../api'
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
  useDocumentTitle('Bite Byte — Explore Cafes')
  const navigate = useNavigate()

  const [cafes, setCafes] = useState([])
  const [foodCourts, setFoodCourts] = useState([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const limit = 12
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)
  const [tableByCafe, setTableByCafe] = useState({})
  const [tableByFc, setTableByFc] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchCafes = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { limit, offset }
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim()
      const [cafeData, fcData] = await Promise.all([
        customerApi.listCafes(params),
        foodCourtApi
          .listFoodCourts(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {})
          .catch(() => ({ food_courts: [] })),
      ])
      setCafes(cafeData.cafes || [])
      setTotal(cafeData.total || 0)
      setFoodCourts(fcData.food_courts || [])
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

  const openFoodCourt = (foodCourtId) => {
    const tableVal = (tableByFc[foodCourtId] || '').trim()
    navigate(
      `/fc/${foodCourtId}${tableVal ? `?table=${encodeURIComponent(tableVal)}` : ''}`,
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-bg)] text-[var(--text-primary)]">
      {/* Top Navbar */}
      <header className="border-b border-[var(--surface-border)] bg-[var(--surface-card)]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bb-primary)] text-white shadow-xs shrink-0">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-base leading-tight text-[var(--text-primary)]">
                Bite Byte
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                bitebyte.in • Cafe POS &amp; QR Ordering
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--bb-primary-border)] bg-[var(--bb-primary-soft)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--bb-primary-active)] hover:bg-[#d5eeee] min-h-[38px]"
            >
              <QrCode className="h-4 w-4 text-[var(--bb-primary)]" aria-hidden="true" />
              Scan QR
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center rounded-[var(--radius-control)] border border-[var(--surface-border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] min-h-[38px]"
            >
              Staff Login
            </Link>
            <Link
              to="/register"
              className="hidden sm:inline-flex items-center rounded-[var(--radius-control)] bg-[var(--bb-primary)] hover:bg-[var(--bb-primary-hover)] px-3.5 py-2 text-sm font-semibold text-white min-h-[38px] shadow-xs"
            >
              Register Cafe
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 space-y-8">
        {/* Hero Card */}
        <section className="rounded-[12px] border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 sm:p-10 shadow-[var(--shadow-card)] relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[var(--bb-primary)]/8"
          />
          <div className="relative max-w-2xl space-y-4">
            <Badge tone="accent">
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              Scan Table QR or Select a Cafe
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Order straight from your table, track every pour live.
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              Choose a participating Bite Byte cafe below to browse its live menu, customize
              drinks and food, apply promo codes, and track preparation in real time.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2 max-w-xl">
              <div className="relative flex-1">
                <Search
                  className="h-4 w-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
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
                  className="w-full rounded-[var(--radius-control)] border border-[var(--surface-border-strong)] bg-[var(--surface-bg)] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--bb-primary)] focus:bg-[var(--surface-card)] min-h-[42px]"
                />
              </div>
              <Link to="/scan">
                <Button
                  size="md"
                  leftIcon={<QrCode className="h-4 w-4" />}
                  className="w-full sm:w-auto min-h-[42px]"
                >
                  Scan Table QR
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Food Courts */}
        {foodCourts.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]">
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold tracking-tight">Food Courts</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {foodCourts.map((fc) => (
                <article
                  key={fc.food_court_id}
                  className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex flex-col justify-between gap-4 shadow-[var(--shadow-card)] hover:border-[var(--bb-primary-border)] hover:shadow-md transition-all"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">{fc.name}</h3>
                        <p className="text-xs font-mono text-[var(--text-secondary)]">
                          /fc/{fc.food_court_id}
                        </p>
                      </div>
                      <Badge tone="accent">{fc.stalls?.length || 0} Stalls</Badge>
                    </div>
                    {fc.address && (
                      <p className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                        <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-[var(--bb-primary)]" />
                        <span>{fc.address}</span>
                      </p>
                    )}
                    {fc.stalls?.length > 0 && (
                      <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                        Stalls: {fc.stalls.map((s) => s.name).join(', ')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--surface-border)]">
                    <Input
                      placeholder="Table # (optional)"
                      aria-label={`Table number for ${fc.name}`}
                      value={tableByFc[fc.food_court_id] || ''}
                      onChange={(e) =>
                        setTableByFc((prev) => ({
                          ...prev,
                          [fc.food_court_id]: e.target.value,
                        }))
                      }
                      containerClassName="flex-1"
                    />
                    <Button
                      onClick={() => openFoodCourt(fc.food_court_id)}
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                    >
                      Explore
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Cafes Grid */}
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
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bb-primary-soft)] text-[var(--bb-primary)]">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </div>
                <h2 className="text-xl font-bold tracking-tight">Cafes &amp; Roasteries</h2>
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {total} active cafe{total === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {cafes.map((cafe) => (
                <article
                  key={cafe.cafe_id}
                  className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 flex flex-col justify-between gap-4 shadow-[var(--shadow-card)] hover:border-[var(--bb-primary-border)] hover:shadow-md transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-[var(--text-primary)]">
                          {cafe.name}
                        </h3>
                        <p className="text-xs font-mono text-[var(--text-secondary)]">
                          /{cafe.slug}
                        </p>
                      </div>
                      <Badge tone="neutral">{cafe.currency}</Badge>
                    </div>

                    {cafe.address && (
                      <p className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                        <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-[var(--bb-primary)]" />
                        <span>{cafe.address}</span>
                      </p>
                    )}

                    {cafe.phone && (
                      <p className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <Phone className="h-4 w-4 shrink-0 text-[var(--bb-primary)]" />
                        <span>{cafe.phone}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-[var(--surface-border)]">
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
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button
                  variant="outline"
                  disabled={offset <= 0}
                  onClick={() => setOffset(Math.max(0, offset - limit))}
                >
                  Previous
                </Button>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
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
          </section>
        )}
      </main>
    </div>
  )
}
