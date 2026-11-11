/** LIKE treats these as wildcards or escapes; a search must match them literally. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');
