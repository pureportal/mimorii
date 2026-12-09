use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "app.mimorii.signin";

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("native-sign-in")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin(PLUGIN_IDENTIFIER, "NativeSignInPlugin")?;
            Ok(())
        })
        .build()
}
