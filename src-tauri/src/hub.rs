use std::collections::HashMap;
use std::sync::Arc;

use sampler_hub::{config, hub, llama, service};
use sampler_hub_client::{
    CatalogModel, HubClient, HubDevice, HubError, HubInvite, HubProfile, HubProvider, HubSettings,
    HubStatus, LinkJoining, LinkProgress, LlamaStatus, McpServerSummary, ModelFile, ModelRepo,
    NearbyHub, NewPasskey, PairedHub, PasskeyAddParams, PasskeyAssertion, PasskeyInfo,
    PasskeyLoginParams, PasskeySignedIn, ProfileLock, ProxyInfo, PullPage, SignedIn, SyncRecord,
    UnlockedProfile,
};
use serde::Serialize;
use tauri::State;
use tokio::sync::Mutex;

//how long a fresh hub gets to take its lock
const START_POLLS: u32 = 50;
const START_POLL: std::time::Duration = std::time::Duration::from_millis(200);

//one client per device key like android
#[derive(Default)]
pub struct HubState {
    clients: Mutex<HashMap<String, Arc<HubClient>>>,
    hosted: Mutex<Option<Hosted>>,
}

//one tray for the app and hub
struct Hosted {
    stop: tokio::sync::oneshot::Sender<()>,
    thread: std::thread::JoinHandle<()>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostStatus {
    //a hub runs on this computer
    running: bool,
    //it starts with the session
    installed: bool,
    //runs inside the app
    embedded: bool,
    //none until a hub ever ran here
    id: Option<String>,
}

impl HubState {
    async fn client(&self, device_key: &str) -> Result<Arc<HubClient>, HubError> {
        let mut clients = self.clients.lock().await;
        if let Some(client) = clients.get(device_key) {
            return Ok(client.clone());
        }
        let client = HubClient::new(decode_hex(device_key)?)?;
        clients.insert(device_key.to_string(), client.clone());
        Ok(client)
    }
}

fn decode_hex(text: &str) -> Result<Vec<u8>, HubError> {
    let invalid = || HubError::Internal("invalid device key".into());
    if text.len() % 2 != 0 {
        return Err(invalid());
    }
    (0..text.len())
        .step_by(2)
        .map(|i| {
            u8::from_str_radix(text.get(i..i + 2).ok_or_else(invalid)?, 16).map_err(|_| invalid())
        })
        .collect()
}

fn host_error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
pub async fn hub_device_id(
    state: State<'_, HubState>,
    device_key: String,
) -> Result<String, HubError> {
    Ok(state.client(&device_key).await?.device_id())
}

#[tauri::command]
pub async fn hub_pair(
    state: State<'_, HubState>,
    device_key: String,
    link: String,
    device_name: String,
    kind: String,
) -> Result<PairedHub, HubError> {
    let client = state.client(&device_key).await?;
    client.pair(link, device_name, kind, machine_id()).await
}

//stable for this os install, hashed by the client
fn machine_id() -> Option<String> {
    machine_uid::get().ok()
}

#[tauri::command]
pub async fn hub_pair_with_code(
    state: State<'_, HubState>,
    device_key: String,
    code: String,
    device_name: String,
    kind: String,
) -> Result<PairedHub, HubError> {
    let client = state.client(&device_key).await?;
    client
        .pair_with_code(code, device_name, kind, machine_id())
        .await
}

#[tauri::command]
pub async fn hub_invite(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<HubInvite, HubError> {
    state.client(&device_key).await?.invite(hub).await
}

#[tauri::command]
pub async fn hub_invite_watch(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<bool, HubError> {
    state.client(&device_key).await?.invite_watch(hub).await
}

#[tauri::command]
pub async fn hub_settings(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<HubSettings, HubError> {
    state.client(&device_key).await?.hub_settings(hub).await
}

#[tauri::command]
pub async fn hub_set_settings(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    settings: HubSettings,
) -> Result<HubSettings, HubError> {
    let client = state.client(&device_key).await?;
    client.set_hub_settings(hub, settings).await
}

#[tauri::command]
pub async fn hub_nearby(
    state: State<'_, HubState>,
    device_key: String,
    wait_ms: u64,
) -> Result<Vec<NearbyHub>, HubError> {
    state.client(&device_key).await?.nearby_hubs(wait_ms).await
}

#[tauri::command]
pub async fn hub_nearby_profiles(
    state: State<'_, HubState>,
    device_key: String,
    hub: NearbyHub,
) -> Result<Vec<HubProfile>, HubError> {
    state.client(&device_key).await?.nearby_profiles(hub).await
}

#[tauri::command]
pub async fn hub_sign_in(
    state: State<'_, HubState>,
    device_key: String,
    hub: NearbyHub,
    profile_id: String,
    password: String,
    device_name: String,
    kind: String,
) -> Result<SignedIn, HubError> {
    let client = state.client(&device_key).await?;
    client
        .sign_in(hub, profile_id, password, device_name, kind, machine_id())
        .await
}

#[tauri::command]
pub async fn hub_update(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<String, HubError> {
    state.client(&device_key).await?.update_hub(hub).await
}

#[tauri::command]
pub async fn hub_check_update(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Option<String>, HubError> {
    state.client(&device_key).await?.check_hub_update(hub).await
}

//false where the hub swaps its own binaries
#[tauri::command]
pub async fn hub_install_update(state: State<'_, HubState>, version: String) -> Result<bool, String> {
    if !cfg!(windows) {
        return Ok(false);
    }
    //installer would add a second hub
    if state.hosted.lock().await.as_ref().is_some_and(|h| !h.thread.is_finished()) {
        return Err("this hub is built into Opera, it updates with the next Opera update".into());
    }
    //the version ends up in the url
    let numbers = version.strip_prefix('v').unwrap_or(&version);
    let parts: Vec<_> = numbers.split('.').collect();
    if parts.len() != 3 || parts.iter().any(|p| p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit())) {
        return Err("invalid version, expected x.y.z".into());
    }
    let http = sampler_hub::secrets::http_client().map_err(host_error)?;
    let installer = sampler_hub::update::download_installer(&http, &version)
        .await
        .map_err(host_error)?;
    std::process::Command::new(installer)
        .spawn()
        .map_err(host_error)?;
    Ok(true)
}

#[tauri::command]
pub async fn hub_models_catalog(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    refresh: bool,
) -> Result<Vec<CatalogModel>, HubError> {
    let client = state.client(&device_key).await?;
    client.models_catalog(hub, refresh).await
}

#[tauri::command]
pub async fn hub_models_search(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    query: String,
) -> Result<Vec<ModelRepo>, HubError> {
    let client = state.client(&device_key).await?;
    client.models_search(hub, query).await
}

#[tauri::command]
pub async fn hub_models_files(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    repo: String,
) -> Result<Vec<ModelFile>, HubError> {
    let client = state.client(&device_key).await?;
    client.models_files(hub, repo).await
}

#[tauri::command]
pub async fn hub_models_download(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    repo: String,
    file: String,
) -> Result<LlamaStatus, HubError> {
    let client = state.client(&device_key).await?;
    client.models_download(hub, repo, file).await
}

#[tauri::command]
pub async fn hub_logs(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    limit: u32,
) -> Result<Vec<String>, HubError> {
    state.client(&device_key).await?.hub_logs(hub, limit).await
}

#[tauri::command]
pub async fn hub_models_check(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<LlamaStatus, HubError> {
    state.client(&device_key).await?.models_check(hub).await
}

#[tauri::command]
pub async fn hub_models_update(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<LlamaStatus, HubError> {
    state.client(&device_key).await?.models_update(hub).await
}

#[tauri::command]
pub async fn hub_models_cancel(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    file: String,
) -> Result<LlamaStatus, HubError> {
    let client = state.client(&device_key).await?;
    client.models_cancel(hub, file).await
}

#[tauri::command]
pub async fn hub_models_delete(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    file: String,
) -> Result<LlamaStatus, HubError> {
    let client = state.client(&device_key).await?;
    client.models_delete(hub, file).await
}

//opera/mcp/1 json both ways
#[tauri::command]
pub async fn hub_mcp_json(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    request: String,
) -> Result<String, HubError> {
    let client = state.client(&device_key).await?;
    client.mcp_json(hub, request).await
}

#[tauri::command]
pub async fn hub_models_status(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<LlamaStatus, HubError> {
    let client = state.client(&device_key).await?;
    client.models_status(hub).await
}

#[tauri::command]
pub fn hub_qr_svg(text: String, dark: String, light: String) -> Result<String, HubError> {
    sampler_hub_client::qr_svg(text, dark, light)
}

#[tauri::command]
pub async fn hub_status(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<HubStatus, HubError> {
    state.client(&device_key).await?.status(hub).await
}

#[tauri::command]
pub async fn hub_unpair(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<(), HubError> {
    state.client(&device_key).await?.unpair(hub).await
}

#[tauri::command]
pub async fn hub_rename_device(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    id: String,
    name: String,
) -> Result<(), HubError> {
    let client = state.client(&device_key).await?;
    client.rename_device(hub, id, name).await
}

//empty name resets to the hostname
#[tauri::command]
pub async fn hub_rename_hub(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    name: String,
) -> Result<String, HubError> {
    let client = state.client(&device_key).await?;
    client.rename_hub(hub, name).await
}

#[tauri::command]
pub async fn hub_remove_device(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    id: String,
) -> Result<(), HubError> {
    state
        .client(&device_key)
        .await?
        .remove_device(hub, id)
        .await
}

#[tauri::command]
pub async fn hub_devices(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Vec<HubDevice>, HubError> {
    state.client(&device_key).await?.devices(hub).await
}

#[tauri::command]
pub async fn hub_push(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    collection: String,
    records: Vec<SyncRecord>,
) -> Result<(), HubError> {
    state
        .client(&device_key)
        .await?
        .push(hub, collection, records)
        .await
}

#[tauri::command]
pub async fn hub_pull(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    collection: String,
    since: u64,
) -> Result<PullPage, HubError> {
    state
        .client(&device_key)
        .await?
        .pull(hub, collection, since)
        .await
}

#[tauri::command]
pub async fn hub_watch(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    since: u64,
) -> Result<u64, HubError> {
    state.client(&device_key).await?.watch(hub, since).await
}

#[tauri::command]
pub async fn hub_set_profile(
    state: State<'_, HubState>,
    device_key: String,
    profile_id: String,
    key: String,
) -> Result<(), HubError> {
    state.client(&device_key).await?.set_profile(profile_id, key)
}

#[tauri::command]
pub async fn hub_clear_profile(
    state: State<'_, HubState>,
    device_key: String,
) -> Result<(), HubError> {
    state.client(&device_key).await?.clear_profile();
    Ok(())
}

#[tauri::command]
pub async fn hub_profiles(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Vec<HubProfile>, HubError> {
    state.client(&device_key).await?.profiles(hub).await
}

#[tauri::command]
pub async fn hub_remove_profile(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    id: String,
) -> Result<(), HubError> {
    state
        .client(&device_key)
        .await?
        .remove_profile(hub, id)
        .await
}

#[tauri::command]
pub async fn hub_set_profile_role(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    id: String,
    role: String,
) -> Result<(), HubError> {
    state
        .client(&device_key)
        .await?
        .set_profile_role(hub, id, role)
        .await
}

#[tauri::command]
pub async fn hub_mcp_overview(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Vec<McpServerSummary>, HubError> {
    state.client(&device_key).await?.mcp_overview(hub).await
}

#[tauri::command]
pub async fn hub_mcp_manage(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    id: String,
    action: String,
) -> Result<Vec<McpServerSummary>, HubError> {
    state
        .client(&device_key)
        .await?
        .mcp_manage(hub, id, action)
        .await
}

#[tauri::command]
pub async fn hub_create_profile(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    name: String,
    password: String,
) -> Result<UnlockedProfile, HubError> {
    state
        .client(&device_key)
        .await?
        .create_profile(hub, name, password)
        .await
}

#[tauri::command]
pub async fn hub_unlock_profile(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    profile_id: String,
    password: String,
) -> Result<UnlockedProfile, HubError> {
    state
        .client(&device_key)
        .await?
        .unlock_profile(hub, profile_id, password)
        .await
}

#[tauri::command]
pub async fn hub_change_password(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    current: String,
    next: String,
) -> Result<(), HubError> {
    state
        .client(&device_key)
        .await?
        .change_password(hub, current, next)
        .await
}

#[tauri::command]
pub async fn hub_rename_profile(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    name: String,
) -> Result<HubProfile, HubError> {
    state.client(&device_key).await?.rename_profile(hub, name).await
}

#[tauri::command]
pub async fn hub_set_profile_butterfly(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    butterfly: String,
) -> Result<HubProfile, HubError> {
    let client = state.client(&device_key).await?;
    client.set_profile_butterfly(hub, butterfly).await
}

#[tauri::command]
pub async fn hub_locked_key(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<ProfileLock, HubError> {
    state.client(&device_key).await?.locked_key(hub).await
}

//argon2 stays off the async runtime
#[tauri::command]
pub async fn hub_open_locked_key(lock: ProfileLock, password: String) -> Result<String, HubError> {
    tokio::task::spawn_blocking(move || sampler_hub_client::open_locked_key(lock, password))
        .await
        .map_err(|e| HubError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn hub_profile_backup_key(key: String) -> Result<String, HubError> {
    sampler_hub_client::profile_backup_key(key)
}

#[tauri::command]
pub async fn hub_link_start(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<HubInvite, HubError> {
    state.client(&device_key).await?.link_start(hub).await
}

#[tauri::command]
pub async fn hub_link_watch(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Option<LinkJoining>, HubError> {
    state.client(&device_key).await?.link_watch(hub).await
}

#[tauri::command]
pub async fn hub_link_approve(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<(), HubError> {
    state.client(&device_key).await?.link_approve(hub).await
}

#[tauri::command]
pub async fn hub_link_deny(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<(), HubError> {
    state.client(&device_key).await?.link_deny(hub).await
}

#[tauri::command]
pub async fn hub_link_join(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<(), HubError> {
    state.client(&device_key).await?.link_join(hub).await
}

#[tauri::command]
pub async fn hub_link_fetch(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<LinkProgress, HubError> {
    state.client(&device_key).await?.link_fetch(hub).await
}

#[tauri::command]
pub async fn hub_lease(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    name: String,
) -> Result<bool, HubError> {
    state.client(&device_key).await?.lease(hub, name).await
}

#[tauri::command]
pub async fn hub_release(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    name: String,
) -> Result<(), HubError> {
    state.client(&device_key).await?.release(hub, name).await
}

#[tauri::command]
pub async fn hub_providers(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Vec<HubProvider>, HubError> {
    state.client(&device_key).await?.providers(hub).await
}

#[tauri::command]
pub async fn hub_start_proxy(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<ProxyInfo, HubError> {
    state.client(&device_key).await?.start_proxy(hub).await
}

#[tauri::command]
pub async fn hub_host_status(state: State<'_, HubState>) -> Result<HostStatus, String> {
    let data_dir = config::default_data_dir().map_err(host_error)?;
    //reading must not create a key
    let id = if data_dir.join(config::SECRET_KEY_FILE).exists() {
        let key = config::load_or_create_key(&data_dir).map_err(host_error)?;
        Some(key.public().to_string())
    } else {
        None
    };
    let sidecar = tauri::async_runtime::spawn_blocking(service::status)
        .await
        .map_err(host_error)?
        .map_err(host_error)?;
    let embedded = state.hosted.lock().await.as_ref().is_some_and(|h| !h.thread.is_finished());
    Ok(HostStatus {
        running: hub::is_running(&data_dir),
        installed: embedded || sidecar != service::Status::NotInstalled,
        embedded,
        id,
    })
}

//older versions ran a tray sidecar
//todo remove before merging into main
async fn remove_sidecar() -> Result<(), String> {
    let installed = tauri::async_runtime::spawn_blocking(service::status)
        .await
        .map_err(host_error)?
        .map_err(host_error)?;
    if installed == service::Status::NotInstalled {
        return Ok(());
    }
    tauri::async_runtime::spawn_blocking(service::uninstall)
        .await
        .map_err(host_error)?
        .map_err(host_error)
}

async fn wait_running(data_dir: &std::path::Path, running: bool) -> bool {
    for _ in 0..START_POLLS {
        if hub::is_running(data_dir) == running {
            return true;
        }
        tokio::time::sleep(START_POLL).await;
    }
    false
}

//stops when the app quits
#[tauri::command]
pub async fn hub_host_start(
    state: State<'_, HubState>,
    llama_state: State<'_, crate::ai::llama::LlamaState>,
) -> Result<(), String> {
    let data_dir = config::default_data_dir().map_err(host_error)?;
    let mut hosted = state.hosted.lock().await;
    if hosted.as_ref().is_some_and(|h| !h.thread.is_finished()) {
        return Ok(());
    }
    remove_sidecar().await?;
    //the sidecar lets go of the lock
    wait_running(&data_dir, false).await;
    //a hub from the cli keeps its own tray
    if hub::is_running(&data_dir) {
        return Ok(());
    }
    let (stop, stop_rx) = tokio::sync::oneshot::channel::<()>();
    let llama = llama_state.llama().clone();
    let thread = std::thread::spawn({
        let data_dir = data_dir.clone();
        move || {
            let runtime = match tokio::runtime::Runtime::new() {
                Ok(runtime) => runtime,
                Err(e) => return log::error!("hub not started: {e}"),
            };
            //hosted hub lines stay readable
            hub::init_embedded_logging();
            let result = runtime.block_on(hub::run_with_shared_llama(
                &data_dir,
                async {
                    let _ = stop_rx.await;
                },
                llama,
            ));
            if let Err(e) = result {
                log::error!("hub stopped: {e:#}");
            }
        }
    });
    *hosted = Some(Hosted { stop, thread });
    //pairing right after needs it listening
    if wait_running(&data_dir, true).await {
        Ok(())
    } else {
        Err("the hub did not start".into())
    }
}

//external process owns hub lock
pub(crate) async fn is_external_hub_running(state: &HubState, data_dir: &std::path::Path) -> bool {
    let embedded = state
        .hosted
        .lock()
        .await
        .as_ref()
        .is_some_and(|h| !h.thread.is_finished());
    !embedded && hub::is_running(data_dir)
}

//sandbox refuses downloaded executables
#[cfg(all(target_os = "macos", not(feature = "direct")))]
pub(crate) fn bundled_llama() -> Option<llama::Bundled> {
    let exe = std::env::current_exe().ok()?.with_file_name("llama-server");
    if !exe.exists() {
        log::warn!("no bundled llama-server at {}", exe.display());
        return None;
    }
    let pin: serde_json::Value =
        serde_json::from_str(include_str!("../llama-server.json")).ok()?;
    Some(llama::Bundled {
        exe,
        build: pin["build"].as_str()?.into(),
    })
}

#[cfg(not(all(target_os = "macos", not(feature = "direct"))))]
pub(crate) fn bundled_llama() -> Option<llama::Bundled> {
    None
}

#[tauri::command]
pub async fn hub_host_stop(state: State<'_, HubState>) -> Result<(), String> {
    stop_hosted(&state).await;
    remove_sidecar().await
}

//lets the hub close its connections
pub async fn stop_hosted(state: &HubState) {
    let Some(hosted) = state.hosted.lock().await.take() else {
        return;
    };
    let _ = hosted.stop.send(());
    let _ = tauri::async_runtime::spawn_blocking(move || hosted.thread.join()).await;
}

//one time link for this app to pair itself
#[tauri::command]
pub async fn hub_host_pairing_link() -> Result<String, String> {
    let data_dir = config::default_data_dir().map_err(host_error)?;
    Ok(hub::pairing_link(&data_dir)
        .map_err(host_error)?
        .to_string())
}

//the name other devices see
#[tauri::command]
pub fn hub_computer_name() -> String {
    sampler_hub::name::hostname()
}

#[tauri::command]
pub async fn hub_passkey_prepare_add(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<PasskeyAddParams, HubError> {
    state.client(&device_key).await?.passkey_prepare_add(hub)
}

#[tauri::command]
pub async fn hub_passkey_add(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    input: NewPasskey,
) -> Result<PasskeyInfo, HubError> {
    state.client(&device_key).await?.passkey_add(hub, input).await
}

#[tauri::command]
pub async fn hub_passkeys(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
) -> Result<Vec<PasskeyInfo>, HubError> {
    state.client(&device_key).await?.passkeys(hub).await
}

#[tauri::command]
pub async fn hub_remove_passkey(
    state: State<'_, HubState>,
    device_key: String,
    hub: PairedHub,
    id: String,
) -> Result<(), HubError> {
    state.client(&device_key).await?.remove_passkey(hub, id).await
}

#[tauri::command]
pub async fn hub_passkey_prepare_login(
    state: State<'_, HubState>,
    device_key: String,
) -> Result<PasskeyLoginParams, HubError> {
    state.client(&device_key).await?.passkey_prepare_login()
}

#[tauri::command]
pub async fn hub_passkey_sign_in(
    state: State<'_, HubState>,
    device_key: String,
    assertion: PasskeyAssertion,
    device_name: String,
    kind: String,
    relay_override: Option<String>,
) -> Result<PasskeySignedIn, HubError> {
    let client = state.client(&device_key).await?;
    client
        .passkey_sign_in(assertion, device_name, kind, machine_id(), relay_override)
        .await
}

//runs webauthn in system browser over loopback
#[tauri::command]
pub async fn hub_passkey_ceremony(
    app: tauri::AppHandle,
    mode: String,
    base_url: String,
    options: serde_json::Value,
) -> Result<serde_json::Value, String> {
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use tauri_plugin_opener::OpenerExt;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    if mode != "create" && mode != "get" {
        return Err("invalid passkey mode".into());
    }
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(host_error)?;
    let port = listener.local_addr().map_err(host_error)?.port();
    let mut nonce = [0u8; 16];
    getrandom::fill(&mut nonce).map_err(host_error)?;
    let state_token: String = nonce.iter().map(|b| format!("{b:02x}")).collect();
    let payload = serde_json::json!({
        "mode": mode,
        "port": port,
        "state": state_token,
        "options": options,
    });
    let encoded = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&payload).map_err(host_error)?);
    let url = format!("{}/passkey.html#{encoded}", base_url.trim_end_matches('/'));
    app.opener()
        .open_url(&url, None::<&str>)
        .map_err(host_error)?;

    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(180);
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            return Err("passkey ceremony timed out".into());
        }
        let Ok(Ok((mut stream, _))) = tokio::time::timeout(remaining, listener.accept()).await
        else {
            return Err("passkey ceremony timed out".into());
        };
        let mut buf = vec![0u8; 64 * 1024];
        let mut read = 0usize;
        let header_end = loop {
            if read >= buf.len() {
                break None;
            }
            let Ok(n) = stream.read(&mut buf[read..]).await else {
                break None;
            };
            if n == 0 {
                break None;
            }
            read += n;
            if let Some(pos) = buf[..read].windows(4).position(|w| w == b"\r\n\r\n") {
                break Some(pos + 4);
            }
        };
        let Some(head_len) = header_end else {
            continue;
        };
        let head = String::from_utf8_lossy(&buf[..head_len]);
        let first_line = head.lines().next().unwrap_or("");
        if first_line.starts_with("OPTIONS ") {
            let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nContent-Length: 0\r\n\r\n";
            let _ = stream.write_all(resp.as_bytes()).await;
            continue;
        }
        if !first_line.starts_with("POST /callback") {
            let _ = stream
                .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                .await;
            continue;
        }
        let content_len = head
            .lines()
            .find_map(|line| {
                let (k, v) = line.split_once(':')?;
                k.eq_ignore_ascii_case("content-length")
                    .then(|| v.trim().parse::<usize>().ok())
                    .flatten()
            })
            .unwrap_or(0)
            .min(64 * 1024);
        let mut body = buf[head_len..read].to_vec();
        while body.len() < content_len {
            let mut chunk = [0u8; 4096];
            let Ok(n) = stream.read(&mut chunk).await else {
                break;
            };
            if n == 0 {
                break;
            }
            body.extend_from_slice(&chunk[..n]);
        }
        let Ok(json) = serde_json::from_slice::<serde_json::Value>(&body[..body.len().min(content_len)])
        else {
            continue;
        };
        if json.get("state").and_then(|v| v.as_str()) != Some(state_token.as_str()) {
            continue;
        }
        let resp = "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Type: application/json\r\nContent-Length: 11\r\n\r\n{\"ok\":true}";
        let _ = stream.write_all(resp.as_bytes()).await;
        if json.get("ok").and_then(|v| v.as_bool()) == Some(true) {
            return Ok(json.get("data").cloned().unwrap_or(serde_json::Value::Null));
        }
        return Err(json
            .get("error")
            .and_then(|v| v.as_str())
            .unwrap_or("passkey failed")
            .to_string());
    }
}
