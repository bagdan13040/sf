use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

/// Глобальное состояние Flask процесса
pub static FLASK_PROCESS: Mutex<Option<Child>> = Mutex::new(None);

/// Найти Python в системе
fn find_python() -> Option<String> {
    for python in &["python", "python3", "py"] {
        if let Ok(output) = Command::new(python).arg("--version").output() {
            if output.status.success() {
                return Some(python.to_string());
            }
        }
    }
    None
}

/// Получить корневую папку проекта (parent of src-tauri/target/...)
/// В dev режиме exe находится в src-tauri/target/debug/ai-editor.exe
/// Нам нужна папка e:/sf1/ai-editor/
fn get_project_root() -> Option<PathBuf> {
    // В dev режиме — ищем по переменной окружения или cargo manifest
    if let Ok(manifest) = std::env::var("CARGO_MANIFEST_DIR") {
        // CARGO_MANIFEST_DIR = e:/sf1/ai-editor/src-tauri
        let path = PathBuf::from(manifest);
        return path.parent().map(|p| p.to_path_buf());
    }

    // В production — рядом с exe
    if let Ok(exe) = std::env::current_exe() {
        // exe: e:/sf1/ai-editor/src-tauri/target/release/ai-editor.exe
        // нам нужен e:/sf1/ai-editor/
        let mut path = exe;
        for _ in 0..4 {
            path = path.parent()?.to_path_buf();
        }
        return Some(path);
    }

    None
}

/// Запустить Flask сервер как subprocess
pub async fn start_flask() -> Result<(), String> {
    // Если уже запущен — пропускаем
    {
        let lock = FLASK_PROCESS.lock().map_err(|e| e.to_string())?;
        if lock.is_some() {
            return Ok(());
        }
    }

    let python = find_python().ok_or_else(|| "Python не найден в PATH".to_string())?;

    let project_root = get_project_root()
        .ok_or_else(|| "Не удалось определить корень проекта".to_string())?;

    let backend_dir = project_root.join("backend");
    let search_agent_dir = project_root.join("search_agent");

    // PYTHONPATH включает корень проекта и search_agent
    // На Windows разделитель PATH — ';', на Unix — ':'
    let python_path = std::env::join_paths([&project_root, &search_agent_dir])
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| format!("{};{}", project_root.display(), search_agent_dir.display()));

    println!("[Tauri] Запуск Flask из {:?}", backend_dir);
    println!("[Tauri] Python: {}", python);
    println!("[Tauri] PYTHONPATH: {}", python_path);

    let child = Command::new(&python)
        .arg("app.py")
        .current_dir(&backend_dir)
        .env("PYTHONPATH", &python_path)
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|e| format!("Ошибка запуска Flask: {}", e))?;

    {
        let mut lock = FLASK_PROCESS.lock().map_err(|e| e.to_string())?;
        *lock = Some(child);
    }

    // Ждём готовности Flask (до 30 секунд)
    wait_for_flask_ready().await?;

    println!("[Tauri] Flask готов на http://localhost:5000");
    Ok(())
}

/// Остановить Flask процесс
pub fn stop_flask() {
    if let Ok(mut lock) = FLASK_PROCESS.lock() {
        if let Some(mut child) = lock.take() {
            println!("[Tauri] Остановка Flask...");
            let _ = child.kill();
            let _ = child.wait();
            println!("[Tauri] Flask остановлен");
        }
    }
}

/// Проверить статус Flask
pub fn is_flask_running() -> bool {
    FLASK_PROCESS
        .lock()
        .map(|lock| lock.is_some())
        .unwrap_or(false)
}

/// Ждать пока Flask не ответит на /api
async fn wait_for_flask_ready() -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|e| e.to_string())?;

    for attempt in 1..=30 {
        tokio::time::sleep(Duration::from_secs(1)).await;

        match client.get("http://localhost:5000/api").send().await {
            Ok(resp) if resp.status().is_success() || resp.status().as_u16() == 404 => {
                return Ok(());
            }
            _ => {
                println!("[Tauri] Попытка {}/30: Flask ещё не готов...", attempt);
            }
        }
    }

    Err("Flask не запустился за 30 секунд".to_string())
}
