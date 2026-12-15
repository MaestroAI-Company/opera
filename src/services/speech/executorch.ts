export type Executorch = typeof import('react-native-executorch');

let runtime: Executorch | null | undefined;

//missing runtime on web and desktop
export function executorch(): Executorch | null {
  if (runtime === undefined) {
    try {
      //throws when the native module is missing
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      runtime = require('react-native-executorch') as Executorch;
    } catch {
      runtime = null;
    }
  }
  return runtime;
}
