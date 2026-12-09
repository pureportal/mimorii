#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(all(feature = "client-app", feature = "mobile-agent"))]
    compile_error!("Mimorii Client and Agent features cannot be enabled together");
    let builder = tauri::Builder::default();
    #[cfg(feature = "client-app")]
    let builder = builder.plugin(tauri_plugin_push::init());
    #[cfg(feature = "client-app")]
    let builder = builder.plugin(tauri_plugin_native_sign_in::init());
    #[cfg(all(feature = "client-app", target_os = "android"))]
    let builder = builder.plugin(tauri_plugin_pureportal_play_billing::init_for_server(
        pureportal_billing::catalog::app("mimorii").expect("Mimorii is in the billing catalogue"),
        pureportal_billing::DEFAULT_HUB_URL,
    ));
    #[cfg(feature = "mobile-agent")]
    let builder = builder.plugin(tauri_plugin_agent_mobile::init());
    #[cfg(all(feature = "mobile-agent", mobile))]
    let builder = builder.plugin(tauri_plugin_barcode_scanner::init());
    builder
        .run(tauri::generate_context!())
        .expect("failed to run Mimorii");
}
