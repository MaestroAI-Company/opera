use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use sampler_hub::{config, llama::Llama, secrets};
use sampler_hub_client::{InstalledModel, ModelDownload};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::Mutex;

use super::err;

pub const MODELS_CHANGED_EVENT: &str = "llama-models-changed";
const EXTERNAL_HUB_ERROR: &str =
    "Sampler Hub is running externally; pair with it or stop it to run standalone models";
const WATCH_POLL: Duration = Duration::from_millis(250);

pub struct LlamaState {
    data_dir: PathBuf,
    llama: Arc<Llama>,
    watchers: Arc<Mutex<WatcherMap>>,
}

#[derive(Default)]
struct WatcherMap {
    next_id: u64,
    active: HashMap<String, u64>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LlamaDeviceInfo {
    pub total_memory: Option<u64>,
    pub disk_room: Option<u64>,
    pub state: String,
    pub backend: Option<String>,
    pub build: Option<String>,
    pub message: Option<String>,
    pub external_hub_running: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopLlamaModel {
    pub file: String,
    pub stem: String,
    pub repo: Option<String>,
    pub size: u64,
    pub mmproj_file: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopLlamaStatus {
    pub enabled: bool,
    pub state: String,
    pub backend: Option<String>,
    pub build: Option<String>,
    pub latest: Option<String>,
    pub channel: Option<String>,
    pub bundled: bool,
    pub url: Option<String>,
    pub message: Option<String>,
    pub installed: Vec<InstalledModel>,
    pub downloads: Vec<ModelDownload>,
    pub cpu: Option<f32>,
    pub memory: Option<u64>,
    pub total_memory: Option<u64>,
    pub disk_room: Option<u64>,
}

impl LlamaState {
    pub fn new() -> Result<Self, String> {
        let data_dir = config::default_data_dir().map_err(err)?;
        let http = secrets::http_client().map_err(err)?;
        let llama = Llama::new(&data_dir, http);
        if let Some(bundled) = crate::hub::bundled_llama() {
            llama.use_bundled(bundled);
        }
        Ok(Self {
            data_dir,
            llama,
            watchers: Arc::new(Mutex::new(WatcherMap::default())),
        })
    }

    pub fn llama(&self) -> &Arc<Llama> {
        &self.llama
    }

    fn models_dir(&self) -> PathBuf {
        self.data_dir.join("llama").join("models")
    }

    async fn watch_download(&self, app: AppHandle, local_file: String) {
        let watch_id = {
            let mut watchers = self.watchers.lock().await;
            watchers.next_id += 1;
            let id = watchers.next_id;
            watchers.active.insert(local_file.clone(), id);
            id
        };
        let llama = self.llama.clone();
        let watchers = self.watchers.clone();
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(WATCH_POLL).await;
                let done = {
                    let status = llama.status();
                    match status.downloads.iter().find(|d| d.file == local_file) {
                        Some(d) => d.error.is_some(),
                        None => true,
                    }
                };
                if done {
                    let mut guard = watchers.lock().await;
                    if guard.active.get(&local_file).copied() == Some(watch_id) {
                        guard.active.remove(&local_file);
                        drop(guard);
                        let _ = app.emit(MODELS_CHANGED_EVENT, ());
                    }
                    break;
                }
            }
        });
    }

    async fn clear_watcher(&self, local_file: &str) {
        self.watchers.lock().await.active.remove(local_file);
    }
}

pub(crate) fn model_stem(file: &str) -> &str {
    file.strip_suffix(".gguf").unwrap_or(file)
}

fn collapse_shard(name: &str) -> Option<String> {
    let (rest, total) = name.strip_suffix(".gguf")?.rsplit_once("-of-")?;
    let (stem, index) = rest.rsplit_once('-')?;
    let five_digits = |s: &str| s.len() == 5 && s.bytes().all(|b| b.is_ascii_digit());
    if !stem.is_empty() && five_digits(index) && five_digits(total) {
        Some(format!("{stem}.gguf"))
    } else {
        None
    }
}

//preserve unsafe paths for validation
pub(crate) fn normalize_model_file(file: &str) -> String {
    if !file.is_empty()
        && !file.starts_with('/')
        && !file.contains('\\')
        && file
            .split('/')
            .all(|seg| !seg.is_empty() && !seg.starts_with('.'))
    {
        let last = file.rsplit('/').next().unwrap_or(file);
        collapse_shard(last).unwrap_or_else(|| last.to_string())
    } else {
        file.to_string()
    }
}

pub(crate) fn find_mmproj(models_dir: &Path, file: &str) -> Option<String> {
    let folder = models_dir.join(model_stem(file));
    let entries = std::fs::read_dir(folder).ok()?;
    entries.flatten().find_map(|entry| {
        let name = entry.file_name().to_string_lossy().into_owned();
        (name.starts_with("mmproj-") && name.ends_with(".gguf")).then_some(name)
    })
}

