'use strict';

// A chave publicável identifica o site. O Supabase decide o acesso com RLS.
const ORIGEM = 'https://lejsawwjzbgjussohadn.supabase.co';
const CHAVE = 'sb_publishable_DEzCLHGFkNOt6glWi7eNvw_h_zobckQ';
const SESSAO = 'isa_e_marlon.sessao.v2';
const FOTOS = '/storage/v1/object/public/';
const porId = id => document.getElementById(id);
const tipos = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
let sessao = null;
let renovacao;
class Aviso extends Error {}

async function requisicao(caminho, { metodo='GET', dados, token, retorno=false }={}) {
    const headers = {apikey: CHAVE};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (retorno) headers.Prefer = 'return=representation';
    let body;
    if (dados instanceof Blob) {
        headers['Content-Type'] = dados.type;
        body = dados;
    } else if (dados !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(dados);
    }
    const resposta = await fetch(ORIGEM + caminho, {
        method: metodo, headers, body, credentials:'omit', redirect:'error',
        cache:'no-store', referrerPolicy:'no-referrer',
        signal: AbortSignal.timeout(dados instanceof Blob ? 90000 : 18000)
    });
    if (!resposta.ok) {
        const erro = new Error('Falha na solicitação');
        erro.status = resposta.status;
        throw erro;
    }
    const texto = await resposta.text();
    return texto ? JSON.parse(texto) : null;
}

function esquecer() {
    sessao = null;
    try { sessionStorage.removeItem(SESSAO); } catch {}
}

function salvar(usuario) {
    if (!usuario.access_token || !usuario.refresh_token || !usuario.expires_in) {
        throw new Aviso('Não foi possível validar o login.');
    }
    const nova = {
        token: usuario.access_token,
        renovacao: usuario.refresh_token,
        expira: Date.now() + usuario.expires_in * 1000
    };
    try { sessionStorage.setItem(SESSAO, JSON.stringify(nova)); }
    catch { throw new Aviso('Permita o armazenamento da sessão nesta aba para entrar.'); }
    sessao = nova;
}

async function tokenAtual() {
    if (!sessao) throw new Aviso('Entre na sua conta para continuar.');
    if (sessao.expira <= Date.now() + 60000) {
        renovacao ??= requisicao('/auth/v1/token?grant_type=refresh_token', {
            metodo:'POST', dados:{refresh_token:sessao.renovacao}
        }).then(salvar).catch(erro => {
            if ([400,401,403].includes(erro.status)) esquecer();
            throw erro;
        }).finally(() => { renovacao = undefined; });
        await renovacao;
    }
    return sessao.token;
}

async function validarSessao() {
    try {
        sessao = JSON.parse(sessionStorage.getItem(SESSAO));
        if (!sessao?.token || !sessao.renovacao || !Number.isFinite(sessao.expira)) {
            sessao = null;
            return;
        }
        await requisicao('/auth/v1/user', {token:await tokenAtual()});
    } catch (erro) {
        if ([400,401,403].includes(erro.status)) esquecer();
        sessao = null;
    }
}

function elemento(tag, texto, classe) {
    const el = document.createElement(tag);
    if (texto != null) el.textContent = String(texto);
    if (classe) el.className = classe;
    return el;
}

function mostrarErro(erro) {
    if (erro instanceof Aviso) return erro.message;
    if (erro.status === 401 || erro.status === 403) return 'Entre novamente com a conta autorizada.';
    if (erro.status === 429) return 'Muitas tentativas. Aguarde alguns minutos.';
    return 'Não foi possível confirmar a operação. Confira a conexão e atualize a página.';
}

function botao(rotulo, classe, acao) {
    const btn = elemento('button',rotulo,classe);
    btn.type = 'button';
    btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { await acao(); }
        catch (erro) { alert(mostrarErro(erro)); }
        finally { btn.disabled = false; }
    });
    return btn;
}

function menu() {
    const lista = porId('menu-principal');
    if (!lista) return;
    function link(nome, href) {
        const item = elemento('li');
        const a = elemento('a',nome);
        a.href = href;
        item.append(a);
        lista.append(item);
        return a;
    }
    if (!sessao) { link('Login 🔒','login.html'); return; }
    if (!porId('adicionar')) link('Adicionar','adicionar.html');
    link('Sair','index.html').addEventListener('click', async ev => {
        ev.preventDefault();
        try {
            await requisicao('/auth/v1/logout?scope=local',{metodo:'POST',token:await tokenAtual()});
        } catch { alert('Sessão encerrada nesta aba. Não foi possível confirmar a saída no servidor.'); }
        finally { esquecer(); location.replace('index.html'); }
    });
}

function entrada(form) {
    form.addEventListener('submit',async ev => {
        ev.preventDefault();
        const btn = form.querySelector('button');
        const msg = porId('login-msg');
        btn.disabled = true;
        msg.textContent = 'Entrando…';
        try {
            const dados = {email:porId('email').value.trim(),password:porId('password').value};
            salvar(await requisicao('/auth/v1/token?grant_type=password',{metodo:'POST',dados}));
            location.replace('index.html');
        } catch (erro) {
            msg.textContent = [400,401,403].includes(erro.status)
                ? 'Confira o e-mail e a senha.' : mostrarErro(erro);
        } finally {
            porId('password').value = '';
            btn.disabled = false;
        }
    });
}

