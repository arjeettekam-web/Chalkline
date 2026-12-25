import { useSyncExternalStore } from 'react'

export interface Theme {
  id: string
  name: string
  dark: boolean
  /** Canvas colour as the user should see it. */
  canvas: string
  bg: string
  surface: string
  raised: string
  text: string
  muted: string
  border: string
  accent: string
  onAccent: string
  accentSoft: string
}

export const THEMES: Theme[] = [
  {
    id: 'chalk', name: 'Chalk', dark: false, canvas: '#ffffff',
    bg: '#f4f6fa', surface: '#ffffff', raised: '#e9edf5', text: '#161c2b', muted: '#5a6479',
    border: '#d5dbe7', accent: '#2456d6', onAccent: '#ffffff', accentSoft: '#dfe8ff',
  },
  {
    id: 'parchment', name: 'Parchment', dark: false, canvas: '#fbf6e9',
    bg: '#f3ecda', surface: '#fbf6e9', raised: '#e9dfc6', text: '#33291a', muted: '#685a41',
    border: '#d8cbac', accent: '#a3401f', onAccent: '#ffffff', accentSoft: '#f3d9c5',
  },
  {
    id: 'mint', name: 'Mint', dark: false, canvas: '#f6fbf8',
    bg: '#eaf4ee', surface: '#f9fdfb', raised: '#dcebe2', text: '#12291f', muted: '#4c6659',
    border: '#c4dacd', accent: '#0b6e4f', onAccent: '#ffffff', accentSoft: '#cdebdc',
  },
  {
    id: 'graphite', name: 'Graphite', dark: true, canvas: '#17181b',
    bg: '#111214', surface: '#1b1c20', raised: '#292b31', text: '#e7e8ec', muted: '#9ca1ad',
    border: '#34363e', accent: '#8fb0ff', onAccent: '#0d1b3d', accentSoft: '#2a3759',
  },
  {
    id: 'blueprint', name: 'Blueprint', dark: true, canvas: '#152c3e',
    bg: '#0c1d39', surface: '#122747', raised: '#1d3961', text: '#e6effc', muted: '#9db4d6',
    border: '#2b4a78', accent: '#ffd166', onAccent: '#2b2000', accentSoft: '#284066',
  },
  {
    id: 'aubergine', name: 'Aubergine', dark: true, canvas: '#251b2a',
    bg: '#1a1222', surface: '#261b31', raised: '#382945', text: '#f1e8f7', muted: '#b5a2c3',
    border: '#46345a', accent: '#ff9e80', onAccent: '#3a1206', accentSoft: '#4f3040',
  },
]

/**
 * Excalidraw's dark mode is a CSS filter over a light drawing:
 * invert(93%) hue-rotate(180deg). To show a chosen dark colour, store the colour
 * the filter turns into it. Drawings themselves stay the same in every theme.
 */
export function beforeDarkFilter(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  // hue-rotate(180deg) is its own inverse.
  const rotated = [
    -0.574 * r + 1.43 * g + 0.144 * b,
    0.426 * r + 0.43 * g + 0.144 * b,
    0.426 * r + 1.43 * g - 0.856 * b,
  ]
  return (
    '#' +
    rotated
      .map((c) => Math.round(Math.min(1, Math.max(0, (0.93 - c) / 0.86)) * 255).toString(16).padStart(2, '0'))
      .join('')
  )
}

/** The colour a drawing colour turns into on a dark canvas (the filter itself). */
export function afterDarkFilter(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => 0.93 - 0.86 * (parseInt(hex.slice(i, i + 2), 16) / 255))
  return (
    '#' +
    [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b]
      .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0'))
      .join('')
  )
}

export const canvasBackground = (t: Theme) => (t.dark ? beforeDarkFilter(t.canvas) : t.canvas)

// --- current theme ---

const KEY = 'boardwright-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

const read = () => localStorage.getItem(KEY) ?? 'system'
let choice = read()

const resolve = (): Theme =>
  THEMES.find((t) => t.id === choice) ??
  THEMES.find((t) => t.id === (media.matches ? 'graphite' : 'chalk'))!

let current = resolve()

function apply() {
  current = resolve()
  const s = document.documentElement.style
  s.colorScheme = current.dark ? 'dark' : 'light'
  for (const k of ['bg', 'surface', 'raised', 'text', 'muted', 'border', 'accent', 'canvas'] as const)
    s.setProperty(`--${k}`, current[k])
  s.setProperty('--on-accent', current.onAccent)
  s.setProperty('--accent-soft', current.accentSoft)
  document.documentElement.dataset.dark = String(current.dark)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', current.bg)
  listeners.forEach((l) => l())
}

export function setTheme(id: string) {
  choice = id
  localStorage.setItem(KEY, id)
  apply()
}

media.addEventListener('change', apply)
window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    choice = read()
    apply()
  }
})
apply()

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useTheme = () => useSyncExternalStore(subscribe, () => current)
export const useThemeChoice = () => useSyncExternalStore(subscribe, () => choice)
