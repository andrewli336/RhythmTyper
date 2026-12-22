// Opens a native file picker through a hidden input, resolving null if cancelled
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';

    input.onchange = () => resolve(input.files![0] ?? null);
    input.addEventListener('cancel', () => resolve(null));

    document.body.appendChild(input);
    input.click();
    document.body.removeChild(input);
  });
}
