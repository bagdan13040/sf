use crate::process;

/// Запустить Flask вручную (на случай если автостарт не сработал)
#[tauri::command]
pub async fn launch_flask() -> Result<String, String> {
    match process::start_flask().await {
        Ok(_)  => Ok("Flask запущен".to_string()),
        Err(e) => Err(e),
    }
}

/// Остановить Flask
#[tauri::command]
pub fn stop_flask() -> Result<String, String> {
    process::stop_flask();
    Ok("Flask остановлен".to_string())
}

/// Получить статус Flask
#[tauri::command]
pub fn get_flask_status() -> bool {
    process::is_flask_running()
}
