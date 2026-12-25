#[tauri::command]
pub fn haptic_feedback(app: tauri::AppHandle, pattern: Option<String>) {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{
            NSHapticFeedbackManager, NSHapticFeedbackPattern, NSHapticFeedbackPerformanceTime,
            NSHapticFeedbackPerformer,
        };

        let chosen = match pattern.as_deref() {
            Some("alignment") => NSHapticFeedbackPattern::Alignment,
            Some("generic") => NSHapticFeedbackPattern::Generic,
            _ => NSHapticFeedbackPattern::LevelChange,
        };

        //appkit feedback must run on main thread
        let _ = app.run_on_main_thread(move || {
            let performer = NSHapticFeedbackManager::defaultPerformer();
            performer.performFeedbackPattern_performanceTime(
                chosen,
                NSHapticFeedbackPerformanceTime::Now,
            );
        });
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, pattern);
    }
}
