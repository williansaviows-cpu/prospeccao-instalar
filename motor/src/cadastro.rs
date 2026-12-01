//! O cadastro do aplicativo da agenda que cada pessoa faz no Google ou na Microsoft (D87; junção 8, passo 1): a casa
//! ÚNICA do passo a passo e do texto pronto para a IA da pessoa. A tela mostra o que esta função diz (pedido
//! «agenda.cadastro»), o comando `prospeccao agenda cadastro` imprime o mesmo texto e o guia de instalação aponta para
//! os dois; ninguém mais escreve o texto.
//!
//! Por serviço (`google`, `microsoft`) e por tipo de conta (`pessoal`, `empresa`). O endereço de retorno e as
//! permissões vêm das constantes que o motor usa ao autorizar (`autorizar`), não estão escritos aqui.
//!
//! Cada passo tem duas vozes: a da pessoa, que lê na tela («o seu e-mail»), e a de quem entrega o texto à própria IA
//! («o meu e-mail»; achado N16). Passo sem a voz da IA é só da pessoa (colar os valores no aplicativo).
//!
//! Fonte de cada passo: a documentação oficial relida em 21/11/2026 e em 23/11/2026 (`FONTES`, com o endereço e a
//! data de cada página; os trechos estão nas entregas das junções 8 e 17) e a medida do gerente na página de verdade,
//! em 23/11/2026, com uma agenda do Google e uma do Outlook. No Google, cada lugar vem com o nome em português, como o
//! console o mostra no idioma da conta, e o nome em inglês ao lado (`nome`); na Microsoft, em inglês, como a página
//! medida mostrou.

use crate::autorizar::{ENDERECO_DE_RETORNO_A_REGISTRAR, ESCOPO_GOOGLE, ESCOPO_MICROSOFT};
use crate::erro::{erro, R};
use serde_json::{json, Value};

pub const SERVICOS: [&str; 2] = ["google", "microsoft"];
pub const TIPOS_DE_CONTA: [&str; 2] = ["pessoal", "empresa"];
/// O locatário da conta pessoal da Microsoft («consumers» é o valor para «Microsoft accounts only»).
pub const LOCATARIO_DA_CONTA_PESSOAL: &str = "consumers";
/// Quantos dias dura a autorização do aplicativo do Google de público External em teste (Testing).
pub const DIAS_DO_GOOGLE_EM_TESTE: u32 = 7;
/// A data em que a documentação foi relida.
pub const LIDO_EM: &str = "21/11/2026 e 23/11/2026";

