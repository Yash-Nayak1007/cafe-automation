export function Skeleton({ className = 'h-5 w-full rounded-[10px]' }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse bg-[#e6ecef] dark:bg-[#232f34] ${className}`}
    />
  )
}

export function CardSkeletonGrid({ count = 6 }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-[var(--radius-card)] border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 space-y-3"
        >
          <Skeleton className="h-36 w-full rounded-[10px]" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <div className="flex justify-between items-center pt-1">
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-9 w-24 rounded-[10px]" />
          </div>
        </div>
      ))}
    </div>
  )
}
