/** Things both the panels and the keyboard shortcuts can do. */
import { parseProjectFile, serializeProject } from '../presets/ranges';
import { runtime } from '../runtime/studioRuntime';
import { logHistory, loadProject, randomizeEffects, resetProject, setUi, store, toast } from '../store/store';
import { saveFile } from '../utils/download';
import { pickFile } from '../utils/pickFile';

export function chooseFile(): void {
  pickFile((files) => void runtime.loadFiles(files));
}

export async function saveProjectSettings(): Promise<void> {
  const json = serializeProject(store.get().project);
  const outcome = await saveFile(new Blob([json], { type: 'application/json' }), 'ascii-motion-project.json');
  if (outcome.ok) {
    toast('Project settings saved.', 'success');
    logHistory('project', 'Saved project settings');
  } else if (outcome.reason !== 'declined') {
    toast(outcome.message, 'error');
  }
}

export function loadProjectSettings(): void {
  pickFile(async ([file]) => {
    if (!file) return;
    if (file.size > 2 * 1024 ** 2) {
      toast('That file is too large to be a saved project.', 'error');
      return;
    }
    const parsed = parseProjectFile(await file.text());
    if (!parsed.ok) {
      toast(parsed.error, 'error');
      return;
    }
    loadProject(parsed.project);
    toast(`Loaded settings from ${file.name}. Undo (Ctrl+Z) brings the previous ones back.`, 'success');
    logHistory('project', `Loaded project settings from ${file.name}`);
  }, '.json,application/json');
}

export function resetEverything(): void {
  resetProject();
  toast('All settings were reset. Undo (Ctrl+Z) brings them back.', 'success');
}

export function randomizeWithToast(): void {
  const names = randomizeEffects();
  toast(`Random effects: ${names.join(', ')}.`);
}

export function openExport(intent: 'reels' | null = null): void {
  setUi({ exportOpen: true, exportIntent: intent });
}
