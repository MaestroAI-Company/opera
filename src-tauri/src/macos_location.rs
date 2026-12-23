use std::collections::HashMap;
use std::ffi::{c_char, CStr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex};
use tokio::sync::oneshot;

type PermCallback = extern "C" fn(u64, i32);
type PosCallback = extern "C" fn(u64, *const c_char);

//implemented in the swift package
extern "C" {
    fn opera_location_has_permission() -> i32;
    fn opera_location_request_permission(id: u64, callback: PermCallback);
    fn opera_location_get_position(id: u64, callback: PosCallback);
}

static NEXT_ID: AtomicU64 = AtomicU64::new(1);
static PERM_PENDING: LazyLock<Mutex<HashMap<u64, oneshot::Sender<bool>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static POS_PENDING: LazyLock<Mutex<HashMap<u64, oneshot::Sender<Option<serde_json::Value>>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

extern "C" fn on_permission(id: u64, granted: i32) {
    let sender = PERM_PENDING.lock().ok().and_then(|mut m| m.remove(&id));
    if let Some(sender) = sender {
        let _ = sender.send(granted != 0);
    }
}

extern "C" fn on_position(id: u64, json: *const c_char) {
    let value = if json.is_null() {
        None
    } else {
        let text = unsafe { CStr::from_ptr(json) }.to_string_lossy();
        serde_json::from_str(&text).ok()
    };
    let sender = POS_PENDING.lock().ok().and_then(|mut m| m.remove(&id));
    if let Some(sender) = sender {
        let _ = sender.send(value);
    }
}

#[tauri::command]
pub fn macos_location_has_permission() -> bool {
    unsafe { opera_location_has_permission() != 0 }
}

#[tauri::command]
pub async fn macos_location_request_permission() -> bool {
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = oneshot::channel();
    if let Ok(mut map) = PERM_PENDING.lock() {
        map.insert(id, tx);
    } else {
        return false;
    }
    unsafe {
        opera_location_request_permission(id, on_permission);
    }
    rx.await.unwrap_or(false)
}

#[tauri::command]
pub async fn macos_location_get_position() -> Option<serde_json::Value> {
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = oneshot::channel();
    if let Ok(mut map) = POS_PENDING.lock() {
        map.insert(id, tx);
    } else {
        return None;
    }
    unsafe {
        opera_location_get_position(id, on_position);
    }
    rx.await.unwrap_or(None)
}
