import { ACCEPT } from './fileUtils';

/**
 * Opens the system file chooser. Call from a click or key handler. The input is
 * attached to the page while the chooser is open so no browser drops it early.
 */
export function pickFile(onFiles: (files: File[]) => void, accept: string = ACCEPT): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
  const cleanup = () => input.remove();
  input.addEventListener('change', () => {
    const files = input.files ? Array.from(input.files) : [];
    cleanup();
    if (files.length) onFiles(files);
  });
  input.addEventListener('cancel', cleanup);
  document.body.append(input);
  input.click();
}
