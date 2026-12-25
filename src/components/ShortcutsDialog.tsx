import { Dialog, Kbd } from './controls';
import { setUi, useApp } from '../store/store';

export const SHORTCUT_GROUPS: { title: string; items: [string[], string][] }[] = [
  {
    title: 'Playback',
    items: [
      [['Space'], 'Play or pause'],
      [['←', '→'], 'Previous or next frame'],
      [['Shift', '←', '→'], 'Jump one second'],
      [['Home', 'End'], 'Go to the start or end'],
      [['L'], 'Turn looping on or off'],
      [['M'], 'Turn sound on or off'],
    ],
  },
  {
    title: 'View',
    items: [
      [['O'], 'Cycle ASCII, original, split and compare'],
      [['C'], 'Checkerboard background'],
      [['F'], 'Fullscreen'],
      [['H'], 'Hide or show the panels'],
      [['+', '−'], 'Zoom in or out'],
      [['0'], 'Fit to the window'],
    ],
  },
  {
    title: 'Edit and files',
    items: [
      [['Ctrl', 'Z'], 'Undo'],
      [['Ctrl', 'Shift', 'Z'], 'Redo (Ctrl+Y also works)'],
      [['R'], 'Randomize effects'],
      [['Ctrl', 'S'], 'Save project settings'],
      [['Ctrl', 'O'], 'Load project settings'],
      [['E'], 'Open the export options (Ctrl+E too)'],
      [['?'], 'Show this list'],
    ],
  },
];

export function ShortcutsDialog() {
  const open = useApp((s) => s.ui.shortcutsOpen);
  return (
    <Dialog open={open} onClose={() => setUi({ shortcutsOpen: false })} title="Keyboard shortcuts">
      <div className="dialog-body shortcuts">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.items.map(([keys, label]) => (
                <div key={label}>
                  <dt>
                    {keys.map((k, i) => (
                      <span key={k}>
                        {i > 0 && <span className="plus">+</span>}
                        <Kbd>{k}</Kbd>
                      </span>
                    ))}
                  </dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="field-hint">On a Mac, use ⌘ in place of Ctrl. Shortcuts pause while you are typing in a field.</p>
      </div>
    </Dialog>
  );
}
