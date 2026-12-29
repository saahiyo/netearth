import { LAND, ZONES } from './data.js'

const $ = (id) => document.getElementById(id)
const still = matchMedia('(prefers-reduced-motion: reduce)')
document.documentElement.classList.add('js')

const bar = document.querySelector('.bar')
const menuToggle = bar.querySelector('.menu-toggle')
function setMenu(open) {
  bar.classList.toggle('menu-open', open)
  for (const element of document.querySelectorAll('.skip, .bar .brand, main, footer')) element.inert = open
  menuToggle.setAttribute('aria-expanded', String(open))
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation')
}
menuToggle.addEventListener('click', () => setMenu(!bar.classList.contains('menu-open')))
document.addEventListener('click', event => {
  if (bar.classList.contains('menu-open') && (!bar.contains(event.target) || event.target.closest('a'))) setMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && bar.classList.contains('menu-open')) {
    setMenu(false)
    menuToggle.focus()
  }
})
bar.addEventListener('focusout', event => {
  if (bar.classList.contains('menu-open') && event.relatedTarget && !bar.contains(event.relatedTarget)) setMenu(false)
})
matchMedia('(max-width: 860px)').addEventListener('change', () => setMenu(false))
const hero = $('top')
const privacy = $('privacy')
function syncBar() {
  const height = bar.offsetHeight
  const surface = scrollY < height ? 'top'
    : privacy.getBoundingClientRect().top <= height / 2 ? 'light' : 'glass'
  const remaining = hero.getBoundingClientRect().bottom
  // Change the ink only on the near-white tail, leaving the blue backdrop intact.
  const paleStart = hero.offsetHeight * (bar.clientWidth <= 560 ? .42 : .26)
  bar.classList.toggle('over-pale-blue', remaining > height / 2 && remaining < paleStart)
  if (bar.dataset.surface !== surface) bar.dataset.surface = surface
}
syncBar()
window.addEventListener('scroll', syncBar, { passive: true })
window.addEventListener('pageshow', syncBar)
new ResizeObserver(syncBar).observe(document.body)

// Where the arcs start: the visitor's time zone, read in the browser, as the app does.
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const home = ZONES[zone] ?? [-9, 39]
const renamed = { Calcutta: 'Kolkata', Saigon: 'Ho Chi Minh City', Katmandu: 'Kathmandu', Rangoon: 'Yangon' }
const city = renamed[zone.split('/').pop()] ?? zone.split('/').pop().replaceAll('_', ' ')
const origin = ZONES[zone] ? city : 'a sample city'
if (ZONES[zone]) {
  $('zone').textContent = `NetEarth doesn’t ask a service where you are. It starts the arcs from your time zone’s main city. This page does the same: your browser is set to ${city} time, so the globe above starts there.`
}

const CITIES = [
  ['Singapore', 'Singapore', 104, 1], ['Frankfurt', 'Germany', 9, 50], ['São Paulo', 'Brazil', -47, -24], ['Ashburn', 'United States', -77, 39], ['Tokyo', 'Japan', 140, 36],
  ['Cape Town', 'South Africa', 18, -34], ['Mumbai', 'India', 73, 19], ['Sydney', 'Australia', 151, -34], ['Dublin', 'Ireland', -6, 53], ['Los Angeles', 'United States', -118, 34], ['Nairobi', 'Kenya', 37, -1],
].filter(([, , lon, lat]) => Math.hypot(lon - home[0], lat - home[1]) > 8)

const RAD = Math.PI / 180
const unit = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)]
const land = []
for (let i = 0; i < LAND.length; i += 2) land.push(unit(LAND[i] / 10, LAND[i + 1] / 10))

function route(a, b) {
  const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
  return Array.from({ length: 49 }, (_, i) => {
    const t = i / 48
    const u = Math.sin(angle * (1 - t)) / Math.sin(angle)
    const v = Math.sin(angle * t) / Math.sin(angle)
    const h = 1 + 0.16 * angle * 4 * t * (1 - t) / 1.6
    return [0, 1, 2].map((k) => (a[k] * u + b[k] * v) * h)
  })
}
const start = unit(...home)
const arcs = CITIES.map(([name, country, lon, lat], i) => ({ name, country, end: unit(lon, lat), path: route(start, unit(lon, lat)), born: 400 + i * 260 }))

function visible(p) {
  const angle = lon * RAD, tilt = lat * RAD
  return (p[0] * Math.cos(angle) + p[1] * Math.sin(angle)) * Math.cos(tilt) + p[2] * Math.sin(tilt) > 0
}

