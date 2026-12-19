import { describe, expect, it } from 'vitest'
import {
  addCategory,
  addOption,
  addSegment,
  addVideo,
  allSegments,
  deleteCategory,
  deleteOption,
  emptyLibrary,
  filterSegments,
  followUps,
  newSegment,
  normalizeLibrary,
  optionsFor,
  setSegmentTags,
} from './library'
import { buildIndex } from './search'
import { CAT, type Library, type Video } from './types'

const video = (id: string): Video => ({
  id,
  fileId: 'f-' + id,
  name: 'clip ' + id,
  mimeType: 'video/mp4',
  size: 1,
  duration: 30,
  thumbnail: '',
  addedAt: new Date().toISOString(),
  segments: [{ ...newSegment(0, null), id: 's-' + id }],
})

const opt = (lib: Library, cat: string, name: string) => optionsFor(lib, cat).find((o) => o.name === name)!.id

/** Two clips: Enchufla (Closed -> Open) and Setenta (Open -> Closed). */
function sample() {
  let lib = emptyLibrary()
  lib = addVideo(lib, video('a'))
  lib = addVideo(lib, video('b'))
  lib = setSegmentTags(lib, 'a', 's-a', CAT.figure, [opt(lib, CAT.figure, 'Enchufla')])
  lib = setSegmentTags(lib, 'a', 's-a', CAT.start, [opt(lib, CAT.start, 'Closed')])
  lib = setSegmentTags(lib, 'a', 's-a', CAT.end, [opt(lib, CAT.end, 'Open (one hand)')])
  lib = setSegmentTags(lib, 'b', 's-b', CAT.figure, [opt(lib, CAT.figure, 'Setenta')])
  lib = setSegmentTags(lib, 'b', 's-b', CAT.start, [opt(lib, CAT.start, 'Open (one hand)')])
  lib = setSegmentTags(lib, 'b', 's-b', CAT.end, [opt(lib, CAT.end, 'Closed')])
  return lib
}

describe('library', () => {
  it('starting and ending position share one list of positions', () => {
    const lib = emptyLibrary()
    expect(optionsFor(lib, CAT.start)).toBe(optionsFor(lib, CAT.end))
  })

  it('addOption reuses an existing value with the same name', () => {
    const [lib1, a] = addOption(emptyLibrary(), 'figures', 'Sombrero')
    const [lib2, b] = addOption(lib1, 'figures', '  sombrero ')
    expect(b.id).toBe(a.id)
    expect(lib2).toBe(lib1)
  })

  it('filters by starting position', () => {
    const lib = sample()
    const res = filterSegments(allSegments(lib), { [CAT.start]: [opt(lib, CAT.start, 'Closed')] })
    expect(res.map((r) => r.segment.id)).toEqual(['s-a'])
  })

  it('combines filters across categories with AND, values within one with OR', () => {
    const lib = sample()
    const closed = opt(lib, CAT.start, 'Closed')
    const open = opt(lib, CAT.start, 'Open (one hand)')
    expect(filterSegments(allSegments(lib), { [CAT.start]: [closed, open] })).toHaveLength(2)
    expect(filterSegments(allSegments(lib), { [CAT.start]: [closed], [CAT.end]: [closed] })).toHaveLength(0)
  })

  it('suggests follow-up moves from the ending position', () => {
    const lib = sample()
    const a = lib.videos.find((v) => v.id === 'a')!.segments[0]
    expect(followUps(lib, a).map((r) => r.segment.id)).toEqual(['s-b'])
  })

  it('deleting a value removes it from tagged moves', () => {
    let lib = sample()
    const enchufla = opt(lib, CAT.figure, 'Enchufla')
    lib = deleteOption(lib, 'figures', enchufla)
    expect(lib.videos.find((v) => v.id === 'a')!.segments[0].tags[CAT.figure]).toEqual([])
  })

  it('custom categories can be added and deleted, built-ins cannot be deleted', () => {
    let lib = addCategory(emptyLibrary(), 'Level', false)
    const level = lib.categories.find((c) => c.name === 'Level')!
    expect(lib.optionSets.some((s) => s.id === level.optionSetId)).toBe(true)
    lib = deleteCategory(lib, level.id)
    expect(lib.categories.some((c) => c.id === level.id)).toBe(false)
    expect(lib.optionSets.some((s) => s.id === level.optionSetId)).toBe(false)
    expect(deleteCategory(lib, CAT.figure)).toBe(lib)
  })

  it('keeps segments sorted by start time', () => {
    let lib = addVideo(emptyLibrary(), video('a'))
    lib = addSegment(lib, 'a', newSegment(12, null))
    lib = addSegment(lib, 'a', newSegment(5, 12))
    expect(lib.videos[0].segments.map((s) => s.start)).toEqual([0, 5, 12])
  })

  it('normalizeLibrary repairs missing parts', () => {
    const lib = normalizeLibrary({ videos: [{ ...video('x'), segments: [{ id: 's', start: 0, end: null }] }] })
    expect(lib.categories.map((c) => c.id)).toEqual(expect.arrayContaining([CAT.figure, CAT.start, CAT.end, CAT.type]))
    expect(lib.videos[0].segments[0].tags).toEqual({})
    expect(normalizeLibrary(null).videos).toEqual([])
  })
})

describe('search', () => {
  it('finds a move by name, tolerating a typo and a prefix', () => {
    const search = buildIndex(sample())
    expect(search('enchufla').map((r) => r.segment.id)).toEqual(['s-a'])
    expect(search('enchula').map((r) => r.segment.id)).toContain('s-a')
    expect(search('set').map((r) => r.segment.id)).toEqual(['s-b'])
  })

  it('finds moves by position', () => {
    const search = buildIndex(sample())
    expect(search('closed').map((r) => r.segment.id).sort()).toEqual(['s-a', 's-b'])
  })
})
