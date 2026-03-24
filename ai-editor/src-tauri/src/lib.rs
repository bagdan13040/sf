mod commands;
pub mod process;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            // Запускаем Flask в фоне при старте приложения
            let _app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                println!("[Tauri] Инициализация Flask backend...");
                match process::start_flask().await {
                    Ok(_) => println!("[Tauri] Flask backend запущен успешно"),
                    Err(e) => eprintln!("[Tauri] Ошибка запуска Flask: {}", e),
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                // Останавливаем Flask при закрытии главного окна
                if window.label() == "main" {
                    process::stop_flask();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Управление Flask subprocess
            commands::subprocess::launch_flask,
            commands::subprocess::stop_flask,
            commands::subprocess::get_flask_status,
            // Файловые операции
            commands::file_ops::get_app_data_dir,
            commands::file_ops::read_document,
            commands::file_ops::write_document,
            commands::file_ops::list_documents,
            commands::file_ops::delete_document,
            // Встроенный браузер
            commands::browser::open_resource_window,
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска Tauri приложения");
}
