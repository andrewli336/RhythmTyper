// The editor filters typing text before upload and the server filters it again, so they must agree

// Printable ASCII only, codes 32 to 126, and anything else is dropped, not replaced
function filterToASCII(text: unknown): string {
  if (!text) return '';
  return String(text).split('').filter((char) => {
    const code = char.charCodeAt(0);
    return code >= 32 && code <= 126;
  }).join('');
}

export { filterToASCII };
