// jsdom has no matchMedia, which the sidebar's `use-mobile` calls on mount.
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (media) =>
    ({
      matches: false,
      media,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
}
