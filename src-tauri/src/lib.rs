use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn save_text_file(
  app: tauri::AppHandle,
  default_name: String,
  contents: String,
) -> Result<bool, String> {
  let selected = app
    .dialog()
    .file()
    .set_file_name(default_name)
    .add_filter("Knotdoku save", &["json"])
    .blocking_save_file();
  let Some(file_path) = selected else {
    return Ok(false);
  };
  let path = file_path
    .as_path()
    .ok_or_else(|| "The selected save path is not available on this device.".to_string())?;
  std::fs::write(path, contents).map_err(|error| error.to_string())?;
  Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_clipboard_manager::init())
    .plugin(tauri_plugin_dialog::init())
    .invoke_handler(tauri::generate_handler![save_text_file])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
