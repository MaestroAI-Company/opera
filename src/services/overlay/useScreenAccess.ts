import { useEffect, useState } from 'react';
import { ScreenCapture } from './screenCapture';

//android settings may block screen
export function useScreenAccess(session: number): boolean {
  const [found, setFound] = useState<{ session: number; allowed: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([ScreenCapture.screenAccessAllowed(), ScreenCapture.isLocked()]).then(([access, locked]) => {
      if (cancelled) return;
      //lock screen content stays private
      const allowed = access && !locked;
      //selection needs screen access
      if (!access) console.warn('[ScreenCapture] screen access is off in the android assistant settings');
      setFound({ session, allowed });
    });
    return () => { cancelled = true; };
  }, [session]);

  //stale answer dropped
  return found?.session === session ? found.allowed : false;
}
