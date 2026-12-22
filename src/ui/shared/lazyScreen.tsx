import { useState, lazy, type ComponentType, type JSX } from 'react';

// A screen that's already loaded renders directly, because React.lazy would still show a
// blank frame first
// Which way it renders is fixed for each mount, or switching would remount it
type ScreenModule<P> = { default: ComponentType<P> };

export function lazyScreen<P extends object>(
  load: () => Promise<ScreenModule<P>>,
): [(props: P) => JSX.Element, () => Promise<void>] {
  let Loaded: ComponentType<P> | null = null;
  const Lazy = lazy(load);
  const prefetch = () => load().then((m) => { Loaded = m.default; });
  function Screen(props: P) {
    const [Component] = useState<ComponentType<P>>(() => Loaded || (Lazy as unknown as ComponentType<P>));
    return <Component {...props} />;
  }
  return [Screen, prefetch];
}
