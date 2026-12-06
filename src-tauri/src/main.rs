// 윈도우 릴리스 빌드에서 콘솔 창이 뜨지 않게 합니다.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    fieldnotes_lib::run()
}
