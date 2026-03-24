use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::AppHandle;

#[derive(Serialize, Deserialize, Debug)]
pub struct FileInfo {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub modified: u64,
}

/// Получить путь к папке документов приложения (AppData/Roaming/AIEditor/documents)
#[tauri::command]
pub async fn get_app_data_dir(app: AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;

    let docs_dir = data_dir.join("documents");
    std::fs::create_dir_all(&docs_dir).map_err(|e| e.to_string())?;

    Ok(docs_dir.to_string_lossy().to_string())
}

/// Прочитать документ (plaintext или json)
#[tauri::command]
pub async fn read_document(path: String) -> Result<String, String> {
    let path = PathBuf::from(&path);
    std::fs::read_to_string(&path).map_err(|e| format!("Ошибка чтения {}: {}", path.display(), e))
}

/// Записать/сохранить документ
#[tauri::command]
pub async fn write_document(path: String, content: String) -> Result<(), String> {
    let path = PathBuf::from(&path);

    // Создать промежуточные папки если нужно
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Ошибка создания папки: {}", e))?;
    }

    std::fs::write(&path, content)
        .map_err(|e| format!("Ошибка записи {}: {}", path.display(), e))
}

/// Получить список документов в папке
#[tauri::command]
pub async fn list_documents(dir: String) -> Result<Vec<FileInfo>, String> {
    let dir = PathBuf::from(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    let entries = std::fs::read_dir(&dir)
        .map_err(|e| format!("Ошибка чтения папки: {}", e))?;

    let mut files = Vec::new();
    for entry in entries.flatten() {
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        if !meta.is_file() {
            continue;
        }

        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        files.push(FileInfo {
            name: entry.file_name().to_string_lossy().to_string(),
            path: entry.path().to_string_lossy().to_string(),
            size: meta.len(),
            modified,
        });
    }

    // Сортируем по дате изменения (новые первые)
    files.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(files)
}

/// Удалить документ
#[tauri::command]
pub async fn delete_document(path: String) -> Result<(), String> {
    let path = PathBuf::from(&path);
    std::fs::remove_file(&path)
        .map_err(|e| format!("Ошибка удаления {}: {}", path.display(), e))
}