function hitTest(x, y, width) {
  const r = width * .4, c = width / 2
  const sa = Math.sin(lon * RAD), ca = Math.cos(lon * RAD)
  const sb = Math.sin(lat * RAD), cb = Math.cos(lat * RAD)
  let nearest = null, distance = 23
  for (const a of arcs) {
    const p = a.end, f = p[0] * ca + p[1] * sa
    const depth = f * cb + p[2] * sb
    const d = Math.hypot(c + r * (p[1] * ca - p[0] * sa) - x, c - r * (p[2] * cb - f * sb) - y)
    if (depth > 0 && d < distance) { nearest = a; distance = d }
  }
  return nearest
}

const canvas = $('globe')
const g = canvas.getContext('2d')
const label = $('place')
let size = 0
let lon = home[0] + 6
let lat = Math.max(-35, Math.min(35, home[1] * 0.8))
let spin = 0
let tilt = 0
let held = null
let mouse = null
let seen = false
let selected = arcs.find((a) => visible(a.end)) ?? null
let nearby = null
let revealAt = null
let step = 'app'
const storySteps = [...document.querySelectorAll('[data-story]')]
const storyDetail = $('story-detail')
function setStep(next) {
  step = next
  if (next === 'place' && (!selected || !visible(selected.end))) selected = arcs.find((a) => visible(a.end)) ?? null
  canvas.setAttribute('aria-description', next === 'place' && selected ? `Highlighted example route to ${selected.name}, ${selected.country}` : '')
  for (const button of storySteps) button.setAttribute('aria-pressed', button.dataset.story === next)
  if (next === 'app') storyDetail.textContent = `Imagine a browser opening a connection from ${origin}. This is an example, not a scan of your apps.`
  if (next === 'place') {
    const destination = selected ?? arcs.find((a) => visible(a.end))
    storyDetail.textContent = destination
      ? `Its example endpoint is in ${destination.name}, ${destination.country}. The line joins locations; it does not trace the path data takes.`
      : 'Turn the globe to find an example destination.'
  }
  if (next === 'local') storyDetail.textContent = 'In the desktop app, geolocation and connection history stay on your device. This preview uses example routes only.'
  wake()
}
for (const button of storySteps) button.addEventListener('click', () => setStep(button.dataset.story))
const stars = Array.from({ length: 130 }, (_, i) => {
  const x = ((i * 16807 + 743) % 997) / 997
  const y = ((i * 48271 + 311) % 991) / 991
  return [x, y, i % 4, i % 17 === 0]
})
function select(a) {
  selected = a
  setStep(a ? 'place' : 'app')
}
let frame = 0
let last = 0

function resize() {
  const ratio = Math.min(devicePixelRatio, 2)
  size = canvas.clientWidth
  canvas.width = canvas.height = Math.round(size * ratio)
  g.setTransform(ratio, 0, 0, ratio, 0, 0)
  wake()
}

