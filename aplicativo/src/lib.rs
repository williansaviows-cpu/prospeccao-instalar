//! Aplicativo do sistema de prospecção (parte 6): o núcleo da tela (`tela`) e a abertura do motor.
pub mod servidor;
pub mod tela;
pub mod uma_copia;

use ligacao::AcessoExtensao;
use motor::acesso::{Acesso, AcessoEnsaio};
use motor::banco;
use motor::segredo::CofreDoSistema;
use motor::tempo::RelogioSistema;
use motor::{Motor, R};
use serde_json::Value;
use std::sync::Arc;
use tela::{AcessoDesligado, Encaixes};

/// Abre o motor de uso: a pasta de dados do usuário (ou `PROSPECCAO_DADOS`) e o relógio da máquina. Abre SEM
/// acesso ao LinkedIn (a chave nasce desligada) e sem IA: quem liga uma e outra é a tela (`tela::iniciar`
/// com `encaixes_de_uso`).
pub fn abrir_motor_de_uso() -> R<Motor> {
    let dados = banco::pasta_padrao()?;
    let cofre = CofreDoSistema::da_pasta(&dados);
    Motor::abrir(dados, Arc::new(RelogioSistema), Box::new(AcessoDesligado), None, Some(Box::new(cofre)))
}

/// Os encaixes do aplicativo de verdade. `permitir_acesso`: a chave do acesso pode ser ligada pela tela (no
/// aplicativo, sempre; no modo local, só com a opção explícita). Ligada, o acesso é a extensão do Chrome pela
/// ponte (a mensagem nativa), salvo quando a configuração do motor diz um acesso de ensaio. `ia_ao_abrir`: liga
/// ao abrir a forma de IA de partida que a pessoa ativou pela tela (o motor confere de novo com o programa).
pub fn encaixes_de_uso(permitir_acesso: bool, ia_ao_abrir: bool) -> Encaixes {
    let acesso: Option<tela::FabricaDeAcesso> = if permitir_acesso {
        Some(Box::new(|m: &Motor| -> Result<(Box<dyn Acesso>, tela::Sonda), String> {
            let cfg = m.cfg("acesso").map_err(|e| e.to_string())?.and_then(|t| serde_json::from_str::<Value>(&t).ok());
            if let Some(v) = cfg.filter(|v| v["tipo"].as_str() == Some("ensaio")) {
                let a = AcessoEnsaio::novo(v["endereco"].as_str().unwrap_or("")).map_err(|e| e.to_string())?;
                return Ok((Box::new(a), Box::new(|m: &Motor| m.acesso_esta_respondendo_curto())));
            }
            // a pergunta curta à extensão pela função do motor (junção 7, passo 9): a ligação leva o prazo curto ao
            // canal desde a junção 6 (`esta_respondendo_em`), e não precisa mais de uma ligação própria
            Ok((Box::new(AcessoExtensao::pela_ponte(&m.pasta)), Box::new(|m: &Motor| m.acesso_esta_respondendo_curto())))
        }))
    } else {
        None
    };
    Encaixes { acesso, ia_ao_abrir }
}
