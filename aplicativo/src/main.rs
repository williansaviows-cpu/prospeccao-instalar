//! O aplicativo (parte 6): a janela do Tauri com a tela, e o motor como biblioteca no papel de tela.
//! O banco fica na pasta de dados do usuário (a mesma do programa de comando do motor), nunca no
//! repositório. O acesso ao LinkedIn (a extensão do Chrome) nasce desligado e só a pessoa o liga, pela
//! tela; desligado, nada lê nem sai. A IA é escolhida e ativada pela tela, só entre as formas de partida do motor
//! (pela assinatura ou plano da pessoa, D88).
//!
//! Prova de abertura (`PROSPECCAO_PROVA_DE_ABERTURA=1`): a janela abre escondida, sem ícone na barra e
//! sem vir para a frente; quando a tela pede o estado ao motor e recebe a resposta, o aplicativo escreve
//! «PROVA: …» na saída e fecha. Serve para provar que a casca, a tela e o motor abrem juntos sem pôr
//! janela na frente de ninguém.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use prospeccao_aplicativo::uma_copia::{self, Entrada, PrimeiraCopia};
use prospeccao_aplicativo::{abrir_motor_de_uso, encaixes_de_uso};
use prospeccao_aplicativo::tela::{iniciar, pedir, tirar_endereco_da_autorizacao, Pedido};
use serde_json::Value;
use std::sync::mpsc::Sender;
use std::sync::Mutex;
use tauri::Manager;

struct Canal(Mutex<Sender<Pedido>>);

fn prova() -> bool {
    std::env::var("PROSPECCAO_PROVA_DE_ABERTURA").map(|v| v == "1").unwrap_or(false)
}

/// Prova da exportação (`PROSPECCAO_PROVA_DE_EXPORTAR=1`; junção 10, passo 2): a janela abre escondida, como na prova de
/// abertura; a tela vai ao Registro e toca em «Exportar a planilha» (com `PROSPECCAO_PROVA_PASTA`, antes escreve essa
/// pasta na caixa da pasta), espera e relata o que a tela mostra; o aplicativo escreve «PROVA-EXPORTAR: …» e fecha.
fn prova_exportar() -> bool {
    std::env::var("PROSPECCAO_PROVA_DE_EXPORTAR").map(|v| v == "1").unwrap_or(false)
}

static PROVA_COMECOU: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

const ROTEIRO_DA_PROVA_DE_EXPORTAR: &str = r#"(async () => {
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const pronto = async () => { for (let i = 0; i < 400; i++) { if (document.body.dataset.pronto === 'sim') return; await espera(50); } };
  const relatar = (args) => window.__TAURI__.core.invoke('pedido', { nome: 'prova.relato', args });
  try {
    await espera(800); await pronto();
    document.querySelector('.menu-item[data-area="registro"]').click(); await espera(400); await pronto();
    const pasta = document.getElementById('pasta-exportar');
    if (pasta && PASTA_DA_PROVA) { pasta.value = PASTA_DA_PROVA; }
    document.getElementById('exportar').click(); await espera(4000); await pronto();
    const t = (id) => { const x = document.getElementById(id); return x ? (x.value !== undefined ? x.value : x.textContent) : null; };
    await relatar({ planilha_na_tela: (t('planilha') || '').length, recado: t('recado'), pasta_na_tela: t('pasta-exportar') });
  } catch (e) { await relatar({ erro: String(e && e.message || e) }); }
})();"#;

