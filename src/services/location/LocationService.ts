import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { isTauri } from '../platform';

export type LocationSnapshot = {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  timestamp: number;
};

const CACHE_TTL_MS = 15 * 60 * 1000;
//wkwebview blocks navigator.geolocation on macos
const isMacTauri =
  isTauri &&
  typeof navigator !== 'undefined' &&
  /Mac/i.test(navigator.platform || navigator.userAgent);

async function invokeMac<T>(cmd: string): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd);
}

class LocationServiceImpl {
  private cache: LocationSnapshot | null = null;

  //ask os for permission
  async requestPermission(): Promise<boolean> {
    try {
      if (isMacTauri) return await invokeMac<boolean>('macos_location_request_permission');
      const { status } = await Location.requestForegroundPermissionsAsync();
      return status === 'granted';
    } catch (e) {
      console.warn('[LocationService] requestPermission failed:', e);
      return false;
    }
  }

  //read current permission without prompting
  async hasPermission(): Promise<boolean> {
    try {
      if (isMacTauri) return await invokeMac<boolean>('macos_location_has_permission');
      const { status } = await Location.getForegroundPermissionsAsync();
      return status === 'granted';
    } catch {
      return false;
    }
  }

  //fetch position and cache it
  async refresh(): Promise<LocationSnapshot | null> {
    try {
      if (!(await this.hasPermission())) return null;
      if (isMacTauri) {
        const pos = await invokeMac<{ latitude: number; longitude: number; accuracy?: number } | null>(
          'macos_location_get_position',
        );
        if (!pos) return null;
        const snap: LocationSnapshot = {
          latitude: pos.latitude,
          longitude: pos.longitude,
          accuracy: pos.accuracy ?? null,
          timestamp: Date.now(),
        };
        this.cache = snap;
        return snap;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const snap: LocationSnapshot = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        timestamp: Date.now(),
      };
      //reverse geocode only on native
      if (Platform.OS !== 'web') {
        try {
          const places = await Location.reverseGeocodeAsync({
            latitude: snap.latitude,
            longitude: snap.longitude,
          });
          const p = places?.[0];
          if (p) {
            snap.city = p.city || p.subregion || null;
            snap.region = p.region || null;
            snap.country = p.country || null;
          }
        } catch {
          //reverse geocode is best-effort
        }
      }
      this.cache = snap;
      return snap;
    } catch (e) {
      console.warn('[LocationService] refresh failed:', e);
      return null;
    }
  }

  //cached snapshot refreshes when stale
  getCached(): LocationSnapshot | null {
    if (this.cache && Date.now() - this.cache.timestamp > CACHE_TTL_MS) {
      this.refresh().catch(() => {});
    }
    return this.cache;
  }

  //prompt-ready string or empty
  getContextString(): string {
    const s = this.cache;
    if (!s) return '';
    const parts: string[] = [];
    const place = [s.city, s.region, s.country].filter(Boolean).join(', ');
    if (place) parts.push(place);
    parts.push(`lat ${s.latitude.toFixed(4)}, lon ${s.longitude.toFixed(4)}`);
    return parts.join(' — ');
  }
}

export const LocationService = new LocationServiceImpl();
