const ALPHABET = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ROUNDS = 5000;
const SALT_LENGTH = 16;

const join = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const joined = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  parts.reduce((offset, part) => {
    joined.set(part, offset);
    return offset + part.length;
  }, 0);
  return joined;
};
const digest = async (...parts: Uint8Array[]) =>
  new Uint8Array(await crypto.subtle.digest('SHA-512', join(...parts)));
const repeat = (bytes: Uint8Array, length: number) =>
  Uint8Array.from({ length }, (_, i) => bytes[i % bytes.length]!);

/** SHA-512 crypt has its own byte order and its own base 64. */
function encode(hash: Uint8Array): string {
  const digits = (value: number, length: number) =>
    Array.from({ length }, (_, i) => ALPHABET[(value >> (6 * i)) & 63]).join('');
  const groups = Array.from({ length: 21 }, (_, i) => {
    const [high, middle, low] = [0, 1, 2].map((j) => hash[i + ((i + j) % 3) * 21]!) as [
      number,
      number,
      number,
    ];
    return digits((high << 16) | (middle << 8) | low, 4);
  });
  return groups.join('') + digits(hash[63]!, 2);
}

export const randomSalt = (): string =>
  [...crypto.getRandomValues(new Uint8Array(SALT_LENGTH))].map((value) => ALPHABET[value & 63]).join('');

/** The "$6$" format of /etc/shadow, so that the password itself is never stored. */
export async function hashPassword(password: string, salt = randomSalt()): Promise<string> {
  const text = new TextEncoder();
  const key = text.encode(password);
  const seasoning = text.encode(salt);
  const alternate = await digest(key, seasoning, key);
  const bitLength = key.length ? Math.floor(Math.log2(key.length)) + 1 : 0;
  const bits = Array.from({ length: bitLength }, (_, i) => ((key.length >> i) & 1 ? alternate : key));
  let current = await digest(key, seasoning, repeat(alternate, key.length), ...bits);
  const keyDigest = repeat(await digest(...Array<Uint8Array>(key.length).fill(key)), key.length);
  const saltDigest = repeat(
    await digest(...Array<Uint8Array>(16 + current[0]!).fill(seasoning)),
    seasoning.length,
  );
  for (let round = 0; round < ROUNDS; round++) {
    current = await digest(
      round % 2 ? keyDigest : current,
      ...(round % 3 ? [saltDigest] : []),
      ...(round % 7 ? [keyDigest] : []),
      round % 2 ? current : keyDigest,
    );
  }
  return `$6$${salt}$${encode(current)}`;
}
