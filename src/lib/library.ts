import { CAT, type Category, type Library, type Option, type OptionSet, type Segment, type Video } from './types'

export function newId(): string {
  // crypto.randomUUID only exists in secure contexts (https / localhost).
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

const opts = (...names: string[]): Option[] => names.map((name) => ({ id: newId(), name }))

export function emptyLibrary(): Library {
  const figures: OptionSet = {
    id: 'figures',
    name: 'Figures',
    options: opts('Basic step', 'Cross-body lead', 'Right turn', 'Left turn', 'Enchufla', 'Dile que no', 'Setenta', 'Copa'),
  }
  const positions: OptionSet = {
    id: 'positions',
    name: 'Positions',
    options: opts('Closed', 'Open (one hand)', 'Open (two hands)', 'Cross-hand', 'Hammerlock', 'Cuddle', 'Shadow', 'Side by side'),
  }
  const types: OptionSet = {
    id: 'types',
    name: 'Types',
    options: opts('Solo', 'Start of a dance', 'Couple figure', 'Styling', 'Dip / ending'),
  }
  const categories: Category[] = [
    { id: CAT.figure, name: 'Figure', optionSetId: 'figures', multi: false, builtin: true },
    { id: CAT.start, name: 'Starting position', optionSetId: 'positions', multi: false, builtin: true },
    { id: CAT.end, name: 'Ending position', optionSetId: 'positions', multi: false, builtin: true },
    { id: CAT.type, name: 'Type', optionSetId: 'types', multi: true, builtin: true },
  ]
  return { version: 1, optionSets: [figures, positions, types], categories, videos: [], updatedAt: new Date().toISOString() }
}

/** Repairs a library loaded from storage so the app can rely on its shape. */
export function normalizeLibrary(raw: unknown): Library {
  const base = emptyLibrary()
  if (!raw || typeof raw !== 'object') return base
  const lib = raw as Partial<Library>
  const optionSets = Array.isArray(lib.optionSets) ? lib.optionSets : []
  const categories = Array.isArray(lib.categories) ? lib.categories : []
  for (const set of base.optionSets) if (!optionSets.some((s) => s.id === set.id)) optionSets.push(set)
  for (const cat of base.categories) if (!categories.some((c) => c.id === cat.id)) categories.push(cat)
  const videos = (Array.isArray(lib.videos) ? lib.videos : []).map((v) => ({
    ...v,
    segments: (v.segments ?? []).map((s) => ({ ...s, tags: s.tags ?? {}, notes: s.notes ?? '' })),
  }))
  return { version: 1, optionSets, categories, videos, updatedAt: lib.updatedAt ?? base.updatedAt }
}

const touch = (lib: Library): Library => ({ ...lib, updatedAt: new Date().toISOString() })

// ---------- lookups ----------

export function getCategory(lib: Library, id: string): Category | undefined {
  return lib.categories.find((c) => c.id === id)
}

export function getOptionSet(lib: Library, id: string): OptionSet | undefined {
  return lib.optionSets.find((s) => s.id === id)
}

export function optionsFor(lib: Library, categoryId: string): Option[] {
  const cat = getCategory(lib, categoryId)
  return (cat && getOptionSet(lib, cat.optionSetId)?.options) || []
}

export function optionName(lib: Library, optionId: string): string {
  for (const set of lib.optionSets) {
    const o = set.options.find((x) => x.id === optionId)
    if (o) return o.name
  }
  return '?'
}

export function tagNames(lib: Library, seg: Segment, categoryId: string): string[] {
  return (seg.tags[categoryId] ?? []).map((id) => optionName(lib, id))
}

export function segmentTitle(lib: Library, seg: Segment, video: Video): string {
  const fig = tagNames(lib, seg, CAT.figure)
  return fig.length ? fig.join(', ') : video.name
}

// ---------- options & categories ----------

/** Adds an option (or returns the existing one with the same name). */
export function addOption(lib: Library, setId: string, name: string): [Library, Option] {
  const clean = name.trim()
  const set = getOptionSet(lib, setId)
  if (!set || !clean) throw new Error('Invalid option')
  const existing = set.options.find((o) => o.name.toLowerCase() === clean.toLowerCase())
  if (existing) return [lib, existing]
  const option = { id: newId(), name: clean }
  const optionSets = lib.optionSets.map((s) =>
    s.id === setId ? { ...s, options: [...s.options, option].sort((a, b) => a.name.localeCompare(b.name)) } : s,
  )
  return [touch({ ...lib, optionSets }), option]
}

export function renameOption(lib: Library, setId: string, optionId: string, name: string): Library {
  const clean = name.trim()
  if (!clean) return lib
  return touch({
    ...lib,
    optionSets: lib.optionSets.map((s) =>
      s.id === setId ? { ...s, options: s.options.map((o) => (o.id === optionId ? { ...o, name: clean } : o)) } : s,
    ),
  })
}

/** Deletes an option and removes it from every segment that used it. */
export function deleteOption(lib: Library, setId: string, optionId: string): Library {
  return touch({
    ...lib,
    optionSets: lib.optionSets.map((s) => (s.id === setId ? { ...s, options: s.options.filter((o) => o.id !== optionId) } : s)),
    videos: lib.videos.map((v) => ({
      ...v,
      segments: v.segments.map((seg) => ({
        ...seg,
        tags: Object.fromEntries(Object.entries(seg.tags).map(([k, ids]) => [k, ids.filter((id) => id !== optionId)])),
      })),
    })),
  })
}

export function countOptionUses(lib: Library, optionId: string): number {
  let n = 0
  for (const v of lib.videos) for (const s of v.segments) for (const ids of Object.values(s.tags)) if (ids.includes(optionId)) n++
  return n
}

export function addCategory(lib: Library, name: string, multi: boolean): Library {
  const clean = name.trim()
  if (!clean) return lib
  const setId = newId()
  return touch({
    ...lib,
    optionSets: [...lib.optionSets, { id: setId, name: clean, options: [] }],
    categories: [...lib.categories, { id: newId(), name: clean, optionSetId: setId, multi }],
  })
}

export function updateCategory(lib: Library, id: string, patch: Partial<Pick<Category, 'name' | 'multi'>>): Library {
  return touch({ ...lib, categories: lib.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
}

export function deleteCategory(lib: Library, id: string): Library {
  const cat = getCategory(lib, id)
  if (!cat || cat.builtin) return lib
  const categories = lib.categories.filter((c) => c.id !== id)
  const setStillUsed = categories.some((c) => c.optionSetId === cat.optionSetId)
  return touch({
    ...lib,
    categories,
    optionSets: setStillUsed ? lib.optionSets : lib.optionSets.filter((s) => s.id !== cat.optionSetId),
    videos: lib.videos.map((v) => ({
      ...v,
      segments: v.segments.map((s) => {
        const tags = { ...s.tags }
        delete tags[id]
        return { ...s, tags }
      }),
    })),
  })
}

// ---------- videos & segments ----------

export function newSegment(start = 0, end: number | null = null): Segment {
  return { id: newId(), start, end, tags: {}, notes: '' }
}

export function addVideo(lib: Library, video: Video): Library {
  return touch({ ...lib, videos: [video, ...lib.videos] })
}

export function updateVideo(lib: Library, id: string, patch: Partial<Video>): Library {
  return touch({ ...lib, videos: lib.videos.map((v) => (v.id === id ? { ...v, ...patch } : v)) })
}

export function deleteVideo(lib: Library, id: string): Library {
  return touch({ ...lib, videos: lib.videos.filter((v) => v.id !== id) })
}

export function addSegment(lib: Library, videoId: string, seg: Segment): Library {
  return touch({
    ...lib,
    videos: lib.videos.map((v) =>
      v.id === videoId ? { ...v, segments: [...v.segments, seg].sort((a, b) => a.start - b.start) } : v,
    ),
  })
}

export function updateSegment(lib: Library, videoId: string, segId: string, patch: Partial<Segment>): Library {
  return touch({
    ...lib,
    videos: lib.videos.map((v) =>
      v.id === videoId
        ? {
            ...v,
            segments: v.segments.map((s) => (s.id === segId ? { ...s, ...patch } : s)).sort((a, b) => a.start - b.start),
          }
        : v,
    ),
  })
}

export function deleteSegment(lib: Library, videoId: string, segId: string): Library {
  return touch({
    ...lib,
    videos: lib.videos.map((v) => (v.id === videoId ? { ...v, segments: v.segments.filter((s) => s.id !== segId) } : v)),
  })
}

export function setSegmentTags(lib: Library, videoId: string, segId: string, categoryId: string, ids: string[]): Library {
  const video = lib.videos.find((v) => v.id === videoId)
  const seg = video?.segments.find((s) => s.id === segId)
  if (!seg) return lib
  return updateSegment(lib, videoId, segId, { tags: { ...seg.tags, [categoryId]: ids } })
}

// ---------- browsing ----------

export interface SegmentRef {
  video: Video
  segment: Segment
}

export function allSegments(lib: Library): SegmentRef[] {
  return lib.videos.flatMap((video) => video.segments.map((segment) => ({ video, segment })))
}

/** filters: categoryId -> option ids. A segment matches if, for every category, it has at least one of the chosen ids. */
export function filterSegments(refs: SegmentRef[], filters: Record<string, string[]>): SegmentRef[] {
  const active = Object.entries(filters).filter(([, ids]) => ids.length)
  if (!active.length) return refs
  return refs.filter(({ segment }) => active.every(([cat, ids]) => (segment.tags[cat] ?? []).some((id) => ids.includes(id))))
}

/** Moves whose starting position equals this segment's ending position. */
export function followUps(lib: Library, seg: Segment): SegmentRef[] {
  const ends = seg.tags[CAT.end] ?? []
  if (!ends.length) return []
  return allSegments(lib).filter(
    (r) => r.segment.id !== seg.id && (r.segment.tags[CAT.start] ?? []).some((id) => ends.includes(id)),
  )
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const m = Math.floor(seconds / 60)
  const s = seconds - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}
