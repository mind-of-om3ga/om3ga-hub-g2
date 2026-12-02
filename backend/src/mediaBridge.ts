import type { Request, Response } from 'express'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export type MediaTargetPref = 'auto' | 'linux' | 'mac'

export interface MediaStatus {
  source: 'linux' | 'mac' | 'none'
  player: string
  playing: boolean
  title: string
  artist: string
  volumePct: number | null
  muted: boolean
  targetPref: MediaTargetPref
  updatedAt: number
}

const DATA_DIR = join(homedir(), '.cc-g2')
const PREF_FILE = join(DATA_DIR, 'media-prefs.json')
const MAC_SSH = (process.env.MAC_MEDIA_SSH ?? process.env.MAC_SSH ?? '').trim()

function loadTargetPref(): MediaTargetPref {
  try {
    if (existsSync(PREF_FILE)) {
      const v = JSON.parse(readFileSync(PREF_FILE, 'utf8'))?.targetPref
      if (v === 'linux' || v === 'mac') return v
    }
  } catch {}
  return 'auto'
}

let targetPref: MediaTargetPref = loadTargetPref()

function saveTargetPref(v: MediaTargetPref): void {
  targetPref = v
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    writeFileSync(PREF_FILE, JSON.stringify({ targetPref: v }, null, 2), 'utf8')
  } catch {}
}

function userBusEnv(): NodeJS.ProcessEnv {
  const uid = typeof process.getuid === 'function' ? process.getuid() : 1001
  const runtime = process.env.XDG_RUNTIME_DIR || `/run/user/${uid}`
  const bus = process.env.DBUS_SESSION_BUS_ADDRESS || `unix:path=${runtime}/bus`
  return { ...process.env, XDG_RUNTIME_DIR: runtime, DBUS_SESSION_BUS_ADDRESS: bus }
}

const PY_MPRIS_STATUS = `
import json, gi
from gi.repository import Gio, GLib
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
res = bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames', None, GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, 1500, None)
names = [n for n in res.unpack()[0] if n.startswith('org.mpris.MediaPlayer2.')]
players = []
for n in names:
    try:
        p = bus.call_sync(n, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'GetAll', GLib.Variant('(s)', ('org.mpris.MediaPlayer2.Player',)), GLib.VariantType('(a{sv})'), Gio.DBusCallFlags.NONE, 1500, None).unpack()[0]
        st = str(p.get('PlaybackStatus', 'Stopped'))
        md = p.get('Metadata', {}) or {}
        title = str(md.get('xesam:title', '') or '').strip()
        art = md.get('xesam:artist', [])
        artist = ', '.join(str(x) for x in art) if isinstance(art, (list, tuple)) else str(art or '')
        short = n.replace('org.mpris.MediaPlayer2.', '').split('.')[0].capitalize()
        players.append({'bus': n, 'player': short, 'playing': st == 'Playing', 'status': st, 'title': title, 'artist': artist.strip()})
    except Exception:
        pass
players.sort(key=lambda x: (0 if x['playing'] else 1))
print(json.dumps(players[0] if players else None))
`

const PY_MPRIS_CMD = `
import sys, gi
from gi.repository import Gio, GLib
method = sys.argv[1]
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
res = bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames', None, GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, 1500, None)
names = [n for n in res.unpack()[0] if n.startswith('org.mpris.MediaPlayer2.')]
chosen = None
for n in names:
    try:
        p = bus.call_sync(n, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'Get', GLib.Variant('(ss)', ('org.mpris.MediaPlayer2.Player', 'PlaybackStatus')), GLib.VariantType('(v)'), Gio.DBusCallFlags.NONE, 1000, None).unpack()[0]
        if str(p) == 'Playing':
            chosen = n
            break
        if not chosen:
            chosen = n
    except Exception:
        pass
if chosen:
    bus.call_sync(chosen, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', method, None, None, Gio.DBusCallFlags.NONE, 1500, None)
    print('ok')
else:
    print('none')
`

