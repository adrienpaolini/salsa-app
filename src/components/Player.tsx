import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { formatTime } from '../lib/library'

export interface PlayerHandle {
  getTime: () => number
  getDuration: () => number
  seek: (t: number) => void
}

interface Props {
  src: string
  /** The selected move's time range; the loop follows it unless A/B are set by hand. */
  range: { start: number; end: number | null } | null
  ref?: Ref<PlayerHandle>
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25]
const FRAME = 1 / 30

export function Player({ src, range, ref }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rate, setRate] = useState(() => Number(localStorage.getItem('salsa.rate') ?? 1))
  const [mirror, setMirror] = useState(() => localStorage.getItem('salsa.mirror') === '1')
  const [loopOn, setLoopOn] = useState(true)
  const [custom, setCustom] = useState<{ a: number; b: number | null } | null>(null)
  const [fullscreen, setFullscreen] = useState(false)

  const a = custom?.a ?? range?.start ?? 0
  const b = custom ? (custom.b ?? duration) : (range?.end ?? duration)
  const loopRef = useRef({ on: loopOn, a, b })
  loopRef.current = { on: loopOn, a, b }

  useImperativeHandle(ref, () => ({
    getTime: () => video.current?.currentTime ?? 0,
    getDuration: () => video.current?.duration || 0,
    seek: (t) => {
      if (video.current) video.current.currentTime = t
    },
  }))

  // A different move was selected: forget manual A/B and jump to its start.
  const rangeKey = range ? `${range.start}-${range.end}` : 'none'
  useEffect(() => {
    setCustom(null)
    const v = video.current
    if (v && range) v.currentTime = range.start
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey])

  useEffect(() => {
    const v = video.current
    if (!v) return
    v.playbackRate = rate
    v.defaultPlaybackRate = rate
    localStorage.setItem('salsa.rate', String(rate))
  }, [rate, src])

  useEffect(() => {
    localStorage.setItem('salsa.mirror', mirror ? '1' : '0')
  }, [mirror])

  // Keep the play head inside the loop, checked every frame while playing.
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      const v = video.current
      if (v) {
        const { on, a, b } = loopRef.current
        if (on && b > a && (v.currentTime >= b - 0.03 || v.ended)) {
          v.currentTime = a
          if (v.paused) void v.play()
        }
        setTime(v.currentTime)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  useEffect(() => {
    const on = () => setFullscreen(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const togglePlay = useCallback(() => {
    const v = video.current
    if (!v) return
    if (v.paused) {
      const { on, a, b } = loopRef.current
      if (on && b > a && (v.currentTime < a - 0.05 || v.currentTime >= b - 0.05)) v.currentTime = a
      void v.play()
    } else v.pause()
  }, [])

  const step = (dir: 1 | -1) => {
    const v = video.current
    if (!v) return
    v.pause()
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + dir * FRAME))
    setTime(v.currentTime)
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.current?.requestFullscreen?.().catch(() => {})
  }

  const pct = (t: number) => (duration ? `${(t / duration) * 100}%` : '0%')

  return (
    <div ref={box} className={`bg-black ${fullscreen ? 'flex h-full flex-col' : ''}`}>
      <div className={`relative flex items-center justify-center ${fullscreen ? 'min-h-0 flex-1' : ''}`} onClick={togglePlay}>
        <video
          ref={video}
          src={src}
          playsInline
          preload="auto"
          className={`w-full object-contain ${fullscreen ? 'h-full' : 'max-h-[50vh]'}`}
          style={mirror ? { transform: 'scaleX(-1)' } : undefined}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            v.playbackRate = rate
            if (Number.isFinite(v.duration)) {
              setDuration(v.duration)
              if (range) v.currentTime = range.start
            } else {
              // Some files (e.g. from messaging apps) only reveal their length after seeking to the end.
              v.currentTime = 1e9
            }
          }}
          onDurationChange={(e) => {
            const v = e.currentTarget
            if (Number.isFinite(v.duration) && v.duration > 0 && v.duration !== duration) {
              setDuration(v.duration)
              if (v.currentTime > v.duration - 0.05) v.currentTime = range?.start ?? 0
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => !playing && setTime(e.currentTarget.currentTime)}
          onSeeked={(e) => setTime(e.currentTarget.currentTime)}
        />
        {!playing && (
          <span className="pointer-events-none absolute flex h-16 w-16 items-center justify-center rounded-full bg-black/50 text-3xl">
            {'\u25B6\uFE0E'}
          </span>
        )}
        {rate !== 1 && <span className="absolute top-2 right-2 rounded bg-black/60 px-2 py-0.5 text-xs">{rate}×</span>}
      </div>

      <div className="space-y-2 bg-stone-950 px-3 pt-1 pb-3">
        {/* scrubber with loop region */}
        <div className="relative">
          {loopOn && b > a && (
            <div className="pointer-events-none absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent/60" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
          )}
          <input
            type="range"
            className="scrub relative"
            min={0}
            max={duration || 0}
            step={0.01}
            value={time}
            onChange={(e) => {
              const t = Number(e.target.value)
              if (video.current) video.current.currentTime = t
              setTime(t)
            }}
            aria-label="Position"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-stone-400 tabular-nums">
          <span>{formatTime(time)}</span>
          {loopOn && b > a && (
            <span className="text-rose-300">
              loop {formatTime(a)} – {formatTime(b)}
            </span>
          )}
          <span>{formatTime(duration)}</span>
        </div>

        <div className="flex items-center justify-between">
          <button className="btn-icon text-lg" onClick={() => video.current && (video.current.currentTime = a)} aria-label="Back to loop start">
            {'\u23EE\uFE0E'}
          </button>
          <button className="btn-icon text-sm font-semibold" onClick={() => step(-1)} aria-label="Previous frame">
            −1f
          </button>
          <button className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-xl text-black" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? '❚❚' : '\u25B6\uFE0E'}
          </button>
          <button className="btn-icon text-sm font-semibold" onClick={() => step(1)} aria-label="Next frame">
            +1f
          </button>
          <button className={`btn-icon text-lg ${mirror ? 'bg-accent/30' : ''}`} onClick={() => setMirror((m) => !m)} aria-label="Mirror" title="Mirror">
            ⇋
          </button>
          <button className="btn-icon text-lg" onClick={toggleFullscreen} aria-label="Full screen">
            {fullscreen ? '⤡' : '⤢'}
          </button>
        </div>

        <div className="flex gap-1.5">
          {SPEEDS.map((s) => (
            <button key={s} className={`chip flex-1 justify-center px-0 ${rate === s ? 'chip-on' : ''}`} onClick={() => setRate(s)}>
              {s}×
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          <button className={`chip flex-1 justify-center ${loopOn ? 'chip-on' : ''}`} onClick={() => setLoopOn((l) => !l)}>
            🔁 Loop
          </button>
          <button className="chip flex-1 justify-center" onClick={() => setCustom({ a: video.current?.currentTime ?? 0, b: custom?.b ?? range?.end ?? null })}>
            Set A
          </button>
          <button
            className="chip flex-1 justify-center"
            onClick={() => {
              const t = video.current?.currentTime ?? 0
              setCustom({ a: Math.min(custom?.a ?? range?.start ?? 0, t), b: t })
              setLoopOn(true)
            }}
          >
            Set B
          </button>
          <button className="chip flex-1 justify-center disabled:opacity-40" disabled={!custom} onClick={() => setCustom(null)}>
            Reset
          </button>
        </div>
      </div>
    </div>
  )
}
