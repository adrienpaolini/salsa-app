/** One selectable value, e.g. "Cross-body lead" in the Figures list. */
export interface Option {
  id: string
  name: string
}

/**
 * A list of values that one or more categories draw from.
 * "Positions" is shared by Starting position and Ending position, so the
 * app can match the end of one move with the start of another.
 */
export interface OptionSet {
  id: string
  name: string
  options: Option[]
}

export interface Category {
  id: string
  name: string
  optionSetId: string
  /** true: a segment can carry several values (e.g. styling + couple). */
  multi: boolean
  /** Built-in categories cannot be deleted (the app relies on them). */
  builtin?: boolean
}

/** A time range of a video showing one move (or the whole video). */
export interface Segment {
  id: string
  /** Seconds. */
  start: number
  /** Seconds; null means "until the end of the video". */
  end: number | null
  /** categoryId -> option ids */
  tags: Record<string, string[]>
  notes: string
}

export interface Video {
  id: string
  /** Where the bytes live: a Drive file id, or a local IndexedDB key. */
  fileId: string
  name: string
  mimeType: string
  size: number
  /** Seconds; 0 if unknown. */
  duration: number
  /** Small JPEG data URL. */
  thumbnail: string
  addedAt: string
  /** true if picked from existing Drive files (the app did not create it). */
  imported?: boolean
  segments: Segment[]
}

export interface Library {
  version: 1
  optionSets: OptionSet[]
  categories: Category[]
  videos: Video[]
  updatedAt: string
}

export const CAT = {
  figure: 'figure',
  start: 'start',
  end: 'end',
  type: 'type',
} as const
