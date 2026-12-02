/**
 * Reads the reset token from the link's fragment (`#token=…`) and removes it from the address bar
 * and history, so it is not left in a bookmark, a shared screenshot or the back button. The
 * fragment never reaches a server, which is why the e-mail puts the token there.
 */
export function takeResetTokenFromLocation(location: Location = window.location): string | null {
  const token = new URLSearchParams(location.hash.replace(/^#/, '')).get('token');
  if (location.hash !== '') {
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
  }
  return token && token.trim() !== '' ? token.trim() : null;
}