/// As páginas oficiais de onde vem cada passo: (endereço, data da página).
pub const FONTES: [(&str, &str, &str); 21] = [
    ("google", "https://developers.google.com/workspace/guides/enable-apis", "2026-11-10"),
    ("google", "https://developers.google.com/workspace/guides/configure-oauth-consent", "2026-09-03"),
    ("google", "https://support.google.com/cloud/answer/15549945", "lida em 21/11/2026, sem data na página"),
    ("google", "https://developers.google.com/workspace/guides/create-credentials", "2026-10-12"),
    ("google", "https://developers.google.com/identity/protocols/oauth2/native-app", "2026-11-19"),
    ("google", "https://developers.google.com/identity/protocols/oauth2", "2026-11-19"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app", "2026-05-14"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols", "2026-06-23"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/fundamentals/how-to-find-tenant", "2025-01-14"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/reply-url", "2025-05-14"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/azure-active-directory-graph-app-manifest-deprecation", "2024-09-18"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/reference-microsoft-graph-app-manifest", "2025-02-03"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-configure-app-access-web-apis", "2025-01-27"),
    // junção 17 (décimo acréscimo (ax)), lidas em 23/11/2026
    ("google", "https://developers.google.com/workspace/guides/configure-oauth-consent?hl=pt-br", "2026-09-11, lida em 23/11/2026"),
    ("google", "https://developers.google.com/workspace/guides/create-credentials?hl=pt-br", "2026-09-11, lida em 23/11/2026"),
    ("google", "https://developers.google.com/workspace/guides/enable-apis?hl=pt-br", "2026-11-12, lida em 23/11/2026"),
    ("google", "https://support.google.com/cloud/answer/15549257", "lida em 23/11/2026, sem data na página"),
    ("google", "https://developers.google.com/identity/protocols/oauth2/resources/granular-permissions", "lida em 23/11/2026, sem data no texto lido"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri", "2026-05-14, lida em 23/11/2026"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration", "2025-09-11, lida em 23/11/2026"),
    ("microsoft", "https://learn.microsoft.com/en-us/entra/identity-platform/application-consent-experience", "2025-02-27, lida em 23/11/2026"),
];

/// Um passo nas duas vozes: (para a pessoa, para a IA; `None` = só da pessoa).
type Passo = (String, Option<String>);

fn p(pessoa: &str, ia: &str) -> Passo {
    (pessoa.to_string(), Some(ia.to_string()))
}

/// Os tipos de conta de cada serviço, com o rótulo que a tela mostra na escolha.
pub fn tipos_de_conta(servico: &str) -> Value {
    match servico {
        "google" => json!([{"tipo": "pessoal", "rotulo": "Conta Google pessoal"}, {"tipo": "empresa", "rotulo": "Conta Google da empresa (Google Workspace)"}]),
        _ => json!([{"tipo": "pessoal", "rotulo": "Conta pessoal da Microsoft (Outlook.com, Hotmail)"}, {"tipo": "empresa", "rotulo": "Conta da Microsoft da empresa (trabalho ou escola)"}]),
    }
}

fn permissoes(servico: &str) -> Vec<String> {
    let e = if servico == "google" { ESCOPO_GOOGLE } else { ESCOPO_MICROSOFT };
    e.split_whitespace().map(String::from).collect()
}

/// O nome de um lugar da página como ela o mostra em português, com o nome em inglês ao lado (décimo acréscimo à nota
/// do gerente à D89, (ax)): o console do Google abre no idioma da conta (medida do gerente, 23/11/2026). Os nomes em
/// português vêm da medida e da documentação em português lida em 23/11/2026; o defeito plantado M-J17-03 deixa só o
/// inglês, como até a junção 16.
fn nome(pt: &str, en: &str) -> String {
    if crate::mutante::ativo("M-J17-03") { en.to_string() } else { format!("{pt} ({en})") }
}

fn passos_google(empresa: bool) -> Vec<Passo> {
    let biblioteca = format!("{} › {}", nome("APIs e serviços", "APIs & Services"), nome("Biblioteca", "Library"));
    let branding = format!("{} › Branding", nome("Plataforma de autenticação do Google", "Google Auth platform"));
    let comecar = nome("Vamos começar", "Get Started");
    let publico = nome("Público-alvo", "Audience");
    let criar = nome("Criar", "Create");
    let mut v = vec![
        p("No Google Cloud Console (console.cloud.google.com), crie um projeto, se ainda não tiver um para este aplicativo. A página abre no idioma da sua conta; aqui, cada lugar vem com o nome em português e, entre parênteses, em inglês.",
          "No Google Cloud Console (console.cloud.google.com), crie um projeto para este aplicativo, se eu ainda não tiver um. A página abre no idioma da minha conta; aqui, cada lugar vem com o nome em português e, entre parênteses, em inglês."),
        p(&format!("Em {biblioteca}, procure a Google Calendar API e toque em {}.", nome("Ativar", "Enable")),
          &format!("Em {biblioteca}, procure a Google Calendar API e toque em {}.", nome("Ativar", "Enable"))),
    ];
    if empresa {
        v.push(p(&format!("Em {branding} (se aparecer {comecar}, toque nele), preencha o nome do aplicativo e o e-mail de suporte; em {publico}, escolha Internal (o nome em português não foi medido; só quem é da sua empresa usa); preencha o e-mail de contato; leia a política de dados do Google e, se concordar, aceite; toque em {criar}."),
                 &format!("Em {branding} (se aparecer {comecar}, toque nele), preencha o nome do aplicativo e, como e-mail de suporte, o meu e-mail; em {publico}, escolha Internal; como e-mail de contato, o meu e-mail. A política de dados do Google quem aceita sou eu: me mostre e espere. Depois, toque em {criar}.")));
    } else {
        let externo = nome("Externo", "External");
        v.push(p(&format!("Em {branding} (se aparecer {comecar}, toque nele), preencha o nome do aplicativo e o e-mail de suporte; em {publico}, escolha {externo}; preencha o e-mail de contato; leia a política de dados do Google e, se concordar, aceite; toque em {criar}."),
                 &format!("Em {branding} (se aparecer {comecar}, toque nele), preencha o nome do aplicativo e, como e-mail de suporte, o meu e-mail; em {publico}, escolha {externo}; como e-mail de contato, o meu e-mail. A política de dados do Google quem aceita sou eu: me mostre e espere. Depois, toque em {criar}.")));
        let teste = format!("Em {} › {}, toque em {}", publico, nome("Usuários de teste", "Test users"), nome("Adicionar usuários", "Add users"));
        let salvar = nome("Salvar", "Save");
        // junção 8, passo 1 (achado N16): na voz da IA, o e-mail é o de quem entrega o texto (mutante M-J8-01: «o seu»)
        let teste_ia = if crate::mutante::ativo("M-J8-01") { format!("{teste}, acrescente o seu e-mail e toque em {salvar}.") } else { format!("{teste}, ponha o meu e-mail e toque em {salvar}.") };
        v.push(p(&format!("{teste}, ponha o seu e-mail e toque em {salvar}."), &teste_ia));
        let dados = format!("Em {}, toque em {}, marque as permissões abaixo e salve.", nome("Acesso a dados", "Data Access"), nome("Adicionar ou remover escopos", "Add or Remove Scopes"));
        v.push(p(&dados, &dados));
    }
    let cliente = format!("Em {}, toque em {}, escolha {} › {}, dê um nome e toque em {criar}. Esse tipo não tem campo de endereço de retorno: o retorno pela própria máquina já vale. Deixe desmarcado «Use this client for an AI-powered agent».",
                          nome("Clientes", "Clients"), nome("Criar cliente", "Create Client"), nome("Tipo de aplicativo", "Application type"), nome("App para computador", "Desktop app"));
    v.push(p(&format!("{cliente} Ao criar, abre a caixa «Cliente OAuth criado», com o Client ID e o Client secret. O segredo aparece uma vez só, nessa caixa: deixe-a aberta até colar os dois aqui. Fechada a caixa, ele não aparece mais, e é preciso criar outro cliente."),
             &format!("{cliente} Ao criar, abre a caixa «Cliente OAuth criado», com o Client ID e o Client secret: não feche essa caixa. O segredo aparece uma vez só, nela; fechada, ele não aparece mais.")));
    v.push(("Copie o Client ID e o Client secret da caixa «Cliente OAuth criado» e cole aqui, nos campos de autorizar.".into(), None));
    v.push(("Toque em «Autorizar no navegador». Pode aparecer «O Google não verificou este app»: toque em Continuar. Na página de permissão do Google, as duas permissões vêm desmarcadas: marque as duas (ou «Selecionar tudo») e toque em Continuar. Com uma só, a agenda não liga, e o aplicativo diz qual faltou.".into(), None));
    v
}

fn passos_microsoft(empresa: bool) -> Vec<Passo> {
    let tipo = if empresa { "Single tenant only" } else if crate::mutante::ativo("M-J8-01b") { "Any Entra ID Tenant + Personal Microsoft accounts" } else { "Personal accounts only" };
    let manifesto = format!("Abra Manifest. Se ele tiver o campo replyUrlsWithType (o formato Azure AD Graph, que os aplicativos registrados com conta pessoal continuam mostrando), acrescente nele {{\"url\": \"{ENDERECO_DE_RETORNO_A_REGISTRAR}\", \"type\": \"InstalledClient\"}}; se tiver o campo publicClient (o formato Microsoft Graph), acrescente \"{ENDERECO_DE_RETORNO_A_REGISTRAR}\" em publicClient › redirectUris. Toque em Save.");
    let retorno = format!("Em Authentication (a página pode dizer Authentication (Preview)) › Add Redirect URI, escolha Mobile and desktop applications, acrescente o endereço de retorno {ENDERECO_DE_RETORNO_A_REGISTRAR} (com http) como endereço próprio e confirme. Se a página não aceitar esse endereço, ponha-o pelo manifesto: {manifesto}");
    let conta = "Se o navegador estiver entrado em mais de uma conta, a conta ativa pode não ser a da agenda, e a página diz «You do not have access»: troque de conta pelo menu de conta e escolha a da agenda.";
    let mut v = vec![
        p(&format!("Entre no Microsoft Entra admin center (entra.microsoft.com) com a conta da sua agenda. A documentação pede uma conta do Azure com assinatura ativa, que pode ser criada de graça. {conta} Se a conta tem acesso a mais de um diretório, troque para o certo pelo ícone de Settings, no menu do alto."),
          &format!("Abra o Microsoft Entra admin center (entra.microsoft.com), com a minha conta. Se a página disser «You do not have access», a conta ativa no navegador pode não ser a minha: troque pelo menu de conta para a minha. Se pedir para entrar, pare e me chame.")),
        p(&format!("Em Entra ID › App registrations, toque em New registration e dê um nome; em Supported account types, escolha {tipo}. O botão Register traz o aceite das políticas da plataforma da Microsoft («By proceeding, you agree…»): tocar nele é aceitar, e quem toca é você."),
          &format!("Em Entra ID › App registrations, toque em New registration e dê um nome; em Supported account types, escolha {tipo}. Não toque em Register: ele traz o aceite das políticas da plataforma da Microsoft, e quem aceita sou eu. Me mostre e espere; depois que eu tocar, siga.")),
        p(&retorno, &retorno),
        p("Em API permissions › Add a permission › Microsoft Graph › Delegated permissions, marque as permissões abaixo e toque em Add permissions.",
          "Em API permissions › Add a permission › Microsoft Graph › Delegated permissions, marque as permissões abaixo e toque em Add permissions."),
        p("Não crie segredo (Certificates & secrets): o aplicativo de computador não precisa.",
          "Não crie segredo (Certificates & secrets): o aplicativo de computador não precisa."),
    ];
    if empresa {
        v.push(("Na página Overview do aplicativo, copie o Application (client) ID e cole aqui; na mesma página Overview do aplicativo, ao lado dele, copie o Directory (tenant) ID (o Tenant ID) e cole no campo do locatário. O segredo fica em branco.".into(), None));
    } else {
        v.push((format!("Na página Overview do aplicativo, copie o Application (client) ID e cole aqui; no campo do locatário, escreva {LOCATARIO_DA_CONTA_PESSOAL}. O segredo fica em branco."), None));
    }
    v.push(("Toque em «Autorizar no navegador». Na página de permissão da Microsoft, se aparecer a caixa «Consent on behalf of your organization» (ela aparece para quem administra o diretório), deixe-a desmarcada: marcada, a permissão valeria para todo o diretório, e não só para você.".into(), None));
    v
}

/// O cadastro do aplicativo da agenda, por serviço e tipo de conta: `{servico, tipo_de_conta, titulo, conta, passos,
/// notas, endereco_de_retorno, permissoes, tipo_de_aplicativo, locatario, vence_em_dias, o_que_colar, texto_para_a_ia,
/// tipos_de_conta, fontes, lido_em}`. Recusa serviço ou tipo que não existe.
pub fn cadastro_do_aplicativo(servico: &str, tipo_de_conta: &str) -> R<Value> {
    if !SERVICOS.contains(&servico) {
        return erro("o cadastro é no Google ou na Microsoft: escolha google ou microsoft");
    }
    if !TIPOS_DE_CONTA.contains(&tipo_de_conta) {
        return erro("o tipo de conta é pessoal ou empresa");
    }
    let google = servico == "google";
    let empresa = tipo_de_conta == "empresa";
    let passos = if google { passos_google(empresa) } else { passos_microsoft(empresa) };
    let perms = permissoes(servico);
    let conta = match (google, empresa) {
        (true, false) => "A minha agenda é de uma conta Google pessoal.",
        (true, true) => "A minha agenda é de uma conta Google da empresa (Google Workspace).",
        (false, false) => "A minha agenda é de uma conta pessoal da Microsoft (Outlook.com, Hotmail).",
        (false, true) => "A minha agenda é de uma conta da Microsoft da empresa (trabalho ou escola).",
    };
    let vence = (google && !empresa).then_some(DIAS_DO_GOOGLE_EM_TESTE);
    let mut notas: Vec<String> = vec![];
    if let Some(d) = vence {
        notas.push(format!("Enquanto o aplicativo estiver em teste (Testing), o Google faz a autorização vencer em {d} dias. Quando vencer, a agenda diz isso na linha dela e em Avisos, e você autoriza de novo pelo navegador."));
        // décimo acréscimo (ax), o nono ponto: a fonte dita, e a escolha da pessoa
        notas.push(format!("Se não quiser que a autorização vença: na página {}, o botão Publish app (o nome em português não foi medido) passa o aplicativo a em produção (In production). Pela documentação do Google (Manage App Audience, support.google.com/cloud/answer/15549945, lida em 23/11/2026), o vencimento em {d} dias é do estado de teste; em produção, a autorização não vence por essa regra (um aplicativo em produção, de uso próprio, ficou 23 dias autorizado na construção do sistema). Ele continua não verificado: a autorização segue mostrando «O Google não verificou este app», e você toca em Continuar; a mesma documentação diz que o Google mostra esse aviso enquanto o aplicativo pede permissão sensível sem ter passado pela verificação. A escolha é sua.", nome("Público-alvo", "Audience")));
    }
    if google && empresa {
        notas.push("Com o público Internal, só contas da sua empresa autorizam, e a autorização não vence em 7 dias. Esse público só aparece para projetos de uma organização do Google Workspace.".into());
    }
    let tipo_de_aplicativo = if google { "Desktop app (aplicativo para computador)" } else { "aplicativo público, sem segredo, com o endereço de retorno do tipo InstalledClient (aplicativo de computador)" };
    let locatario = if google { Value::Null } else if empresa { json!("o Tenant ID da sua empresa") } else { json!(LOCATARIO_DA_CONTA_PESSOAL) };
    let o_que_colar = if google { "o Client ID e o Client secret" } else if empresa { "o Application (client) ID e o Tenant ID" } else { "o Application (client) ID" };
    let onde = if google { "no Google (no Google Cloud Console)" } else { "na Microsoft (no Microsoft Entra admin center)" };
    let retorno = if google {
        format!("Endereço de retorno: {ENDERECO_DE_RETORNO_A_REGISTRAR}. O tipo Desktop app não tem campo para ele: o retorno pela própria máquina já vale; se alguma página pedir um endereço, use este.")
    } else {
        format!("Endereço de retorno: {ENDERECO_DE_RETORNO_A_REGISTRAR}, posto em Authentication › Add Redirect URI › Mobile and desktop applications ou, se a página não aceitar, no manifesto, como no passo do endereço de retorno.")
    };
    let mut t: Vec<String> = vec![
        format!("Preciso que você controle o meu navegador e faça por mim o cadastro de um aplicativo {onde}, para um sistema no meu computador ler os horários livres da minha agenda e criar compromissos nela. {conta} Eu já estou entrado na minha conta no navegador. Se a página pedir para entrar, uma senha ou um código, pare e me chame: quem digita sou eu. Termos e políticas, me mostre e espere: quem aceita sou eu."),
        String::new(),
        "O que fazer:".into(),
    ];
    t.extend(passos.iter().filter_map(|(_, ia)| ia.clone()).enumerate().map(|(k, x)| format!("{}. {x}", k + 1)));
    t.push(String::new());
    t.push(format!("Tipo de aplicativo: {tipo_de_aplicativo}."));
    t.push(retorno);
    t.push(format!("Permissões: {}.", perms.join(", ")));
    if vence.is_some() {
        t.push(format!("Observação: enquanto o aplicativo estiver em teste (Testing), o Google faz a autorização vencer em {DIAS_DO_GOOGLE_EM_TESTE} dias."));
    }
    t.push(String::new());
    t.push(format!("O que me trazer de volta: onde estão {o_que_colar} do aplicativo criado."));
    t.push(if google {
        "Regra importante: nunca cole esses valores na nossa conversa e nunca os guarde em arquivo. Deixe a página aberta, com a caixa «Cliente OAuth criado» à vista (o segredo aparece uma vez só, nela), e me diga quando terminar: eu mesmo copio e colo no sistema. Se alguma página não for como está aqui, pare e me diga o que está vendo.".into()
    } else {
        "Regra importante: nunca cole esses valores na nossa conversa e nunca os guarde em arquivo. Deixe a página aberta, com os valores à vista, e me diga quando terminar: eu mesmo copio e colo no sistema. Se alguma página não for como está aqui, pare e me diga o que está vendo.".into()
    });
    let titulo = format!("Como criar o aplicativo {}", if google { "no Google" } else { "na Microsoft" });
    Ok(json!({
        "servico": servico, "tipo_de_conta": tipo_de_conta, "titulo": titulo, "conta": conta,
        "passos": passos.iter().map(|(x, _)| x.clone()).collect::<Vec<_>>(), "notas": notas,
        "endereco_de_retorno": ENDERECO_DE_RETORNO_A_REGISTRAR, "permissoes": perms, "tipo_de_aplicativo": tipo_de_aplicativo,
        "locatario": locatario, "vence_em_dias": vence, "o_que_colar": o_que_colar,
        "texto_para_a_ia": t.join("\n"), "tipos_de_conta": tipos_de_conta(servico),
        "fontes": FONTES.iter().filter(|(s, _, _)| *s == servico).map(|(_, e, d)| json!({"endereco": e, "data": d})).collect::<Vec<_>>(),
        "lido_em": LIDO_EM,
    }))
}

/// O mesmo cadastro em texto corrido, para o comando `prospeccao agenda cadastro`: o passo a passo, as notas e o texto
/// para a IA, como a tela os mostra.
pub fn cadastro_em_texto(servico: &str, tipo_de_conta: &str) -> R<String> {
    let c = cadastro_do_aplicativo(servico, tipo_de_conta)?;
    let lista = |k: &str| c[k].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect::<Vec<_>>()).unwrap_or_default();
    let mut s = vec![format!("{} ({})", c["titulo"].as_str().unwrap_or(""), c["conta"].as_str().unwrap_or("").trim_start_matches("A minha agenda é de uma ").trim_end_matches('.')), String::new()];
    s.extend(lista("passos").iter().enumerate().map(|(k, x)| format!("{}. {x}", k + 1)));
    s.push(String::new());
    s.extend(lista("notas"));
    s.push(format!("Endereço de retorno: {}", c["endereco_de_retorno"].as_str().unwrap_or("")));
    s.push(format!("Permissões: {}", lista("permissoes").join(", ")));
    s.push(String::new());
    s.push("Texto para entregar à sua IA:".into());
    s.push(String::new());
    s.push(c["texto_para_a_ia"].as_str().unwrap_or("").to_string());
    Ok(s.join("\n"))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn quatro_cadastros() {
        for s in SERVICOS {
            for t in TIPOS_DE_CONTA {
                let c = cadastro_do_aplicativo(s, t).unwrap();
                let ia = c["texto_para_a_ia"].as_str().unwrap();
                assert!(ia.contains(ENDERECO_DE_RETORNO_A_REGISTRAR), "{s} {t}");
                for p in permissoes(s) {
                    assert!(ia.contains(&p), "{s} {t} {p}");
                }
                assert!(!ia.contains("o seu e-mail") && !ia.contains("a sua agenda"), "{s} {t}: voz da pessoa no texto da IA");
            }
        }
        assert!(cadastro_do_aplicativo("outro", "pessoal").is_err());
        assert!(cadastro_do_aplicativo("google", "outra").is_err());
    }
}
