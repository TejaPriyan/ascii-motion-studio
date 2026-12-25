/** True when the keyboard is busy with a text field. */
export function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

const ARROW_ROLES = ['slider', 'tab', 'radio', 'spinbutton', 'menuitem'];
const SPACE_ROLES = ['slider', 'tab', 'radio', 'switch', 'checkbox', 'menuitem'];

/** True for controls that press with Space: a focused button keeps it, so Space does not also play or pause. */
export function usesOwnSpace(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'BUTTON' || el.tagName === 'A' || SPACE_ROLES.includes(el.getAttribute('role') ?? '');
}

/** True for controls that move with the arrow keys, such as sliders and radio groups. A plain button does not. */
export function usesOwnArrows(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return ARROW_ROLES.includes(el.getAttribute('role') ?? '');
}
