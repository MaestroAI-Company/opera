import CoreLocation
import Foundation

public typealias LocationPermCallback = @convention(c) (UInt64, Int32) -> Void
public typealias LocationPosCallback = @convention(c) (UInt64, UnsafePointer<CChar>?) -> Void

//corelocation must live on the main runloop
private final class LocationBridge: NSObject, CLLocationManagerDelegate {
  static let shared = LocationBridge()

  private let manager = CLLocationManager()
  private var permWaiters: [(UInt64, LocationPermCallback)] = []
  private var posWaiters: [(UInt64, LocationPosCallback)] = []

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
  }

  func hasPermission() -> Bool {
    guard CLLocationManager.locationServicesEnabled() else { return false }
    return manager.authorizationStatus == .authorizedAlways
  }

  func requestPermission(id: UInt64, callback: LocationPermCallback) {
    guard CLLocationManager.locationServicesEnabled() else {
      callback(id, 0)
      return
    }
    switch manager.authorizationStatus {
    case .authorizedAlways:
      callback(id, 1)
    case .denied, .restricted:
      callback(id, 0)
    case .notDetermined:
      permWaiters.append((id, callback))
      manager.requestWhenInUseAuthorization()
    @unknown default:
      callback(id, 0)
    }
  }

  func requestPosition(id: UInt64, callback: LocationPosCallback) {
    guard hasPermission() else {
      callback(id, nil)
      return
    }
    let wasEmpty = posWaiters.isEmpty
    posWaiters.append((id, callback))
    //avoid hanging when wifi triangulation is unavailable
    DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
      guard let self, let idx = self.posWaiters.firstIndex(where: { $0.0 == id }) else { return }
      let waiter = self.posWaiters.remove(at: idx)
      waiter.1(waiter.0, nil)
    }
    if wasEmpty {
      manager.requestLocation()
    }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = manager.authorizationStatus
    //ignore initial callback fired on manager init
    if status == .notDetermined { return }
    let granted: Int32 = status == .authorizedAlways ? 1 : 0
    let waiters = permWaiters
    permWaiters.removeAll()
    for (id, cb) in waiters {
      cb(id, granted)
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    let waiters = posWaiters
    posWaiters.removeAll()
    guard let loc = locations.last else {
      for (id, cb) in waiters { cb(id, nil) }
      return
    }
    let payload: [String: Any] = [
      "latitude": loc.coordinate.latitude,
      "longitude": loc.coordinate.longitude,
      "accuracy": loc.horizontalAccuracy,
    ]
    let json = (try? JSONSerialization.data(withJSONObject: payload))
      .flatMap { String(data: $0, encoding: .utf8) }
    if let json {
      json.withCString { ptr in
        for (id, cb) in waiters { cb(id, ptr) }
      }
    } else {
      for (id, cb) in waiters { cb(id, nil) }
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    let waiters = posWaiters
    posWaiters.removeAll()
    for (id, cb) in waiters { cb(id, nil) }
  }
}

@_cdecl("opera_location_has_permission")
public func operaLocationHasPermission() -> Int32 {
  if Thread.isMainThread {
    return LocationBridge.shared.hasPermission() ? 1 : 0
  }
  return DispatchQueue.main.sync {
    LocationBridge.shared.hasPermission() ? 1 : 0
  }
}

@_cdecl("opera_location_request_permission")
public func operaLocationRequestPermission(_ id: UInt64, _ callback: LocationPermCallback) {
  DispatchQueue.main.async {
    LocationBridge.shared.requestPermission(id: id, callback: callback)
  }
}

@_cdecl("opera_location_get_position")
public func operaLocationGetPosition(_ id: UInt64, _ callback: LocationPosCallback) {
  DispatchQueue.main.async {
    LocationBridge.shared.requestPosition(id: id, callback: callback)
  }
}
