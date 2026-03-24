use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

/// Открыть URL в отдельном окне Tauri (встроенный браузер)
#[tauri::command]
pub async fn open_resource_window(
    url: String,
    title: String,
    app: AppHandle,
) -> Result<(), String> {
    let window_label = format!("resource-{}", Uuid::new_v4().simple());

    let parsed_url: tauri::Url = url
        .parse()
        .map_err(|e| format!("Неверный URL {}: {}", url, e))?;

    WebviewWindowBuilder::new(
        &app,
        &window_label,
        WebviewUrl::External(parsed_url),
    )
    .title(&title)
    .inner_size(1200.0, 800.0)
    .min_inner_size(800.0, 600.0)
    .resizable(true)
    .build()
    .map_err(|e| format!("Ошибка открытия окна: {}", e))?;

    Ok(())
}