function draw(now) {
  const r = size * 0.4
  const c = size / 2
  const [sa, ca, sb, cb] = [Math.sin(lon * RAD), Math.cos(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const see = (p) => {
    const f = p[0] * ca + p[1] * sa
    return [c + r * (p[1] * ca - p[0] * sa), c - r * (p[2] * cb - f * sb), f * cb + p[2] * sb]
  }
  g.clearRect(0, 0, size, size)
  for (const [x, y, depth, bright] of stars) {
    const shift = still.matches ? 0 : Math.sin(lon * RAD) * (depth + 1) * 4
    const px = x * size + shift
    const py = y * size + (still.matches ? 0 : lat * (depth + 1) * .025)
    g.fillStyle = bright ? 'rgb(134 194 255 / .7)' : `rgb(189 216 255 / ${.12 + depth * .07})`
    g.beginPath()
    g.arc(px, py, bright ? 1.5 : .55, 0, 7)
    g.fill()
  }
  const glow = g.createRadialGradient(c, c, r * 0.85, c, c, r * 1.28)
  glow.addColorStop(0, 'rgb(34 119 255 / .3)')
  glow.addColorStop(1, 'rgb(34 119 255 / 0)')
  g.fillStyle = glow
  g.fillRect(0, 0, size, size)
  g.fillStyle = '#0b101d'
  g.strokeStyle = 'rgb(102 190 255 / .92)'
  g.lineWidth = 1
  g.beginPath()
  g.arc(c, c, r, 0, 7)
  g.fill()
  g.stroke()

  // Three passes, brighter toward the viewer, so the colour changes only three times.
  const dots = [[], [], []]
  for (const p of land) {
    const q = see(p)
    if (q[2] > 0.03) dots[q[2] > 0.66 ? 2 : q[2] > 0.33 ? 1 : 0].push(q)
  }
  const d = Math.max(1.3, r / 210)
  dots.forEach((set, i) => {
    g.fillStyle = `rgb(148 163 184 / ${[0.35, 0.62, 0.92][i]})`
    for (const q of set) g.fillRect(q[0] - d / 2, q[1] - d / 2, d, d)
  })

  let near = null
  const focus = step === 'place' && selected && see(selected.end)[2] > 0
  for (const a of arcs) {
    const age = still.matches ? 1e9 : (revealAt === null ? -1 : now - revealAt - a.born)
    if (age < 0) continue
    const grown = 1 - Math.pow(1 - Math.min(1, age / 1100), 3)
    const pulse = still.matches ? -1 : (age / 2600) % 1.6
    const pts = a.path.map(see)
    const hot = mouse && Math.hypot(...see(a.end).slice(0, 2).map((v, k) => v - mouse[k])) < 18 && see(a.end)[2] > 0
    if (hot) near = a
    g.lineWidth = hot || (focus && selected === a) ? 2.2 : 1.2
    for (let i = 1; i < pts.length; i++) {
      const t = i / 48
      if (t > grown) break
      const [p, q] = [pts[i - 1], pts[i]]
      if (p[2] < 0 && q[2] < 0) continue
      const lit = Math.max(0, 1 - Math.abs(t - pulse) * 9)
      g.strokeStyle = `rgb(81 165 255 / ${hot || (focus && selected === a) ? .98 : focus ? .12 : .25 + .44 * lit})`
      g.beginPath()
      g.moveTo(p[0], p[1])
      g.lineTo(q[0], q[1])
      g.stroke()
    }
    const e = see(a.end)
    if (e[2] > 0 && grown > 0.98) {
      const ring = Math.min(1, (age - 700) / 1200)
      if (ring < 1) { g.strokeStyle = `rgb(245 185 66 / ${1 - ring})`; g.beginPath(); g.arc(e[0], e[1], 4 + 18 * ring, 0, 7); g.stroke() }
      g.fillStyle = ring < 1 ? '#ff9f45' : '#7bbdff'
      g.beginPath()
      g.arc(e[0], e[1], hot ? 5.5 : 3.6, 0, 7)
      g.fill()
    }
  }
  const h = see(start)
  if (h[2] > 0) {
    g.fillStyle = step === 'app' ? 'rgb(96 165 250 / .45)' : 'rgb(96 165 250 / .22)'
    g.beginPath(); g.arc(h[0], h[1], step === 'app' ? 17 : 11, 0, 7); g.fill()
    g.fillStyle = '#60a5fa'
    g.beginPath(); g.arc(h[0], h[1], 4.5, 0, 7); g.fill()
  }
  nearby = near
  label.hidden = !near || !!held
  if (near) {
    const e = see(near.end)
    label.textContent = near.name
    label.style.transform = `translate(${e[0] + 12}px, ${e[1] - 34}px)`
  }
}

function tick(now) {
  frame = 0
  const dt = Math.min(50, now - last)
  last = now
  if (!held && !still.matches) {
    lon += (spin + (mouse ? 0 : 0.0032)) * dt
    lat = Math.max(-70, Math.min(70, lat + tilt * dt))
    spin *= Math.pow(0.996, dt)
    tilt *= Math.pow(0.996, dt)
  }
  draw(now)
  if (seen && !still.matches) wake()
}
function wake() { if (!frame) frame = requestAnimationFrame(tick) }

const at = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = at(e)
  held = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false, target: hitTest(x, y, size) }
  spin = tilt = 0
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') mouse = at(e)
  if (held) {
    const k = 0.32 * 450 / size
    const [dx, dy, dt] = [e.clientX - held.x, e.clientY - held.y, Math.max(1, e.timeStamp - held.t)]
    lon -= dx * k
    lat = Math.max(-70, Math.min(70, lat + dy * k))
    spin = Math.max(-0.4, Math.min(0.4, -dx * k / dt))
    tilt = Math.max(-0.2, Math.min(0.2, dy * k / dt))
    held = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: held.moved || Math.abs(dx) + Math.abs(dy) > 3, target: held.target }
  }
  wake()
})
const drop = (e) => { if (held && !held.moved && held.target) select(held.target); if (held && e.timeStamp - held.t > 60) spin = tilt = 0; held = null; wake() }
canvas.addEventListener('pointerup', drop)
canvas.addEventListener('pointercancel', drop)
canvas.addEventListener('pointerleave', () => { mouse = null; wake() })
canvas.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key]
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    const target = nearby && visible(nearby.end) ? nearby : arcs.find((a) => visible(a.end))
    if (target) select(target)
    return
  }
  if (e.key === 'Escape' && step === 'place') { e.preventDefault(); select(null); return }
  if (!step) return
  e.preventDefault()
  lon += step[0]
  lat = Math.max(-70, Math.min(70, lat + step[1]))
  wake()
})
new ResizeObserver(resize).observe(canvas)
new IntersectionObserver(([e]) => {
  seen = e.isIntersecting
  if (seen) {
    if (revealAt === null) {
      revealAt = performance.now()
      $('app').classList.add('in-view')
    }
    wake()
  }
}, { threshold: 0.12 }).observe($('app'))
setStep('app')
still.addEventListener('change', wake)

