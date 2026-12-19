import MiniSearch from 'minisearch'
import { allSegments, tagNames, type SegmentRef } from './library'
import { CAT, type Library } from './types'

interface Doc {
  id: string
  figure: string
  positions: string
  tags: string
  notes: string
  video: string
}

/** Builds an in-memory, typo-tolerant index over every segment. */
export function buildIndex(lib: Library) {
  const refs = allSegments(lib)
  const byId = new Map(refs.map((r) => [r.segment.id, r]))
  const index = new MiniSearch<Doc>({
    fields: ['figure', 'positions', 'tags', 'notes', 'video'],
    storeFields: [],
    searchOptions: { boost: { figure: 3, positions: 1.5 }, prefix: true, fuzzy: 0.2, combineWith: 'AND' },
  })
  index.addAll(
    refs.map(({ video, segment }) => ({
      id: segment.id,
      figure: tagNames(lib, segment, CAT.figure).join(' '),
      positions: [...tagNames(lib, segment, CAT.start), ...tagNames(lib, segment, CAT.end)].join(' '),
      tags: lib.categories
        .filter((c) => c.id !== CAT.figure && c.id !== CAT.start && c.id !== CAT.end)
        .flatMap((c) => tagNames(lib, segment, c.id))
        .join(' '),
      notes: segment.notes,
      video: video.name,
    })),
  )
  return (query: string): SegmentRef[] =>
    index
      .search(query)
      .map((r) => byId.get(r.id as string))
      .filter((r): r is SegmentRef => !!r)
}
