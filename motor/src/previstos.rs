//! Encaixes previstos, sem implementação nesta versão (item 30; D37): o canal (o LinkedIn hoje, outros
//! canais como o WhatsApp no futuro) e o CRM (na primeira versão sai só a planilha, item 61). Ficam aqui
//! as operações que o motor vai pedir a eles, para que trocar o canal ou ligar um CRM não mude o motor.
//! Nenhum tipo implementa estes encaixes ainda, e o motor não os chama.

use crate::erro::R;
use serde_json::Value;

/// Um canal de conversa com contatos. O LinkedIn de hoje é o canal único e chega pelo encaixe de
/// acesso (`acesso::Acesso`); um canal novo implementará isto e terá o seu acesso.
pub trait Canal {
    /// Nome estável do canal («linkedin», ...).
    fn nome(&self) -> &'static str;
    /// Chave estável de um contato neste canal, a partir do endereço ou do identificador dele.
    fn chave_do_contato(&self, endereco: &str) -> Option<String>;
    /// Os passos de campanha que o canal aceita («visitar», «convite», «mensagem», ...).
    fn passos_aceitos(&self) -> &'static [&'static str];
}

/// Um CRM: recebe contatos e o que aconteceu com eles; nunca manda no motor.
pub trait Crm {
    fn nome(&self) -> &'static str;
    /// Entrega um contato (os campos da planilha de exportação, em JSON).
    fn enviar_contato(&self, contato: &Value) -> R<()>;
    /// Entrega um acontecimento da conversa (mensagem enviada, recebida, aceite).
    fn enviar_acontecimento(&self, acontecimento: &Value) -> R<()>;
}