function fotoPermitida(valor) {
    try {
        const url = new URL(valor);
        if (url.origin !== ORIGEM || url.username || url.password || url.search || url.hash) return null;
        // Uma foto antiga foi gravada com duas barras depois do nome da pasta.
        if (url.pathname.startsWith(FOTOS + 'foto//')) {
            url.pathname = FOTOS + 'foto/' + url.pathname.slice((FOTOS + 'foto//').length);
        }
        const caminho = decodeURIComponent(url.pathname);
        if (!caminho.startsWith(FOTOS)) return null;
        const [pasta,...partes] = caminho.slice(FOTOS.length).split('/');
        if (!['imagens','foto'].includes(pasta) || !partes.length ||
            partes.some(p => !p || p === '.' || p === '..' || /[\\\u0000-\u001f]/.test(p))) return null;
        return {src:url.href,pasta,nome:partes.join('/')};
    } catch { return null; }
}

async function gravar(tabela, metodo, dados, id) {
    if (!['filmes','lugares','mensagens'].includes(tabela)) throw new Error();
    const novo = metodo === 'POST';
    if (!novo && !/^(?:[0-9]+|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(String(id))) throw new Error();
    const filtro = novo ? '' : '&id=eq.' + encodeURIComponent(id);
    const salvo = await requisicao('/rest/v1/' + tabela + '?select=id' + filtro, {
        token:await tokenAtual(), metodo, dados, retorno:true
    });
    if (!Array.isArray(salvo) || salvo.length !== 1) throw new Aviso('Nenhuma alteração confirmada. Atualize a página.');
}

async function removerFoto(nome) {
    await requisicao('/storage/v1/object/imagens', {
        metodo:'DELETE', token:await tokenAtual(), dados:{prefixes:[nome]}
    });
}

function exclusao(tabela, registro, classe) {
    const excluir = botao(tabela === 'filmes' ? '🗑️' : '🗑️ Excluir',classe, async () => {
        if (!confirm(tabela === 'mensagens' ? 'Excluir esta mensagem e sua foto?' : 'Excluir este item?')) return;
        await gravar(tabela,'DELETE',undefined,registro.id);
        const foto = fotoPermitida(registro.imagem_url);
        if (tabela === 'mensagens' && foto?.pasta === 'imagens') {
            try {
                const filtro = new URLSearchParams({select:'id',imagem_url:'eq.'+registro.imagem_url,limit:'1'});
                const outros = await requisicao('/rest/v1/mensagens?' + filtro);
                if (outros.length === 0) await removerFoto(foto.nome);
            } catch { alert('Mensagem removida. Não foi possível confirmar a remoção da foto.'); }
        }
        await carregar();
    });
    excluir.setAttribute('aria-label','Excluir item');
    return excluir;
}

function mensagem(m) {
    const card = elemento('div',null,'mensagem');
    const foto = fotoPermitida(m.imagem_url);
    if (foto) {
        const img = elemento('img');
        img.alt = 'Foto da mensagem';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.src = foto.src;
        card.append(img);
    }
    card.append(elemento('p',m.mensagem));
    if (m.data) card.append(elemento('small',new Date(m.data).toLocaleDateString('pt-BR')));
    if (sessao) card.append(exclusao('mensagens',m,'excluir-btn'));
    return card;
}

function lugar(l) {
    const card = elemento('div',null,'lugar');
    card.append(elemento('strong','📍 ' + l.nome_lugar));
    if (l.data_visita) card.append(elemento('small',new Date(l.data_visita+'T12:00:00').toLocaleDateString('pt-BR')));
    if (sessao) card.append(exclusao('lugares',l,'excluir-btn2'));
    return card;
}

function filme(f) {
    const card = elemento('div',null,'card-filme');
    if (sessao) card.append(exclusao('filmes',f,'btn-excluir-mini'));
    card.append(elemento('div',(f.assistido ? '' : '🎬 ') + f.nome_filme,'nome-filme'));
    if (f.assistido) {
        const nota = Math.max(0,Math.min(5,Number(f.nota) || 0));
        card.append(elemento('div','⭐'.repeat(nota)+'☆'.repeat(5-nota)));
    } else if (sessao) {
        const area = elemento('div',null,'avaliar-area');
        area.hidden = true;
        const abrir = botao('Já assistimos!','btn-ja-vi',() => {abrir.hidden = true; area.hidden = false;});
        for (let nota=1;nota<=5;nota++) {
            const estrela = botao('⭐','estrelas-btn',async () => {
                await gravar('filmes','PATCH',{assistido:true,nota},f.id);
                await carregar();
                selecionarAba('ja-vistos');
            });
            estrela.setAttribute('aria-label','Nota '+nota+' de 5');
            area.append(estrela);
        }
        card.append(abrir,area);
    }
    return card;
}

function selecionarAba(aba) {
    for (const btn of document.querySelectorAll('[data-aba]')) {
        const ativa = btn.dataset.aba === aba;
        btn.classList.toggle('ativa',ativa);
        btn.setAttribute('aria-pressed',String(ativa));
        porId('aba-'+btn.dataset.aba).hidden = !ativa;
    }
}

async function carregar() {
    const mensagens = porId('mensagens-container');
    const lugares = porId('lugares-container');
    const desejos = porId('lista-desejos-container');
    const vistos = porId('lista-assistidos-container');
    const alvo = mensagens || lugares || desejos;
    if (!alvo) return;
    const consulta = mensagens ? 'mensagens?select=id,imagem_url,mensagem,data&order=data.desc'
        : lugares ? 'lugares?select=id,nome_lugar,data_visita&order=data_visita.asc'
        : 'filmes?select=id,nome_filme,assistido,nota&order=created_at.desc';
    alvo.replaceChildren(elemento('p','Carregando…','texto-centro'));
    if (vistos) vistos.replaceChildren();
    try {
        const itens = await requisicao('/rest/v1/'+consulta);
        alvo.replaceChildren();
        if (desejos) {
            for (const f of itens) (f.assistido ? vistos : desejos).append(filme(f));
            if (!desejos.childElementCount) desejos.append(elemento('p','Nenhum filme na fila.','texto-centro'));
            if (!vistos.childElementCount) vistos.append(elemento('p','Nenhum filme avaliado.','texto-centro'));
        } else if (itens.length) {
            alvo.append(...itens.map(mensagens ? mensagem : lugar));
        } else {
            alvo.append(elemento('p','Nenhum registro ainda.','texto-centro'));
        }
    } catch {
        for (const destino of [alvo,vistos].filter(Boolean)) {
            destino.replaceChildren(elemento('p','Não foi possível carregar o conteúdo agora.','aviso'),
                botao('Tentar novamente','btn-ja-vi',carregar));
        }
    }
}

function campo(id) {
    const valor = porId(id).value.trim();
    if (!valor) throw new Aviso('Preencha os campos antes de salvar.');
    return valor;
}

async function enviarMensagem() {
    const arquivo = porId('imagem-url').files[0];
    const texto = campo('mensagem');
    if (!arquivo || !tipos.has(arquivo.type) || !arquivo.size || arquivo.size > 15 * 1024 * 1024) {
        throw new Aviso('Escolha uma foto JPG, PNG ou WebP de até 15 MB.');
    }
    let imagem;
    try { imagem = await createImageBitmap(arquivo); }
    catch { throw new Aviso('Não foi possível abrir esta foto.'); }
    imagem.close();
    const nome = 'public/' + crypto.randomUUID() + '.' + tipos.get(arquivo.type);
    await requisicao('/storage/v1/object/imagens/' + nome,{
        metodo:'POST', dados:arquivo, token:await tokenAtual()
    });
    try {
        await gravar('mensagens','POST',{
            imagem_url: ORIGEM + FOTOS + 'imagens/' + nome,
            mensagem:texto, data:new Date().toISOString()
        });
    } catch (erro) {
        // Só compensar uma rejeição explícita. Após uma falha de rede a mensagem pode ter sido gravada.
        if (erro.status >= 400 && erro.status < 500 && erro.status !== 408) {
            try { await removerFoto(nome); } catch {}
        }
        throw erro;
    }
}

function formulario(id, salvarItem, sucesso) {
    const form = porId(id);
    form.addEventListener('submit',async ev => {
        ev.preventDefault();
        const btn = form.querySelector('button');
        const rotulo = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Salvando…';
        try {
            await salvarItem();
            form.reset();
            alert(sucesso);
        } catch (erro) { alert(mostrarErro(erro)); }
        finally { btn.disabled = false; btn.textContent = rotulo; }
    });
}

async function iniciar() {
    if (window.top !== window.self) { document.body.replaceChildren(); return; }
    if (porId('login-form')) { entrada(porId('login-form')); return; }
    await validarSessao();
    menu();
    if (porId('adicionar')) {
        if (!sessao) { location.replace('login.html'); return; }
        formulario('adicionar-mensagem-form',enviarMensagem,'Mensagem enviada!');
        formulario('adicionar-filme-form',() => gravar('filmes','POST',{nome_filme:campo('nome-filme')}),'Filme salvo!');
        formulario('adicionar-lugar-form',() => gravar('lugares','POST',{
            nome_lugar:campo('nome-lugar'),data_visita:campo('data-visita')
        }),'Lugar salvo!');
        porId('adicionar').hidden = false;
    }
    for (const btn of document.querySelectorAll('[data-aba]')) {
        btn.addEventListener('click',() => selecionarAba(btn.dataset.aba));
    }
    await carregar();
}

window.addEventListener('pageshow',evento => {if (evento.persisted) location.reload();});
document.addEventListener('DOMContentLoaded',iniciar);
