// DotaScope Coach — backend Tauri 2 (Fase 0, esqueleto).
// - Ventana principal + overlay transparente always-on-top click-through.
// - Listener GSI local en 127.0.0.1 con token; emite el payload al frontend.
// NO compilado en Linux en esta fase: se compila en Windows (CI windows-latest).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Read;
use std::thread;
use tauri::{Emitter, Manager, PhysicalPosition};

const GSI_PORT: u16 = 3001;

fn spawn_gsi_listener(app: tauri::AppHandle, expected_token: String) {
    thread::spawn(move || {
        let server = match tiny_http::Server::http(("127.0.0.1", GSI_PORT)) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("[GSI] no se pudo escuchar en {GSI_PORT}: {e}");
                return;
            }
        };
        for mut request in server.incoming_requests() {
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            let payload: serde_json::Value =
                serde_json::from_str(&body).unwrap_or(serde_json::Value::Null);
            let token_ok = payload
                .pointer("/auth/token")
                .and_then(|t| t.as_str())
                .map(|t| t == expected_token)
                .unwrap_or(false);
            if !token_ok {
                let _ = request.respond(tiny_http::Response::from_string("token invalido").with_status_code(401));
                continue;
            }
            // El frontend normaliza con src/gsi/normalize.ts (misma lógica testeada).
            let _ = app.emit("gsi-payload", payload);
            let _ = request.respond(tiny_http::Response::from_string("{\"ok\":true}"));
        }
    });
}

fn main() {
    tauri::Builder::default()
        // Atajo global Ctrl+Shift+O: modo edición del overlay sin salir de Dota.
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // Overlay visible desde el arranque, arriba a la derecha,
            // siempre encima y click-through: los clics pasan a Dota.
            if let Some(overlay) = app.get_webview_window("overlay") {
                let _ = overlay.set_ignore_cursor_events(true);
                let _ = overlay.set_always_on_top(true);
                // Posición: esquina superior derecha del monitor, con
                // margen de 16px lógicos (escalado por DPI).
                let monitor = overlay
                    .current_monitor()
                    .ok()
                    .flatten()
                    .or_else(|| overlay.primary_monitor().ok().flatten());
                if let (Some(monitor), Ok(size)) = (monitor, overlay.outer_size()) {
                    let margin = (16.0 * monitor.scale_factor()).round() as i32;
                    let x = monitor.position().x + monitor.size().width as i32
                        - size.width as i32
                        - margin;
                    let y = monitor.position().y + margin;
                    let _ = overlay.set_position(PhysicalPosition::new(x, y));
                }
                let _ = overlay.show();
            }
            // Minimapa superpuesto: transparente, solo marcadores, abajo a
            // la izquierda sobre el minimapa de Dota, click-through. El
            // frontend aplica la calibración guardada al cargar.
            if let Some(minimap) = app.get_webview_window("minimap") {
                let _ = minimap.set_ignore_cursor_events(true);
                let _ = minimap.set_always_on_top(true);
                let monitor = minimap
                    .current_monitor()
                    .ok()
                    .flatten()
                    .or_else(|| minimap.primary_monitor().ok().flatten());
                if let (Some(monitor), Ok(size)) = (monitor, minimap.outer_size()) {
                    let margin = (8.0 * monitor.scale_factor()).round() as i32;
                    let x = monitor.position().x + margin;
                    let y = monitor.position().y + monitor.size().height as i32
                        - size.height as i32
                        - margin;
                    let _ = minimap.set_position(PhysicalPosition::new(x, y));
                }
                let _ = minimap.show();
            }
            // TODO Fase 1: token generado por instalación y guardado en config local.
            let token = std::env::var("GSI_TOKEN").unwrap_or_else(|_| "TOKEN_DE_PRUEBA".into());
            spawn_gsi_listener(app.handle().clone(), token);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar DotaScope Coach");
}
