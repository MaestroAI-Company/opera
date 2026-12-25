#[cfg(desktop)]
mod ai;
#[cfg(target_os = "macos")]
mod apple_fm;
#[cfg(target_os = "macos")]
mod macos_location;
#[cfg(desktop)]
mod haptics;
#[cfg(desktop)]
mod hub;
//sandbox allows only this login api
#[cfg(all(target_os = "macos", not(feature = "direct")))]
mod login_item;
#[cfg(all(desktop, feature = "direct"))]
mod overlay_window;
#[cfg(all(desktop, feature = "direct"))]
mod overlay_stage;
#[cfg(desktop)]
mod settings_window;
#[cfg(desktop)]
mod tray;
#[cfg(all(desktop, feature = "direct"))]
mod updater;
mod webview_task;

//login launch stays in tray
#[cfg(desktop)]
const HIDDEN_ARG: &str = "--hidden";

//webview data sits in the company folder like the hub
#[cfg(windows)]
fn webview_data_dir(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    let company = app.path().local_data_dir().ok()?.join("MaestroAI-Company");
    let dir = company.join("Opera").join("data");
    let old = app.path().app_local_data_dir().ok()?;
    if !dir.exists() && old.exists() {
        let moved =
            std::fs::create_dir_all(dir.parent()?).and_then(|_| std::fs::rename(&old, &dir));
        //an instance still open keeps the old folder
        if let Err(e) = moved {
            log::warn!("app data stays in {}: {e}", old.display());
            return Some(old);
        }
    }
    Some(dir)
}