// Tour: a ring on wide screens, a close-up on narrow ones.
const points = [...document.querySelectorAll('.points button')]
const shot = $('shot')
const narrow = matchMedia('(max-width: 860px)')
function show(b) {
  for (const p of points) p.setAttribute('aria-pressed', p === b)
  const [x, y, w, h] = b.dataset.box.split(' ').map(Number)
  Object.assign($('ring').style, { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` })
  const img = shot.firstElementChild
  if (!narrow.matches) { img.style.transform = ''; return }
  const [W, H] = [shot.clientWidth, shot.clientHeight]
  const tall = W * 900 / 1440
  const s = Math.max(H / tall, Math.min(W / (W * w / 100), H / (tall * h / 100)))
  const fit = (v, room, full) => Math.max(room - full, Math.min(0, v))
  img.style.transform = `translate(${fit(W / 2 - s * W * (x + w / 2) / 100, W, s * W)}px, ${fit(H / 2 - s * tall * (y + h / 2) / 100, H, s * tall)}px) scale(${s})`
}
for (const p of points) {
  p.addEventListener('click', () => show(p))
  p.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(p) })
}
const again = () => show(points.find((p) => p.getAttribute('aria-pressed') === 'true'))
new ResizeObserver(again).observe(shot)

// Install tabs
const tabs = [...document.querySelectorAll('[role=tab]')]
function pick(os) {
  for (const t of tabs) {
    const on = t.id === `tab-${os}`
    t.setAttribute('aria-selected', on)
    t.tabIndex = on ? 0 : -1
    $(t.getAttribute('aria-controls')).hidden = !on
  }
}
for (const t of tabs) {
  t.addEventListener('click', () => pick(t.getAttribute('aria-controls')))
  t.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const other = tabs.find((o) => o !== t)
    pick(other.getAttribute('aria-controls'))
    other.focus()
  })
}

pick(/Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? 'linux' : 'windows')
$('download').addEventListener('click', () => pick('windows'))
$('other').addEventListener('click', () => pick('linux'))

async function loadBuild() {
  $('build-status').textContent = 'Loading build details…'
  try {
    const response = await fetch('/download/manifest.json', { cache: 'no-store' })
    if (!response.ok) throw new Error('No build metadata')
    const build = await response.json()
    if (typeof build.version !== 'string' || !/^v\d+\.\d+\.\d+$|^main [a-f0-9]{7}$/.test(build.version)
      || !Number.isSafeInteger(build.size) || build.size < 1
      || !/^[a-f0-9]{64}$/.test(build.sha256)) throw new Error('Invalid build metadata')
    $('build-version').textContent = build.version
    $('download-version').textContent = `${build.version} · ZIP`
    $('build-size').textContent = `${(build.size / 1048576).toFixed(2)} MiB`
    $('build-sha').textContent = build.sha256
    $('build-facts').hidden = false
    $('build-status').hidden = true
  } catch {
    $('build-status').textContent = 'Build details are temporarily unavailable. The download link may still work.'
  }
}
loadBuild()

for (const b of document.querySelectorAll('.copy')) {
  let timer
  b.addEventListener('click', async () => {
    let ok = true
    try { await navigator.clipboard.writeText(b.previousElementSibling.textContent) } catch { ok = false }
    b.textContent = ok ? 'Copied' : 'Select it'
    b.classList.toggle('done', ok)
    if (!ok) getSelection().selectAllChildren(b.previousElementSibling)
    clearTimeout(timer)
    timer = setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done') }, 1800)
  })
}
