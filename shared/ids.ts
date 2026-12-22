// Random ids from lower-case letters and digits
// The editor and the upload both make mapset ids, so they share the shape

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

const randomId = (length: number): string => {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += ID_CHARS.charAt(Math.floor(Math.random() * ID_CHARS.length));
  }
  return result;
};

const generateMapsetId = (): string => randomId(12);

// Snowflakes exceed MAX_SAFE_INTEGER, so a JSON number has already lost digits and is rejected
function isValidDiscordId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{17,20}$/.test(value);
}

export { generateMapsetId, randomId, isValidDiscordId };