function readLinuxVolume(): { volumePct: number | null; muted: boolean } {
  try {
    const r = spawnSync('/usr/bin/wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'], {
      encoding: 'utf8',
      env: userBusEnv(),
      timeout: 1500,
    })
    if (r.status === 0 && r.stdout) {
      const m = r.stdout.match(/Volume:\s*([0-9.]+)/)
      const muted = /MUTED/i.test(r.stdout)
      const pct = m ? Math.round(Number(m[1]) * 100) : null
      return { volumePct: pct, muted }
    }
  } catch {}
  return { volumePct: null, muted: false }
}

function readLinuxMpris(): { player: string; playing: boolean; title: string; artist: string } | null {
  try {
    const r = spawnSync('/usr/bin/python3', ['-c', PY_MPRIS_STATUS], {
      encoding: 'utf8',
      env: userBusEnv(),
      timeout: 2000,
    })
    if (r.status === 0 && r.stdout.trim()) {
      const parsed = JSON.parse(r.stdout.trim())
      if (parsed && typeof parsed === 'object') {
        return {
          player: String(parsed.player || 'Linux'),
          playing: Boolean(parsed.playing),
          title: String(parsed.title || ''),
          artist: String(parsed.artist || ''),
        }
      }
    }
  } catch {}
  return null
}

function readMacMedia(): { player: string; playing: boolean; title: string; artist: string; volumePct: number | null; muted: boolean } | null {
  if (!MAC_SSH) return null
  const osa = `
set outVol to output volume of (get volume settings)
set outMuted to output muted of (get volume settings)
if application "Spotify" is running then
  tell application "Spotify"
    set st to (player state as string)
    if st is "playing" or st is "paused" then
      return "Spotify||" & st & "||" & (name of current track) & "||" & (artist of current track) & "||" & outVol & "||" & outMuted
    end if
  end tell
end if
if application "Music" is running then
  tell application "Music"
    set st to (player state as string)
    if st is "playing" or st is "paused" then
      return "Music||" & st & "||" & (name of current track) & "||" & (artist of current track) & "||" & outVol & "||" & outMuted
    end if
  end tell
end if
return "Mac||stopped||||||" & outVol & "||" & outMuted
`.trim()
  try {
    const r = spawnSync(
      'ssh',
      ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=1', MAC_SSH, 'osascript', '-e', JSON.stringify(osa)],
      { encoding: 'utf8', timeout: 2200 },
    )
    if (r.status === 0 && r.stdout.trim()) {
      const [player, st, title, artist, volRaw, muteRaw] = r.stdout.trim().split('||')
      const vol = Number(volRaw)
      return {
        player: `Mac ${player || ''}`.trim(),
        playing: st === 'playing',
        title: (title || '').trim(),
        artist: (artist || '').trim(),
        volumePct: Number.isFinite(vol) ? Math.round(vol) : null,
        muted: muteRaw === 'true',
      }
    }
  } catch {}
  return null
}

export function getMediaStatusSnapshot(): MediaStatus {
  const vol = readLinuxVolume()
  if (targetPref !== 'mac') {
    const lnx = readLinuxMpris()
    if (lnx && (lnx.playing || lnx.title || targetPref === 'linux')) {
      return {
        source: 'linux',
        player: lnx.player,
        playing: lnx.playing,
        title: lnx.title || 'Ready',
        artist: lnx.artist,
        volumePct: vol.volumePct,
        muted: vol.muted,
        targetPref,
        updatedAt: Date.now(),
      }
    }
    if (targetPref === 'linux') {
      return {
        source: 'linux',
        player: 'Linux PC',
        playing: false,
        title: 'No active player on Linux',
        artist: '',
        volumePct: vol.volumePct,
        muted: vol.muted,
        targetPref,
        updatedAt: Date.now(),
      }
    }
  }

  const mac = readMacMedia()
  if (mac && (mac.title || targetPref === 'mac')) {
    return {
      source: 'mac',
      player: mac.player,
      playing: mac.playing,
      title: mac.title || 'No track playing on Mac',
      artist: mac.artist,
      volumePct: mac.volumePct,
      muted: mac.muted,
      targetPref,
      updatedAt: Date.now(),
    }
  }

  return {
    source: vol.volumePct != null ? 'linux' : 'none',
    player: 'Linux PC',
    playing: false,
    title: 'No active media stream',
    artist: 'Open Spotify, YouTube, or Music',
    volumePct: vol.volumePct,
    muted: vol.muted,
    targetPref,
    updatedAt: Date.now(),
  }
}

