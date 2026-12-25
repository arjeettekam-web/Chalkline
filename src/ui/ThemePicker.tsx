import { Palette } from 'lucide-react'
import { setTheme, THEMES, useThemeChoice } from '../themes'
import { Menu } from './Menu'

export function ThemePicker({ withLabel = false }: { withLabel?: boolean }) {
  const choice = useThemeChoice()
  return (
    <Menu
      label="Theme"
      className={withLabel ? 'btn ghost' : 'icon-btn'}
      align={withLabel ? 'left' : 'right'}
      button={
        <>
          <Palette size={16} />
          {withLabel && <span>Theme</span>}
        </>
      }
      items={[
        { label: 'Match system', checked: choice === 'system', onSelect: () => setTheme('system') },
        null,
        ...THEMES.map((t) => ({
          label: t.name,
          checked: choice === t.id,
          icon: <span className="swatch" style={{ background: t.canvas, borderColor: t.accent }} />,
          onSelect: () => setTheme(t.id),
        })),
      ]}
    />
  )
}
