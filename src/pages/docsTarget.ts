/** Lets another page ask the documentation to open at a section (hash links can't carry it). */
let pending: string | null = null;

export function openDocsSection(id: string): void {
  pending = id;
}

export function takeDocsSection(): string | null {
  const id = pending;
  pending = null;
  return id;
}