pub(crate) fn build_installed_models(
    models_dir: &Path,
    installed: Vec<InstalledModel>,
) -> Vec<DesktopLlamaModel> {
    installed
        .into_iter()
        .map(|model| {
            let stem = model_stem(&model.file).to_string();
            let mmproj_file = find_mmproj(models_dir, &model.file);
            DesktopLlamaModel {
                file: model.file,
                stem,
                repo: model.repo,
                size: model.size,
                mmproj_file,
            }
        })
        .collect()
}

fn build_desktop_status(llama: &Llama) -> DesktopLlamaStatus {
    let status = llama.status();
    DesktopLlamaStatus {
        enabled: llama.is_enabled(),
        state: status.state,
        backend: status.backend,
        build: status.build,
        latest: status.latest,
        channel: status.channel,
        bundled: status.bundled,
        url: llama.base_url(),
        message: status.message,
        installed: status
            .installed
            .into_iter()
            .map(|m| InstalledModel {
                file: m.file,
                size: m.size,
                repo: m.repo,
            })
            .collect(),
        downloads: status
            .downloads
            .into_iter()
            .map(|d| ModelDownload {
                repo: d.repo,
                file: d.file,
                received: d.received,
                total: d.total,
                error: d.error,
            })
            .collect(),
        cpu: status.usage.map(|u| u.cpu),
        memory: status.usage.map(|u| u.memory),
        total_memory: status.total_memory,
        disk_room: status.disk_room,
    }
}

fn check_external_hub(external_running: bool) -> Result<(), String> {
    if external_running {
        Err(EXTERNAL_HUB_ERROR.into())
    } else {
        Ok(())
    }
}

fn apply_desktop_configure(llama: &Arc<Llama>, enabled: bool, context_length: u32, external_running: bool) {
    //avoid spawning beside external hub
    if external_running && enabled {
        return;
    }
    llama.configure_desktop(enabled, context_length);
}

#[tauri::command]
pub async fn llama_device_info(
    state: State<'_, LlamaState>,
    hub_state: State<'_, crate::hub::HubState>,
) -> Result<LlamaDeviceInfo, String> {
    let external_hub_running = crate::hub::is_external_hub_running(&hub_state, &state.data_dir).await;
    let llama = state.llama.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let status = llama.status();
        LlamaDeviceInfo {
            total_memory: status.total_memory,
            disk_room: status.disk_room,
            state: status.state,
            backend: status.backend,
            build: status.build,
            message: status.message,
            external_hub_running,
        }
    })
    .await
    .map_err(err)
}

#[tauri::command]
pub async fn llama_installed(state: State<'_, LlamaState>) -> Result<Vec<DesktopLlamaModel>, String> {
    let llama = state.llama.clone();
    let models_dir = state.models_dir();
    tauri::async_runtime::spawn_blocking(move || {
        let installed = llama
            .installed()
            .into_iter()
            .map(|m| InstalledModel {
                file: m.file,
                size: m.size,
                repo: m.repo,
            })
            .collect();
        build_installed_models(&models_dir, installed)
    })
    .await
    .map_err(err)
}

