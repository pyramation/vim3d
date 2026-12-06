export function onSceneChange(reload: () => void): void {
  new EventSource('/events').onmessage = reload;
}

export function showDiagnostics(root: HTMLElement, diagnostics: readonly { message: string; source?: { file: string; line: number } }[]): void {
  const list = document.createElement('pre');
  list.setAttribute('role', 'alert');
  list.className = 'vim3d-diagnostics';
  list.textContent = formatDiagnostics(diagnostics);
  root.replaceChildren(list);
}

export function formatDiagnostics(diagnostics: readonly { message: string; source?: { file: string; line: number } }[]): string {
  return diagnostics.map(({ source, message }) => (source ? `${source.file}:${source.line}: ` : '') + message).join('\n');
}

export const baseStyle = `
  html, body, #root { margin: 0; height: 100%; }
  body { background: #0b0d12; color: #e7ebf3; font: 14px/1.4 system-ui, sans-serif; }
  .vim3d-diagnostics { margin: 0; padding: 24px; color: #ffb4a8; white-space: pre-wrap; }
`;

export function addStyle(css: string): void {
  const style = document.createElement('style');
  style.textContent = baseStyle + css;
  document.head.append(style);
}
