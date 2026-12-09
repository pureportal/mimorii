const COMMANDS: &[&str] = &[
    "authorize",
    "save_refresh_token",
    "load_refresh_token",
    "clear_refresh_token",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
