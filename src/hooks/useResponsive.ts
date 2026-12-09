import { useWindowDimensions, Platform, NativeModules } from 'react-native';

const windowMode = Platform.OS === 'android' ? NativeModules.WindowModeModule : undefined;
const isPcDevice: boolean = windowMode?.isPcDevice ?? false;
let lastSize = '';
let lastDesktopWindow = false;

//one native read per window size
function isDesktopWindow(width: number, height: number) {
  const size = `${width}x${height}`;
  if (size !== lastSize) {
    lastSize = size;
    lastDesktopWindow = windowMode?.isDesktopWindow() ?? false;
  }
  return lastDesktopWindow;
}

//android sw600dp covers unfolded foldables
export const TABLET_BREAKPOINT = 600;

export function useResponsive() {
  const { width, height } = useWindowDimensions();

  //mobile breakpoint
  const isMobile = width < TABLET_BREAKPOINT;

  //desktop requires web or desktop os with wide screen
  const isRealDesktopOrWeb = Platform.OS === 'web' || Platform.OS === 'windows' || Platform.OS === 'macos';
  //android pcs and desktop windows
  const isDesktop = width >= 1024 && (isRealDesktopOrWeb || isPcDevice || isDesktopWindow(width, height));

  const isTablet = width >= TABLET_BREAKPOINT && !isDesktop;

  return {
    width,
    height,
    isMobile,
    isTablet,
    isDesktop,
    //tablet or desktop
    isLargeScreen: isTablet || isDesktop,
  };
}