#[tauri::command]
fn pedido(nome: String, args: Value, canal: tauri::State<'_, Canal>, app: tauri::AppHandle) -> Value {
    if prova_exportar() && nome == "prova.relato" {
        println!("PROVA-EXPORTAR: {args}");
        app.exit(0);
        return serde_json::json!({"ok": true, "dado": {}});
    }
    let tx = canal.0.lock().map(|t| t.clone());
    let mut r = match tx {
        Ok(tx) => pedir(&tx, &nome, args),
        Err(_) => serde_json::json!({"ok": false, "erro": "o motor parou"}),
    };
    // a autorização da agenda: a página do Google ou da Microsoft abre no navegador padrão da pessoa, pelo jeito do
    // Tauri de abrir endereço; a tela recebe a mesma página só em `endereco_para_copiar`, se ela não traz segredo, para
    // mostrar com «Copiar o endereço» (junção 17, passo 2); nunca a grava
    if let Some(endereco) = tirar_endereco_da_autorizacao(&nome, &mut r) {
        match tauri_plugin_opener::open_url(endereco, None::<&str>) {
            Ok(()) => r["dado"]["abriu"] = serde_json::json!(true),
            Err(_) => {
                let erro = if nome == prospeccao_aplicativo::tela::PEDIDO_ABRIR_ENTRADA {
                    "O navegador não abriu a página de entrada. Confira que há um navegador padrão nesta máquina e toque em «Abrir a página de novo»."
                } else {
                    "O navegador não abriu a página de autorização. Confira que há um navegador padrão nesta máquina e toque em «Tentar de novo»."
                };
                r = serde_json::json!({"ok": false, "erro": erro});
            }
        }
    }
    if prova_exportar() && nome == "estado" && !PROVA_COMECOU.swap(true, std::sync::atomic::Ordering::SeqCst) {
        if let Some(w) = app.get_webview_window("main") {
            let pasta = serde_json::to_string(&std::env::var("PROSPECCAO_PROVA_PASTA").unwrap_or_default()).unwrap_or_else(|_| "\"\"".into());
            let _ = w.eval(&ROTEIRO_DA_PROVA_DE_EXPORTAR.replace("PASTA_DA_PROVA", &pasta));
        }
    }
    if prova() && nome == "estado" {
        println!("PROVA: a tela pediu «estado» ao motor pela casca do Tauri; resposta ok={} acesso={} parar_tudo={}",
                 r["ok"], r["dado"]["acesso"], r["dado"]["parar_tudo"]);
        fechar_depois_da_prova(&app);
    }
    r
}

/// Fecha a prova de abertura. `PROSPECCAO_PROVA_ESPERA_SEGUNDOS` (só na prova) deixa o aplicativo aberto esse tempo antes de
/// fechar, para o teste abrir uma segunda cópia enquanto a primeira trabalha (uma cópia só por pasta de dados).
fn fechar_depois_da_prova(app: &tauri::AppHandle) {
    let espera = std::env::var("PROSPECCAO_PROVA_ESPERA_SEGUNDOS").ok().and_then(|v| v.parse::<u64>().ok()).filter(|n| *n > 0);
    match espera {
        Some(n) => {
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(n));
                app.exit(0);
            });
        }
        None => app.exit(0),
    }
}

/// Uma cópia só por pasta de dados (`uma_copia`): a segunda cópia pede a janela da primeira e sai, sem abrir o banco. A
/// pasta de dentro de repositório não toma a trava: o motor recusa abri-la e a tela diz o motivo.
fn tomar_a_trava() -> Option<PrimeiraCopia> {
    let pasta = motor::banco::pasta_padrao().ok().filter(|p| motor::banco::conferir_fora_de_repositorio(p).is_ok())?;
    match uma_copia::tomar(&pasta) {
        Ok(Entrada::Primeira(c)) => Some(c),
        Ok(Entrada::Segunda { avisou }) => {
            println!(
                "JÁ ABERTO: o aplicativo já está aberto com esta pasta de dados; {}",
                if avisou { "a janela dele foi chamada para a frente." } else { "não consegui chamar a janela dele." }
            );
            std::process::exit(0);
        }
        Err(e) => {
            eprintln!("o aplicativo não abriu: não consegui tomar a trava da pasta de dados ({e})");
            std::process::exit(1);
        }
    }
}

fn main() {
    let copia = tomar_a_trava();
    // o acesso ao LinkedIn nasce desligado e só a pessoa o liga, pela tela; a IA abre como a tela a deixou
    let tx = iniciar(abrir_motor_de_uso, None, encaixes_de_uso(true, true));
    tauri::Builder::default()
        .manage(Canal(Mutex::new(tx)))
        .setup(move |app| {
            if let Some(c) = copia {
                // a segunda cópia pede a janela desta: na prova, só se diz (nada vem para a frente de ninguém)
                let janela = app.handle().clone();
                c.escutar(move || {
                    if prova() || prova_exportar() {
                        println!("PROVA-FRENTE: outra cópia pediu a janela.");
                    } else if let Some(w) = janela.get_webview_window("main") {
                        let _ = w.unminimize();
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                });
            }
            if prova() || prova_exportar() {
                #[cfg(target_os = "macos")]
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            } else if let Some(w) = app.get_webview_window("main") {
                w.show()?;
                w.set_focus()?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![pedido])
        // a janela fechando com um pedido de autorização da agenda esperando: cancela (a porta de retorno fecha)
        .on_window_event(|w, ev| {
            if let tauri::WindowEvent::CloseRequested { .. } = ev {
                if let Ok(tx) = w.state::<Canal>().0.lock().map(|t| t.clone()) {
                    let _ = pedir(&tx, "agenda.autorizacao.cancelar", serde_json::json!({}));
                    // e o «entrar» da IA que espera a pessoa: o programa para
                    let _ = pedir(&tx, "ia.entrada.cancelar", serde_json::json!({}));
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("a janela do aplicativo não abriu");
}