#[tauri::command]
pub async fn llama_status(state: State<'_, LlamaState>) -> Result<DesktopLlamaStatus, String> {
    let llama = state.llama.clone();
    tauri::async_runtime::spawn_blocking(move || build_desktop_status(&llama))
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn llama_download(
    app: AppHandle,
    state: State<'_, LlamaState>,
    hub_state: State<'_, crate::hub::HubState>,
    repo: String,
    file: String,
    mmproj_file: Option<String>,
) -> Result<(), String> {
    let external = crate::hub::is_external_hub_running(&hub_state, &state.data_dir).await;
    check_external_hub(external)?;
    let local_file = normalize_model_file(&file);
    state
        .llama
        .download_for_desktop(repo, file, mmproj_file)
        .map_err(err)?;
    state.watch_download(app, local_file).await;
    Ok(())
}

#[tauri::command]
pub async fn llama_cancel(
    app: AppHandle,
    state: State<'_, LlamaState>,
    hub_state: State<'_, crate::hub::HubState>,
    file: String,
) -> Result<(), String> {
    let external = crate::hub::is_external_hub_running(&hub_state, &state.data_dir).await;
    check_external_hub(external)?;
    let local_file = normalize_model_file(&file);
    state.clear_watcher(&local_file).await;
    state.llama.cancel(&local_file).map_err(err)?;
    let _ = app.emit(MODELS_CHANGED_EVENT, ());
    Ok(())
}

#[tauri::command]
pub async fn llama_delete(
    app: AppHandle,
    state: State<'_, LlamaState>,
    hub_state: State<'_, crate::hub::HubState>,
    file: String,
) -> Result<(), String> {
    let external = crate::hub::is_external_hub_running(&hub_state, &state.data_dir).await;
    check_external_hub(external)?;
    let local_file = normalize_model_file(&file);
    let llama = state.llama.clone();
    tauri::async_runtime::spawn_blocking(move || llama.delete(&local_file))
        .await
        .map_err(err)?
        .map_err(err)?;
    let _ = app.emit(MODELS_CHANGED_EVENT, ());
    Ok(())
}

#[tauri::command]
pub async fn llama_configure(
    state: State<'_, LlamaState>,
    hub_state: State<'_, crate::hub::HubState>,
    enabled: bool,
    context_length: u32,
) -> Result<(), String> {
    let external = crate::hub::is_external_hub_running(&hub_state, &state.data_dir).await;
    apply_desktop_configure(&state.llama, enabled, context_length, external);
    Ok(())
}

#[tauri::command]
pub async fn llama_ensure_running(
    state: State<'_, LlamaState>,
    hub_state: State<'_, crate::hub::HubState>,
) -> Result<String, String> {
    let external = crate::hub::is_external_hub_running(&hub_state, &state.data_dir).await;
    check_external_hub(external)?;
    state.llama.ensure_ready().await.map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_nested_remote_paths_to_basename() {
        assert_eq!(normalize_model_file("model.gguf"), "model.gguf");
        assert_eq!(normalize_model_file("Q4_K_M/model-Q4_K_M.gguf"), "model-Q4_K_M.gguf");
        assert_eq!(normalize_model_file("a/b/c.gguf"), "c.gguf");
        assert_eq!(normalize_model_file("Q4/model-00001-of-00002.gguf"), "model.gguf");
        assert_eq!(normalize_model_file("model-00002-of-00005.gguf"), "model.gguf");
        //unsafe paths stay intact for validation
        assert_eq!(normalize_model_file("../evil.gguf"), "../evil.gguf");
        assert_eq!(normalize_model_file("/abs/model.gguf"), "/abs/model.gguf");
        assert_eq!(normalize_model_file("dir\\model.gguf"), "dir\\model.gguf");
        assert_eq!(normalize_model_file("dir/.hidden.gguf"), "dir/.hidden.gguf");
        assert_eq!(normalize_model_file("dir//model.gguf"), "dir//model.gguf");
    }

    #[test]
    fn extracts_gguf_stem() {
        assert_eq!(model_stem("Qwen3.5-0.8B-Q4_0.gguf"), "Qwen3.5-0.8B-Q4_0");
        assert_eq!(model_stem("model.gguf"), "model");
        assert_eq!(model_stem("no_ext"), "no_ext");
    }

    #[test]
    fn external_hub_guard_blocks_mutations() {
        assert!(check_external_hub(false).is_ok());
        let err = check_external_hub(true).unwrap_err();
        assert_eq!(err, EXTERNAL_HUB_ERROR);
    }

    #[test]
    fn maps_installed_models_with_optional_mmproj() {
        let dir = std::env::temp_dir().join(format!("opera-llama-dto-{}", std::process::id()));
        let models_dir = dir.join("llama").join("models");
        let mm_folder = models_dir.join("gemma-4-E2B-it-Q4_0");
        std::fs::create_dir_all(&mm_folder).unwrap();
        std::fs::write(mm_folder.join("gemma-4-E2B-it-Q4_0.gguf"), [0u8; 4]).unwrap();
        std::fs::write(mm_folder.join("mmproj-gemma-4-E2B-it-Q4_0.gguf"), [0u8; 4]).unwrap();

        let mapped = build_installed_models(
            &models_dir,
            vec![
                InstalledModel {
                    file: "gemma-4-E2B-it-Q4_0.gguf".into(),
                    size: 1234,
                    repo: Some("ggml-org/gemma-4-E2B-it-GGUF".into()),
                },
                InstalledModel {
                    file: "Qwen3.5-0.8B-Q4_0.gguf".into(),
                    size: 5678,
                    repo: None,
                },
            ],
        );

        assert_eq!(
            mapped,
            vec![
                DesktopLlamaModel {
                    file: "gemma-4-E2B-it-Q4_0.gguf".into(),
                    stem: "gemma-4-E2B-it-Q4_0".into(),
                    repo: Some("ggml-org/gemma-4-E2B-it-GGUF".into()),
                    size: 1234,
                    mmproj_file: Some("mmproj-gemma-4-E2B-it-Q4_0.gguf".into()),
                },
                DesktopLlamaModel {
                    file: "Qwen3.5-0.8B-Q4_0.gguf".into(),
                    stem: "Qwen3.5-0.8B-Q4_0".into(),
                    repo: None,
                    size: 5678,
                    mmproj_file: None,
                },
            ]
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn configure_skips_enabling_when_external_hub_runs() {
        let dir = std::env::temp_dir().join(format!("opera-llama-ext-{}", std::process::id()));
        let llama = Llama::new(&dir, secrets::http_client().unwrap());
        apply_desktop_configure(&llama, true, 16384, true);
        assert!(!llama.is_enabled());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn desktop_status_serializes_camel_case_fields() {
        let dir = std::env::temp_dir().join(format!("opera-llama-status-{}", std::process::id()));
        let llama = Llama::new(&dir, secrets::http_client().unwrap());
        let status = build_desktop_status(&llama);
        let json = serde_json::to_value(&status).unwrap();
        assert_eq!(json["enabled"], false);
        assert_eq!(json["state"], "idle");
        assert!(json.get("totalMemory").is_some());
        assert!(json.get("diskRoom").is_some());
        assert!(json["url"].is_null());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
