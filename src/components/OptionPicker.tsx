import { useMemo, useState } from 'react'
import type { Option } from '../lib/types'
import { Sheet } from './Sheet'

interface Props {
  title: string
  options: Option[]
  selected: string[]
  multi: boolean
  onChange: (ids: string[]) => void
  /** If given, the user can create a new value from what they typed. */
  onCreate?: (name: string) => Option
  counts?: Map<string, number>
  onClose: () => void
}

/** Searchable list of values; tap to select, or create a new one. */
export function OptionPicker({ title, options, selected, multi, onChange, onCreate, counts, onClose }: Props) {
  const [text, setText] = useState('')
  const needle = text.trim().toLowerCase()
  const shown = useMemo(
    () => [...options].sort((a, b) => a.name.localeCompare(b.name)).filter((o) => o.name.toLowerCase().includes(needle)),
    [options, needle],
  )
  const exact = options.some((o) => o.name.toLowerCase() === needle)

  const toggle = (id: string) => {
    if (multi) onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
    else {
      onChange(selected.includes(id) ? [] : [id])
      onClose()
    }
  }

  const create = () => {
    if (!onCreate || !needle) return
    const o = onCreate(text.trim())
    setText('')
    toggle(o.id)
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <input
        className="input mb-3"
        placeholder={onCreate ? 'Search or type a new name…' : 'Search…'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (shown.length === 1 && !onCreate ? toggle(shown[0].id) : !exact && create())}
      />
      {onCreate && needle && !exact && (
        <button className="btn btn-primary mb-3 w-full" onClick={create}>
          + Create “{text.trim()}”
        </button>
      )}
      <ul className="divide-y divide-stone-800">
        {shown.map((o) => {
          const on = selected.includes(o.id)
          return (
            <li key={o.id}>
              <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => toggle(o.id)}>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center ${multi ? 'rounded-md' : 'rounded-full'} border ${on ? 'border-accent bg-accent text-white' : 'border-stone-600'}`}
                >
                  {on && '✓'}
                </span>
                <span className="flex-1">{o.name}</span>
                {counts && <span className="text-sm text-stone-500">{counts.get(o.id) ?? 0}</span>}
              </button>
            </li>
          )
        })}
        {!shown.length && !onCreate && <li className="py-3 text-stone-500">Nothing found</li>}
      </ul>
      {multi && (
        <button className="btn mt-3 w-full" onClick={onClose}>
          Done
        </button>
      )}
    </Sheet>
  )
}
