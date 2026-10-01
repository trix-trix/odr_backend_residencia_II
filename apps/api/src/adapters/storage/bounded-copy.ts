/**
 * Copies a stream whose length was promised, to check the promise held. Reads
 * at most one byte past `size`, which is enough to tell a stream that is too
 * long from one that fits without consuming an unbounded body.
 *
 * Returns the bytes written: equal to `size` only when the stream held exactly
 * that many.
 */
export async function boundedCopy(
  content: AsyncIterable<Buffer>,
  write: (chunk: Buffer) => Promise<void>,
  size: number,
): Promise<number> {
  let written = 0;
  for await (const chunk of content) {
    const room = size + 1 - written;
    const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
    await write(part);
    written += part.length;
    if (written > size) {
      break;
    }
  }
  return written;
}
