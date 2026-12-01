//! Motor do sistema de prospecção (parte 3). Sem tela e sem LinkedIn de verdade.
//!
//! Peças: banco local (`banco`), encaixes trocáveis (`acesso`, `ia`, `segredo`), o motor em si
//! (`motor` e os módulos de contatos, campanhas, fila e envio, respostas) e os comandos (`comandos`).
//! O motor não sabe qual acesso, qual IA ou qual guarda de segredo está ligada: recebe cada um pelo
//! encaixe (item 30). Nenhum endereço fixo de máquina ou de usuário: a pasta de dados vem do sistema
//! operacional ou do chamador (item 57).

pub mod acesso;
pub mod agenda;
pub mod autorizar;
pub mod banco;
pub mod cadastro;
pub mod campanha;
pub mod campanhas;
pub mod comandos;
pub mod contatos;
pub mod erro;
pub mod fila;
pub mod formas_de_ia;
pub mod guardado;
pub mod html;
pub mod http;
pub mod ia;
pub mod leituras;
pub mod medicao;
pub mod motor;
pub mod mutante;
pub mod previstos;
pub mod regras;
pub mod respostas;
pub mod segredo;
pub mod sha256;
pub mod tempo;

pub use erro::{Erro, R};
pub use motor::{Chamador, Motor};
