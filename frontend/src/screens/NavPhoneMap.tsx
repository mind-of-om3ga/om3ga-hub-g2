import { useEffect, useRef, useState } from 'react'
import { Badge, Button } from 'even-toolkit/web'
import {
  formatNavDistance,
  formatNavEta,
  formatNavRemainingShort,
  formatNavSpeed,
  recalculateActiveRoute,
  skipNavStep,
  stopDriveNavigation,
  toggleNavSimulation,
  type ActiveNavRoute,
} from '../driveNavClient'
import { getHubPrefs, subscribeHubConfig, updateHubPrefs } from '../hubConfig'

function projectLocalMeters(
  originLat: number,
  originLon: number,
  lat: number,
  lon: number,
  headingDeg: number
): { x: number; y: number } {
  const mPerDegLat = 111320
  const mPerDegLon = 111320 * Math.cos((originLat * Math.PI) / 180)
  const east = (lon - originLon) * mPerDegLon
  const north = (lat - originLat) * mPerDegLat
  const rad = (headingDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  // Rotate world into car heading-up coordinates (x = right, y = forward)
  return {
    x: east * cos - north * sin,
    y: east * sin + north * cos,
  }
}

export function NavPhoneMap({
  route,
  onMinimize,
}: {
  route: ActiveNavRoute
  onMinimize: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [, setTick] = useState(0)
  const [overviewZoom, setOverviewZoom] = useState(false)
  const [zoomFactor, setZoomFactor] = useState(1)

  useEffect(() => {
    return subscribeHubConfig(() => setTick((n) => n + 1))
  }, [])

  const prefs = getHubPrefs()
  const isVisual = prefs.navPhoneViewMode !== 'text'
  const curStep = route.steps[route.currentStepIndex] ?? route.steps[0]
  const nextStep = route.steps[route.currentStepIndex + 1]

  useEffect(() => {
    if (!isVisual) return
    const canvas = canvasRef.current
    if (!canvas) return
    const parent = canvas.parentElement
    if (!parent) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(280, parent.clientWidth)
    const height = Math.max(240, parent.clientHeight)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    // Background road radar grid
    ctx.fillStyle = '#090e14'
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)'
    ctx.lineWidth = 1
    const grid = 44
    for (let gx = (width / 2) % grid; gx < width; gx += grid) {
      ctx.beginPath()
      ctx.moveTo(gx, 0)
      ctx.lineTo(gx, height)
      ctx.stroke()
    }
    for (let gy = (height * 0.72) % grid; gy < height; gy += grid) {
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.lineTo(width, gy)
      ctx.stroke()
    }

    const posLat = route.currentLat ?? route.originLat
    const posLon = route.currentLon ?? route.originLon
    const heading = overviewZoom ? 0 : (route.headingDeg ?? 0)
    const coords = route.routeCoords.length > 0 ? route.routeCoords : [[posLat, posLon], [route.destLat, route.destLon]]

    const projected = coords.map(([la, lo]) => projectLocalMeters(posLat, posLon, la, lo, heading))

    // Compute dynamic scale: zoomed heading-up driving view vs full-route overview
    let pxPerMeter = 0.35
    let anchorX = width / 2
    let anchorY = height * 0.74

    if (overviewZoom) {
      let minX = 0, maxX = 0, minY = 0, maxY = 0
      for (const p of projected) {
        if (p.x < minX) minX = p.x
        if (p.x > maxX) maxX = p.x
        if (p.y < minY) minY = p.y
        if (p.y > maxY) maxY = p.y
      }
      const spanX = Math.max(120, maxX - minX)
      const spanY = Math.max(120, maxY - minY)
      pxPerMeter = Math.min((width * 0.78) / spanX, (height * 0.68) / spanY)
      anchorX = width / 2 - ((minX + maxX) / 2) * pxPerMeter
      anchorY = height * 0.54 + ((minY + maxY) / 2) * pxPerMeter
    } else {
      const lookAheadMeters = Math.max(260, Math.min(1800, route.distanceToNextMeters * 1.45))
      pxPerMeter = ((height * 0.56) / lookAheadMeters) * zoomFactor
      anchorX = width / 2
      anchorY = height * 0.75
    }

    const toScreen = (p: { x: number; y: number }) => ({
      sx: anchorX + p.x * pxPerMeter,
      sy: anchorY - p.y * pxPerMeter,
    })

    // Find closest polyline index to car to dim traveled segment
    let closestIdx = 0
    let bestD2 = Infinity
    for (let i = 0; i < projected.length; i++) {
      const p = projected[i]!
      const d2 = p.x * p.x + p.y * p.y
      if (d2 < bestD2) {
        bestD2 = d2
        closestIdx = i
      }
    }

    // Traveled route (dim slate)
    if (closestIdx > 0) {
      ctx.beginPath()
      for (let i = 0; i <= closestIdx; i++) {
        const { sx, sy } = toScreen(projected[i]!)
        if (i === 0) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      }
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)'
      ctx.lineWidth = 7
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
    }

    // Upcoming active route (glow + bright driving lane)
    if (closestIdx < projected.length - 1) {
      ctx.beginPath()
      for (let i = closestIdx; i < projected.length; i++) {
        const { sx, sy } = toScreen(projected[i]!)
        if (i === closestIdx) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)'
      ctx.lineWidth = 18
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()

      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 8
      ctx.stroke()

      ctx.strokeStyle = '#e0f2fe'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    // Upcoming maneuver / exit dots
    const upcomingSteps = route.steps.slice(route.currentStepIndex, route.currentStepIndex + 4)
    upcomingSteps.forEach((st, idx) => {
      const pt = toScreen(projectLocalMeters(posLat, posLon, st.lat, st.lon, heading))
      if (pt.sx < -40 || pt.sx > width + 40 || pt.sy < -40 || pt.sy > height + 40) return
      ctx.beginPath()
      ctx.arc(pt.sx, pt.sy, idx === 0 ? 10 : 6, 0, Math.PI * 2)
      ctx.fillStyle = idx === 0 ? '#22c55e' : '#f59e0b'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#090e14'
      ctx.stroke()

      if (idx === 0) {
        const label = `${st.glyph} ${st.cueShort}`
        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace'
        const tw = ctx.measureText(label).width + 14
        const bx = Math.max(10, Math.min(width - tw - 10, pt.sx - tw / 2))
        const by = Math.max(14, pt.sy - 32)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)'
        ctx.strokeStyle = '#22c55e'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(bx, by, tw, 22, 6)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = '#f8fafc'
        ctx.fillText(label, bx + 7, by + 15)
      }
    })

    // Destination pin
    const destPt = toScreen(projectLocalMeters(posLat, posLon, route.destLat, route.destLon, heading))
    if (destPt.sx >= -20 && destPt.sx <= width + 20 && destPt.sy >= -20 && destPt.sy <= height + 20) {
      ctx.beginPath()
      ctx.arc(destPt.sx, destPt.sy, 8, 0, Math.PI * 2)
      ctx.fillStyle = '#ef4444'
      ctx.fill()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
    }

    // Live vehicle chevron
    const car = toScreen({ x: 0, y: 0 })
    ctx.save()
    ctx.translate(car.sx, car.sy)
    if (overviewZoom) {
      ctx.rotate(((route.headingDeg ?? 0) * Math.PI) / 180)
    }
    ctx.beginPath()
    ctx.arc(0, 0, 18, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(34, 197, 94, 0.22)'
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(0, -13)
    ctx.lineTo(10, 10)
    ctx.lineTo(0, 5)
    ctx.lineTo(-10, 10)
    ctx.closePath()
    ctx.fillStyle = '#22c55e'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.restore()
  }, [isVisual, overviewZoom, zoomFactor, route])

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-neutral-950 text-white">
      {/* Top Bar: Minimize + Visual/Turn-by-Turn Switch */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-white/20 bg-neutral-900/95 shrink-0">
        <button
          type="button"
          onClick={onMinimize}
          className="rounded-lg border border-slate-400/70 bg-slate-700 px-3 py-1.5 text-sm font-semibold text-white active:bg-slate-600"
        >
          ‹ Controls
        </button>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              updateHubPrefs({ navPhoneViewMode: isVisual ? 'text' : 'visual' })
            }
          >
            {isVisual ? 'Turn-by-turn only' : 'Visual directions'}
          </Button>
          {isVisual && (
            <button
              type="button"
              onClick={() => setOverviewZoom((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-sm font-semibold active:opacity-80 ${
                overviewZoom
                  ? 'border-emerald-300 bg-emerald-500 text-neutral-950'
                  : 'border-slate-400/70 bg-slate-700 text-white'
              }`}
            >
              {overviewZoom ? 'Follow' : 'Full route'}
            </button>
          )}
        </div>
      </div>

      {/* Next Action Banner */}
      {curStep && (
        <div className="px-4 py-3 bg-emerald-950/90 border-b border-emerald-500/35 shrink-0 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-lg font-bold tracking-tight">
              {route.arrived
                ? `◎ Arrived at ${route.destinationLabel}`
                : `${curStep.glyph} ${curStep.cueShort} ${
                    route.distanceToNextMeters <= 45
                      ? '— TURN NOW'
                      : `in ${formatNavDistance(route.distanceToNextMeters)}`
                  }`}
            </div>
            <Badge>{route.simulating ? '▶ SIM' : '● LIVE'}</Badge>
          </div>
          {!route.arrived && (
            <div className="text-sm text-emerald-100/90 truncate">
              onto <span className="font-semibold">{curStep.roadName}</span>
            </div>
          )}
          {!route.arrived && nextStep && (
            <div className="text-xs text-emerald-200/75 font-mono truncate">
              Then: {nextStep.glyph} {nextStep.cueShort} · {nextStep.roadName}
            </div>
          )}
        </div>
      )}

      {/* Main 100% Viewport Body: Live Visual Route Map OR Clean Turn-by-Turn List */}
      {isVisual ? (
        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          <canvas ref={canvasRef} className="block w-full h-full" />
          <div className="absolute right-3 bottom-14 z-10 flex flex-col gap-2">
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => {
                setOverviewZoom(false)
                setZoomFactor((z) => Math.min(5, Number((z * 1.45).toFixed(3))))
              }}
              className="w-11 h-11 rounded-full bg-slate-100 border-2 border-sky-300 text-neutral-950 text-2xl font-bold shadow-lg active:bg-white flex items-center justify-center"
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => {
                setOverviewZoom(false)
                setZoomFactor((z) => Math.max(0.04, Number((z / 1.45).toFixed(3))))
              }}
              className="w-11 h-11 rounded-full bg-slate-100 border-2 border-sky-300 text-neutral-950 text-2xl font-bold shadow-lg active:bg-white flex items-center justify-center"
            >
              −
            </button>
            <div className="w-11 h-9 flex items-center justify-center">
              {zoomFactor !== 1 && !overviewZoom && (
                <button
                  type="button"
                  aria-label="Reset zoom"
                  onClick={() => setZoomFactor(1)}
                  className="w-11 h-8 rounded-full bg-emerald-400 border-2 border-emerald-100 text-neutral-950 text-xs font-mono font-bold shadow-lg active:bg-emerald-300 flex items-center justify-center"
                >
                  1×
                </button>
              )}
            </div>
          </div>
          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
            <button
              type="button"
              onClick={() => updateHubPrefs({ navGlassesVisual: !prefs.navGlassesVisual })}
              className="pointer-events-auto rounded-full bg-slate-800/95 border border-emerald-400/80 px-3 py-1 text-xs font-mono font-semibold text-emerald-100 shadow active:bg-slate-700"
            >
              G2: {prefs.navGlassesVisual ? 'Next Turn + Visual' : 'Clean 3-Turn Text'}
            </button>
            <div className="rounded-full bg-slate-900/90 border border-white/35 px-3 py-1 text-xs font-mono text-white truncate max-w-[52%]">
              → {route.destinationLabel}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2 bg-neutral-950">
          {route.steps.slice(route.currentStepIndex).map((st, idx) => (
            <div
              key={`${route.currentStepIndex + idx}-${st.roadName}`}
              className={`rounded-lg border px-3.5 py-3 flex items-center justify-between gap-3 ${
                idx === 0
                  ? 'border-emerald-500/50 bg-emerald-950/40 text-white'
                  : 'border-white/10 bg-neutral-900/70 text-white/85'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-bold">
                  {st.glyph} {st.cueShort}
                </div>
                <div className="text-xs text-white/75 truncate">{st.roadName}</div>
              </div>
              <div className="text-xs font-mono font-semibold shrink-0 text-emerald-300">
                {idx === 0
                  ? formatNavDistance(route.distanceToNextMeters)
                  : formatNavDistance(st.distanceMeters)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bottom Telemetry & Controls */}
      <div className="px-3 py-3 border-t border-white/20 bg-neutral-900 space-y-2 shrink-0">
        <div className="flex items-center justify-between text-xs font-mono text-white/90 px-1">
          <span>{formatNavSpeed(route.speedMps)}</span>
          <span>{formatNavRemainingShort(route.remainingMeters)} left</span>
          <span>ETA {formatNavEta(route.remainingSec)}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => toggleNavSimulation()}
            className={`rounded-lg border py-2 px-1 text-sm font-semibold active:opacity-80 ${
              route.simulating
                ? 'border-emerald-300 bg-emerald-500 text-neutral-950'
                : 'border-slate-400/70 bg-slate-700 text-white'
            }`}
          >
            {route.simulating ? '⏸ Sim' : '▶ Sim'}
          </button>
          <button
            type="button"
            onClick={() => skipNavStep(1)}
            className="rounded-lg border border-slate-400/70 bg-slate-700 py-2 px-1 text-sm font-semibold text-white active:bg-slate-600"
          >
            Next »
          </button>
          <button
            type="button"
            onClick={() => void recalculateActiveRoute()}
            className="rounded-lg border border-slate-400/70 bg-slate-700 py-2 px-1 text-sm font-semibold text-white active:bg-slate-600"
          >
            ↻ Route
          </button>
          <button
            type="button"
            onClick={() => stopDriveNavigation()}
            className="rounded-lg border border-red-400/80 bg-red-600/80 py-2 px-1 text-sm font-bold text-white active:bg-red-500"
          >
            ■ End
          </button>
        </div>
      </div>
    </div>
  )
}
