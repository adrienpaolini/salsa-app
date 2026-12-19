import { useEffect, useRef, useState } from 'react'
import { ConnectBanner, Header, SyncBadge } from '../components/common'
import { Sheet } from '../components/Sheet'
import { addCategory, addOption, countOptionUses, deleteCategory, deleteOption, getOptionSet, renameOption, updateCategory } from '../lib/library'
import { formatBytes } from '../lib/media'
import type { Category } from '../lib/types'
import { goBack } from '../router'
import { backend, videoCache } from '../storage/backend'
import { clearToken, hasValidToken } from '../storage/google'
import { useStore } from '../state/store'

export function SettingsPage() {
  const { lib, update, replaceLibrary, connect } = useStore()
  const [editing, setEditing] = useState<Category | null>(null)
  const [cacheSize, setCacheSize] = useState<number | null>(null)
  const [quota, setQuota] = useState<string>('')
  const fileInput = useRef<HTMLInputElement>(null)

  const refreshStorage = () => {
    void videoCache.size().then(setCacheSize)
    void navigator.storage?.estimate?.().then((e) => e.quota && setQuota(`${formatBytes(e.usage ?? 0)} used of ${formatBytes(e.quota)} available to the app`))
  }
  useEffect(() => {
    refreshStorage()
  }, [])

  const newCategory = () => {
    const name = prompt('Name of the new category (e.g. Level, Teacher, Style)')?.trim()
    if (!name) return
    const multi = confirm('Can a move have several values in this category?\n\nOK = several values, Cancel = only one')
    update((l) => addCategory(l, name, multi))
  }

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(lib, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `salsa-library-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const importBackup = async (file: File) => {
    try {
      const data = JSON.parse(await file.text())
      if (!data || !Array.isArray(data.videos)) throw new Error('This is not a Salsa Moves backup file.')
      if (!confirm(`Replace your current tags with this backup (${data.videos.length} videos)?`)) return
      replaceLibrary(data)
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e))
    }
  }

  const editingSet = editing ? getOptionSet(lib, editing.optionSetId) : undefined
  const editingCat = editing ? lib.categories.find((c) => c.id === editing.id) : undefined

  return (
    <div className="pb-safe">
      <Header
        title="Settings"
        left={
          <button className="btn-icon text-xl" onClick={goBack} aria-label="Back">
            ←
          </button>
        }
      />
      <ConnectBanner />

      <Section title="Categories">
        <p className="mb-2 text-sm text-stone-400">Tap a category to rename, add or remove its values. Starting and ending position share the same list of positions.</p>
        <ul className="divide-y divide-stone-800 rounded-xl bg-stone-800/50">
          {lib.categories.map((c) => (
            <li key={c.id}>
              <button className="flex w-full items-center justify-between px-3 py-3 text-left" onClick={() => setEditing(c)}>
                <span>
                  {c.name}
                  <span className="ml-2 text-xs text-stone-500">{c.multi ? 'several values' : 'one value'}</span>
                </span>
                <span className="text-sm text-stone-500">{getOptionSet(lib, c.optionSetId)?.options.length ?? 0} ›</span>
              </button>
            </li>
          ))}
        </ul>
        <button className="btn mt-2 w-full" onClick={newCategory}>
          + New category
        </button>
      </Section>

      <Section title="Storage">
        <p className="text-sm text-stone-400">
          {backend.kind === 'drive' ? (
            <>
              Videos and tags are saved in your Google Drive. <SyncBadge />
            </>
          ) : (
            'Local mode: everything is stored in this browser on this device only. Export a backup from time to time.'
          )}
        </p>
        <p className="mt-2 text-sm text-stone-400">
          {backend.kind === 'drive' ? 'Videos kept on this phone for instant replay: ' : 'Cached videos: '}
          {cacheSize === null ? '…' : formatBytes(cacheSize)}
        </p>
        {quota && <p className="text-xs text-stone-500">{quota}</p>}
        {backend.kind === 'drive' && (
          <button
            className="btn mt-2"
            onClick={async () => {
              if (!confirm('Free up space on this phone? Videos will download again from Drive when you watch them.')) return
              await videoCache.clear()
              refreshStorage()
            }}
          >
            Clear phone cache
          </button>
        )}
      </Section>

      <Section title="Backup of your tags">
        <p className="mb-2 text-sm text-stone-400">A file with all your categories, moves and notes (not the videos themselves).</p>
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={exportBackup}>
            ⬇ Export
          </button>
          <button className="btn flex-1" onClick={() => fileInput.current?.click()}>
            ⬆ Import
          </button>
        </div>
        <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void importBackup(e.target.files[0])} />
      </Section>

      {backend.kind === 'drive' && (
        <Section title="Google account">
          {hasValidToken() ? (
            <button
              className="btn"
              onClick={() => {
                clearToken()
                location.reload()
              }}
            >
              Disconnect from Google Drive
            </button>
          ) : (
            <button className="btn btn-primary" onClick={() => void connect()}>
              Connect Google Drive
            </button>
          )}
        </Section>
      )}

      <p className="px-4 pb-6 text-center text-xs text-stone-600">Salsa Moves v{__APP_VERSION__}</p>

      {editingCat && editingSet && (
        <Sheet title={editingCat.name} onClose={() => setEditing(null)}>
          <div className="mb-4 flex flex-wrap gap-2">
            <button
              className="btn"
              onClick={() => {
                const name = prompt('Category name', editingCat.name)?.trim()
                if (name) update((l) => updateCategory(l, editingCat.id, { name }))
              }}
            >
              Rename
            </button>
            <button className="btn" onClick={() => update((l) => updateCategory(l, editingCat.id, { multi: !editingCat.multi }))}>
              {editingCat.multi ? 'Allow only one value' : 'Allow several values'}
            </button>
            {!editingCat.builtin && (
              <button
                className="btn text-red-300"
                onClick={() => {
                  if (!confirm(`Delete the category “${editingCat.name}” and remove it from all moves?`)) return
                  update((l) => deleteCategory(l, editingCat.id))
                  setEditing(null)
                }}
              >
                Delete category
              </button>
            )}
          </div>
          <button
            className="btn btn-primary mb-3 w-full"
            onClick={() => {
              const name = prompt(`New value for ${editingCat.name}`)?.trim()
              if (name) update((l) => addOption(l, editingSet.id, name)[0])
            }}
          >
            + Add value
          </button>
          <ul className="divide-y divide-stone-800">
            {editingSet.options.map((o) => {
              const uses = countOptionUses(lib, o.id)
              return (
                <li key={o.id} className="flex items-center gap-2 py-2.5">
                  <span className="flex-1">{o.name}</span>
                  <span className="text-xs text-stone-500">{uses} move{uses === 1 ? '' : 's'}</span>
                  <button
                    className="btn-icon"
                    aria-label={`Rename ${o.name}`}
                    onClick={() => {
                      const name = prompt('Rename', o.name)?.trim()
                      if (name) update((l) => renameOption(l, editingSet.id, o.id, name))
                    }}
                  >
                    ✎
                  </button>
                  <button
                    className="btn-icon text-red-300"
                    aria-label={`Delete ${o.name}`}
                    onClick={() => {
                      if (uses && !confirm(`“${o.name}” is used by ${uses} move(s). Delete it anyway?`)) return
                      update((l) => deleteOption(l, editingSet.id, o.id))
                    }}
                  >
                    🗑
                  </button>
                </li>
              )
            })}
          </ul>
        </Sheet>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-stone-800 px-4 py-4">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  )
}