#[cfg(all(desktop, feature = "direct", target_os = "linux"))]
pub use updater::install_appimage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    //must arm windows before they are built
    #[cfg(target_os = "linux")]
    {
        builder = builder.plugin(tauri_plugin_wayland_nvidia_quirk::init());
    }

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| tray::show_main(app)))
            .manage(hub::HubState::default());
    }

    //app store build skips these
    #[cfg(all(desktop, feature = "direct"))]
    {
        builder = builder
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec![HIDDEN_ARG]),
            ));
    }

    builder = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_oauth::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            webview_task::webview_task,
            #[cfg(desktop)]
            settings_window::open_settings_window,
            #[cfg(desktop)]
            haptics::haptic_feedback,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_resize,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_hide,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_hold,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_configure,
            #[cfg(all(desktop, not(feature = "direct")))]
            tray::overlay_configure,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_forward_notice,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_set_pinned,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_drag,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_open_conversation,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_window::overlay_show_main,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_stage::stage_select,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_stage::stage_crop,
            #[cfg(all(desktop, feature = "direct"))]
            ai::detector::stage_prepare_detector,
            #[cfg(all(desktop, feature = "direct"))]
            ai::detector::stage_detect,
            #[cfg(desktop)]
            ai::bridge::ort_load,
            #[cfg(desktop)]
            ai::bridge::ort_run,
            #[cfg(desktop)]
            ai::bridge::ort_release,
            #[cfg(desktop)]
            ai::files::models_download,
            #[cfg(desktop)]
            ai::files::models_remove,
            #[cfg(desktop)]
            ai::files::models_read_text,
            #[cfg(desktop)]
            ai::whisper::whisper_installed,
            #[cfg(desktop)]
            ai::whisper::whisper_download,
            #[cfg(desktop)]
            ai::whisper::whisper_delete,
            #[cfg(desktop)]
            ai::whisper::whisper_load,
            #[cfg(desktop)]
            ai::whisper::whisper_release,
            #[cfg(desktop)]
            ai::whisper::whisper_transcribe,
            #[cfg(desktop)]
            ai::llama::llama_device_info,
            #[cfg(desktop)]
            ai::llama::llama_installed,
            #[cfg(desktop)]
            ai::llama::llama_status,
            #[cfg(desktop)]
            ai::llama::llama_download,
            #[cfg(desktop)]
            ai::llama::llama_cancel,
            #[cfg(desktop)]
            ai::llama::llama_delete,
            #[cfg(desktop)]
            ai::llama::llama_configure,
            #[cfg(desktop)]
            ai::llama::llama_ensure_running,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_stage::stage_screen_access,
            #[cfg(all(desktop, feature = "direct"))]
            overlay_stage::stage_open_screen_settings,
            #[cfg(desktop)]
            hub::hub_device_id,
            #[cfg(desktop)]
            hub::hub_pair,
            #[cfg(desktop)]
            hub::hub_status,
            #[cfg(desktop)]
            hub::hub_unpair,
            #[cfg(desktop)]
            hub::hub_devices,
            #[cfg(desktop)]
            hub::hub_rename_device,
            hub::hub_rename_hub,
            #[cfg(desktop)]
            hub::hub_remove_device,
            #[cfg(desktop)]
            hub::hub_push,
            #[cfg(desktop)]
            hub::hub_pull,
            #[cfg(desktop)]
            hub::hub_watch,
            #[cfg(desktop)]
            hub::hub_set_profile,
            #[cfg(desktop)]
            hub::hub_clear_profile,
            #[cfg(desktop)]
            hub::hub_profiles,
            #[cfg(desktop)]
            hub::hub_remove_profile,
            #[cfg(desktop)]
            hub::hub_set_profile_role,
            #[cfg(desktop)]
            hub::hub_mcp_overview,
            #[cfg(desktop)]
            hub::hub_mcp_manage,
            #[cfg(desktop)]
            hub::hub_create_profile,
            #[cfg(desktop)]
            hub::hub_unlock_profile,
            #[cfg(desktop)]
            hub::hub_change_password,
            #[cfg(desktop)]
            hub::hub_rename_profile,
            hub::hub_set_profile_butterfly,
            #[cfg(desktop)]
            hub::hub_locked_key,
            #[cfg(desktop)]
            hub::hub_open_locked_key,
            #[cfg(desktop)]
            hub::hub_profile_backup_key,
            #[cfg(desktop)]
            hub::hub_link_start,
            #[cfg(desktop)]
            hub::hub_link_watch,
            #[cfg(desktop)]
            hub::hub_link_approve,
            #[cfg(desktop)]
            hub::hub_link_deny,
            #[cfg(desktop)]
            hub::hub_link_join,
            #[cfg(desktop)]
            hub::hub_link_fetch,
            #[cfg(desktop)]
            hub::hub_lease,
            #[cfg(desktop)]
            hub::hub_release,
            #[cfg(desktop)]
            hub::hub_providers,
            #[cfg(desktop)]
            hub::hub_start_proxy,
            #[cfg(desktop)]
            hub::hub_host_status,
            #[cfg(desktop)]
            hub::hub_host_start,
            #[cfg(desktop)]
            hub::hub_host_stop,
            #[cfg(desktop)]
            hub::hub_host_pairing_link,
            #[cfg(desktop)]
            hub::hub_pair_with_code,
            #[cfg(desktop)]
            hub::hub_invite,
            #[cfg(desktop)]
            hub::hub_invite_watch,
            #[cfg(desktop)]
            hub::hub_qr_svg,
            #[cfg(desktop)]
            hub::hub_models_catalog,
            #[cfg(desktop)]
            hub::hub_models_search,
            #[cfg(desktop)]
            hub::hub_models_files,
            #[cfg(desktop)]
            hub::hub_models_download,
            #[cfg(desktop)]
            hub::hub_models_cancel,
            hub::hub_models_update,
            hub::hub_models_check,
            hub::hub_logs,
            #[cfg(desktop)]
            hub::hub_models_delete,
            #[cfg(desktop)]
            hub::hub_models_status,
            #[cfg(desktop)]
            hub::hub_mcp_json,
            #[cfg(desktop)]
            hub::hub_settings,
            #[cfg(desktop)]
            hub::hub_set_settings,
            #[cfg(desktop)]
            hub::hub_nearby,
            hub::hub_nearby_profiles,
            hub::hub_sign_in,
            #[cfg(desktop)]
            hub::hub_update,
            hub::hub_check_update,
            #[cfg(desktop)]
            hub::hub_install_update,
            #[cfg(desktop)]
            hub::hub_computer_name,
            #[cfg(desktop)]
            hub::hub_passkey_prepare_add,
            #[cfg(desktop)]
            hub::hub_passkey_add,
            #[cfg(desktop)]
            hub::hub_passkeys,
            #[cfg(desktop)]
            hub::hub_remove_passkey,
            #[cfg(desktop)]
            hub::hub_passkey_prepare_login,
            #[cfg(desktop)]
            hub::hub_passkey_sign_in,
            #[cfg(desktop)]
            hub::hub_passkey_ceremony,
            #[cfg(target_os = "macos")]
            apple_fm::afm_info,
            #[cfg(target_os = "macos")]
            apple_fm::afm_generate,
            #[cfg(target_os = "macos")]
            apple_fm::afm_abort,
            #[cfg(target_os = "macos")]
            macos_location::macos_location_has_permission,
            #[cfg(target_os = "macos")]
            macos_location::macos_location_request_permission,
            #[cfg(target_os = "macos")]
            macos_location::macos_location_get_position,
            #[cfg(all(desktop, feature = "direct"))]
            updater::app_update_install,
            #[cfg(all(target_os = "macos", not(feature = "direct")))]
            login_item::login_item_is_enabled,
            #[cfg(all(target_os = "macos", not(feature = "direct")))]
            login_item::login_item_set,
        ])
        .setup(|app| {
            #[cfg(desktop)]
            {
                use tauri::Manager;
                app.manage(ai::llama::LlamaState::new()?);
            }
            //built here to choose where its data lives
            let config = app
                .config()
                .app
                .windows
                .first()
                .cloned()
                .expect("main window config");
            #[allow(unused_mut)]
            let mut main = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
            #[cfg(windows)]
            if let Some(dir) = webview_data_dir(app.handle()) {
                main = main.data_directory(dir);
            }
            //login launch needs no window
            #[cfg(desktop)]
            if std::env::args().any(|a| a == HIDDEN_ARG) {
                main = main.visible(false);
            }
            #[allow(unused_variables)]
            let main_window = main.build()?;

            //settings window never outlives the main one
            #[cfg(desktop)]
            {
                use tauri::Manager;
                let handle = app.handle().clone();
                let guard = main_window.clone();
                main_window.on_window_event(move |event| {
                    //tray keeps the overlay shortcut alive
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        if tray::CLOSE_TO_TRAY.load(std::sync::atomic::Ordering::SeqCst) {
                            api.prevent_close();
                            let _ = guard.hide();
                        }
                    }
                    if matches!(event, tauri::WindowEvent::Destroyed) {
                        //prevent hidden windows leaking on exit
                        for label in ["settings", "overlay"] {
                            if let Some(window) = handle.get_webview_window(label) {
                                let _ = window.destroy();
                            }
                        }
                    }
                });

                tray::setup(app.handle())?;

                let warmup_handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    //avoid competing with main window mount
                    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                    let _ = settings_window::warmup_settings_window(&warmup_handle);
                    //shortcut may be taken by another app
                    #[cfg(feature = "direct")]
                    if let Err(e) = overlay_window::setup(&warmup_handle) {
                        log::warn!("overlay unavailable: {e}");
                    }
                });
            }

            #[cfg(any(target_os = "windows", target_os = "linux"))]
            {
                use tauri::Manager;
                let window = app.get_webview_window("main").unwrap();
                window.set_decorations(false).unwrap();
            }

            //webkitgtk denies permissions by default
            #[cfg(target_os = "linux")]
            {
                use tauri::Manager;
                let window = app.get_webview_window("main").unwrap();
                window.with_webview(|webview| {
                    use webkit2gtk::glib::object::ObjectExt;
                    use webkit2gtk::{
                        GeolocationPermissionRequest, NotificationPermissionRequest,
                        PermissionRequestExt, SettingsExt, UserMediaPermissionRequest, WebViewExt,
                    };

                    let webview = webview.inner();
                    //expose getusermedia on old webkitgtk
                    if let Some(settings) = WebViewExt::settings(&webview) {
                        settings.set_enable_media_stream(true);
                    }

                    webview.connect_permission_request(|_, request| {
                        let known = request.is::<UserMediaPermissionRequest>()
                            || request.is::<GeolocationPermissionRequest>()
                            || request.is::<NotificationPermissionRequest>();
                        if known {
                            //os prompt is the real gate
                            request.allow();
                        }
                        known
                    });
                })?;
            }

            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                app.deep_link().register_all()?;
            }

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        //the hub network logs every packet
                        .filter(|meta| {
                            const NOISY: [&str; 6] = [
                                "iroh",
                                "noq",
                                "netwatch",
                                "portmapper",
                                "tracing::span",
                                "hickory",
                            ];
                            meta.level() <= log::Level::Warn
                                || !NOISY.iter().any(|t| meta.target().starts_with(t))
                        })
                        .build(),
                )?;
            }
            Ok(())
        });

    builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app_handle, _event| {
            #[cfg(desktop)]
            if matches!(_event, tauri::RunEvent::Exit) {
                use tauri::Manager;
                tauri::async_runtime::block_on(hub::stop_hosted(
                    &_app_handle.state::<hub::HubState>(),
                ));
                _app_handle
                    .state::<ai::llama::LlamaState>()
                    .llama()
                    .stop_server();
            }
        });
}
