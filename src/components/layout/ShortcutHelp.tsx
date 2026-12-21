import type { Shortcut } from '../../hooks/useShortcuts'
import { Dialog } from '../ui/Dialog'

export function ShortcutHelp({ open, onClose, shortcuts }: { open: boolean; onClose: () => void; shortcuts: Shortcut[] }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts">
      <table className="table" style={{ border: 'none' }}>
        <caption className="sr-only">Keyboard shortcuts available in DiffLens</caption>
        <tbody>
          {shortcuts.map((s) => (
            <tr key={s.keys}>
              <td style={{ paddingLeft: 0 }}>
                {s.keys.split('+').map((k, i) => (
                  <span key={`${k}-${i}`}>
                    {i > 0 && <span className="faint" style={{ margin: '0 3px' }}>+</span>}
                    <kbd className="kbd">{k === 'mod' ? 'Ctrl' : k === 'escape' ? 'Esc' : k}</kbd>
                  </span>
                ))}
              </td>
              <td style={{ textAlign: 'right', paddingRight: 0 }}>{s.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  )
}