function controlMac(action: string): void {
  if (!MAC_SSH) return
  let script = ''
  if (action === 'play-pause') {
    script = 'if application "Spotify" is running then\ntell application "Spotify" to playpause\nelse if application "Music" is running then\ntell application "Music" to playpause\nend if'
  } else if (action === 'next') {
    script = 'if application "Spotify" is running then\ntell application "Spotify" to next track\nelse if application "Music" is running then\ntell application "Music" to next track\nend if'
  } else if (action === 'prev') {
    script = 'if application "Spotify" is running then\ntell application "Spotify" to previous track\nelse if application "Music" is running then\ntell application "Music" to previous track\nend if'
  } else if (action === 'vol-up') {
    script = 'set cur to output volume of (get volume settings)\nset volume output muted false\nset volume output volume (cur + 10)'
  } else if (action === 'vol-down') {
    script = 'set cur to output volume of (get volume settings)\nset volume output volume (cur - 10)'
  } else if (action === 'mute-toggle') {
    script = 'set m to output muted of (get volume settings)\nset volume output muted (not m)'
  }
  if (!script) return
  spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=1', MAC_SSH, 'osascript', '-e', JSON.stringify(script)], {
    encoding: 'utf8',
    timeout: 2200,
  })
}

export function mediaStatusHandler(_req: Request, res: Response): void {
  res.json({ ok: true, status: getMediaStatusSnapshot() })
}

export function mediaControlHandler(req: Request, res: Response): void {
  const action = String(req.body?.action ?? '').trim()
  if (action === 'set-target') {
    const t = String(req.body?.target ?? 'auto').trim()
    const next: MediaTargetPref = t === 'linux' || t === 'mac' ? t : 'auto'
    saveTargetPref(next)
    res.json({ ok: true, status: getMediaStatusSnapshot() })
    return
  }

  const snap = getMediaStatusSnapshot()
  const useMac = targetPref === 'mac' || (targetPref === 'auto' && snap.source === 'mac')

  if (useMac) {
    controlMac(action)
  } else {
    const env = userBusEnv()
    if (action === 'play-pause') {
      spawnSync('/usr/bin/python3', ['-c', PY_MPRIS_CMD, 'PlayPause'], { env, timeout: 1800 })
    } else if (action === 'next') {
      spawnSync('/usr/bin/python3', ['-c', PY_MPRIS_CMD, 'Next'], { env, timeout: 1800 })
    } else if (action === 'prev') {
      spawnSync('/usr/bin/python3', ['-c', PY_MPRIS_CMD, 'Previous'], { env, timeout: 1800 })
    } else if (action === 'vol-up') {
      spawnSync('/usr/bin/wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', '0'], { env, timeout: 1500 })
      spawnSync('/usr/bin/wpctl', ['set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', '10%+'], { env, timeout: 1500 })
    } else if (action === 'vol-down') {
      spawnSync('/usr/bin/wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '10%-'], { env, timeout: 1500 })
    } else if (action === 'mute-toggle') {
      spawnSync('/usr/bin/wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'], { env, timeout: 1500 })
    }
  }

  res.json({ ok: true, status: getMediaStatusSnapshot() })
}
