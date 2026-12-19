import { useMemo, useState } from 'react'
import { ConnectBanner, Header, SegmentCard, SyncBadge } from '../components/common'
import { OptionPicker } from '../components/OptionPicker'
import { allSegments, filterSegments, optionName, optionsFor } from '../lib/library'
import { buildIndex } from '../lib/search'
import { href } from '../router'
import { useStore } from '../state/store'

export function LibraryPage() {
  const { lib } = useStore()
  const [query, setQuery] = useState(() => sessionStorage.getItem('salsa.query') ?? '')
  const [filters, setFilters] = useState<Record<string, string[]>>(() => JSON.parse(sessionStorage.getItem('salsa.filters') ?? '{}'))
  const [picking, setPicking] = useState<string | null>(null)

  const setQ = (q: string) => (setQuery(q), sessionStorage.setItem('salsa.query', q))
  const setF = (f: Record<string, string[]>) => (setFilters(f), sessionStorage.setItem('salsa.filters', JSON.stringify(f)))

  const search = useMemo(() => buildIndex(lib), [lib])
  const base = useMemo(() => (query.trim() ? search(query.trim()) : allSegments(lib)), [lib, query, search])
  const results = useMemo(() => filterSegments(base, filters), [base, filters])

  // How many results each value would give, for the filter sheet.
  const counts = useMemo(() => {
    if (!picking) return undefined
    const others = Object.fromEntries(Object.entries(filters).filter(([k]) => k !== picking))
    const m = new Map<string, number>()
    for (const { segment } of filterSegments(base, others)) for (const id of segment.tags[picking] ?? []) m.set(id, (m.get(id) ?? 0) + 1)
    return m
  }, [picking, filters, base])

  const active = Object.entries(filters).flatMap(([cat, ids]) => ids.map((id) => ({ cat, id })))
  const pickingCat = lib.categories.find((c) => c.id === picking)

  return (
    <div className="pb-24">
      <Header
        title={
          <span className="flex items-baseline gap-2">
            Salsa Moves <SyncBadge />
          </span>
        }
        right={
          <a href={href({ name: 'settings' })} className="btn-icon text-xl" aria-label="Settings">
            ⚙
          </a>
        }
      />
      <ConnectBanner />

      <div className="sticky top-[57px] z-10 space-y-2 bg-stone-900 px-3 pt-3 pb-2">
        <div className="relative">
          <input className="input pr-10" type="search" placeholder="Search a move, position, note…" value={query} onChange={(e) => setQ(e.target.value)} />
          {query && (
            <button className="absolute top-1/2 right-2 -translate-y-1/2 px-2 text-stone-400" onClick={() => setQ('')} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          {lib.categories.map((c) => {
            const n = filters[c.id]?.length ?? 0
            return (
              <button key={c.id} className={`chip ${n ? 'chip-on' : ''}`} onClick={() => setPicking(c.id)}>
                {c.name}
                {n ? ` · ${n}` : ''} ▾
              </button>
            )
          })}
        </div>
        {active.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {active.map(({ cat, id }) => (
              <button key={cat + id} className="chip chip-on text-xs" onClick={() => setF({ ...filters, [cat]: filters[cat].filter((x) => x !== id) })}>
                {optionName(lib, id)} ✕
              </button>
            ))}
            <button className="px-2 text-xs text-stone-400 underline" onClick={() => setF({})}>
              Clear all
            </button>
          </div>
        )}
      </div>

      {lib.videos.length === 0 ? (
        <div className="px-6 py-16 text-center text-stone-400">
          <div className="mb-3 text-5xl">💃🕺</div>
          <p className="mb-6">No videos yet. Add your first salsa clip to start your library.</p>
          <a href={href({ name: 'add' })} className="btn btn-primary">
            + Add videos
          </a>
        </div>
      ) : (
        <>
          <p className="px-3 pt-1 pb-1 text-xs text-stone-500">
            {results.length} move{results.length === 1 ? '' : 's'}
          </p>
          <ul className="divide-y divide-stone-800/70">
            {results.map(({ video, segment }) => (
              <li key={segment.id}>
                <SegmentCard lib={lib} video={video} segment={segment} />
              </li>
            ))}
          </ul>
          {results.length === 0 && <p className="px-6 py-10 text-center text-stone-400">No move matches. Try fewer filters or another word.</p>}
        </>
      )}

      <a
        href={href({ name: 'add' })}
        className="fixed right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-3xl text-white shadow-lg active:bg-rose-600"
        aria-label="Add videos"
      >
        +
      </a>

      {pickingCat && (
        <OptionPicker
          title={`Filter: ${pickingCat.name}`}
          options={optionsFor(lib, pickingCat.id)}
          selected={filters[pickingCat.id] ?? []}
          multi
          counts={counts}
          onChange={(ids) => setF({ ...filters, [pickingCat.id]: ids })}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}
