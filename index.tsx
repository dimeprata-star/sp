
import { createClient, SupabaseClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

/** 
 * CONFIGURAÇÃO DO SUPABASE
 * Chave JWT correta (começa com eyJ) aplicada para autenticação no banco de dados.
 */
const SUPABASE_URL = "https://lnfxsguqrmvuzlhukwoi.supabase.co".trim();
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuZnhzZ3Vxcm12dXpsaHVrd29pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk2NDc0NjUsImV4cCI6MjA4NTIyMzQ2NX0.rWv3t9khKfphgm8nIY7g4hJmLcw7PT5CpXeCY1m81XM".trim(); 

let supabase: SupabaseClient;

const logDebug = (msg: string, isError = false) => {
    const time = new Date().toLocaleTimeString();
    const style = isError ? 'color: #ff4444; font-weight: bold; border-left: 3px solid #ff4444; padding-left: 5px;' : 'color: #00ff00;';
    console.log(`%c[DEBUG ${time}] ${msg}`, style);
    
    const debugPanel = document.getElementById('debug-panel');
    if (debugPanel) {
        debugPanel.innerHTML += `<div style="${style} margin-bottom: 4px;">[${time}] ${msg}</div>`;
        debugPanel.scrollTop = debugPanel.scrollHeight;
    }
};

try {
    // Verificação de formato antes de inicializar
    if (!SUPABASE_KEY.startsWith("eyJ")) {
        logDebug("AVISO: A chave fornecida não começa com 'eyJ'. As chaves de API padrão do Supabase (anon/service_role) costumam ser JWTs longos.", true);
    }

    supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
        global: {
            headers: { 'x-application-name': 'assistencia-cloud' }
        },
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
        }
    });
} catch (e: any) {
    logDebug("Falha catastrófica ao criar cliente: " + e.message, true);
}

// Estado Local
let celulares: any[] = [];
let idSendoEditado: string | number | null = null;
let fotoBase64Temporaria = "";
let fotoFoiExcluida = false;
let estaSalvando = false;

// Seletores DOM
const listaCelulares = document.getElementById('listaCelulares') as HTMLElement;
const buscaInput = document.getElementById('busca') as HTMLInputElement;
const modalZoom = document.getElementById('modal-zoom') as HTMLElement;
const imgZoom = document.getElementById('img-zoom') as HTMLImageElement;
const closeZoom = document.querySelector('.close-zoom') as HTMLElement;
const fotoInput = document.getElementById('foto') as HTMLInputElement;
const previewContainer = document.getElementById('preview-container') as HTMLElement;
const fotoDisplay = document.getElementById('foto-atual-display') as HTMLImageElement;
const statusDot = document.getElementById('status-dot') as HTMLElement;
const statusText = document.getElementById('status-text') as HTMLElement;
const dbStatusTrigger = document.getElementById('db-status-trigger') as HTMLElement;

// Funções de Zoom
const abrirZoom = (src: string) => {
    if (!src || src.includes('via.placeholder') || src === "") return;
    imgZoom.src = src;
    modalZoom.style.display = 'flex';
};

const fecharZoom = () => {
    modalZoom.style.display = 'none';
};

// Navegação de Abas
const mudarAba = (abaId: string) => {
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    
    const targetBtn = document.getElementById(`btn-tab-${abaId}`);
    const targetContent = document.getElementById(abaId);
    
    if (targetBtn) targetBtn.classList.add('active');
    if (targetContent) targetContent.classList.add('active');
};

const previewNovaFoto = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.src = (event.target as FileReader).result as string;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                const MAX_WIDTH = 800;
                let width = img.width;
                let height = img.height;
                if (width > MAX_WIDTH) {
                    height *= MAX_WIDTH / width;
                    width = MAX_WIDTH;
                }
                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);
                const fotoCompactada = canvas.toDataURL('image/jpeg', 0.6);
                fotoDisplay.src = fotoCompactada;
                previewContainer.style.display = 'block';
                fotoBase64Temporaria = fotoCompactada; 
                fotoFoiExcluida = false;
            };
        };
        reader.readAsDataURL(input.files[0]);
    }
};

const removerFotoAtual = () => {
    if (confirm("Remover imagem?")) {
        fotoBase64Temporaria = "";
        fotoFoiExcluida = true;
        fotoInput.value = "";
        fotoDisplay.src = "";
        previewContainer.style.display = 'none';
    }
};

// Busca de dados com detecção inteligente de erros
const carregarDados = async () => {
    if (!supabase) {
        logDebug("Erro: Supabase não inicializado!", true);
        return;
    }
    
    statusText.innerText = "Conectando...";
    statusDot.className = 'status-dot'; 
    logDebug("Testando conexão com Supabase...");

    try {
        const { data, error, status } = await supabase
            .from('ordens_servico')
            .select('*')
            .order('createdAt', { ascending: false });

        if (error) {
            logDebug(`ERRO DE CONEXÃO (${status}): ${error.message}`, true);
            statusDot.className = 'status-dot warning';
            
            if (status === 401 || status === 403) {
                statusText.innerText = "Erro de Chave API (401)";
                logDebug("A chave fornecida foi REJEITADA pelo servidor. Verifique se copiou a chave 'anon' ou 'service_role' completa do painel (geralmente começa com 'eyJ').", true);
            } else if (error.code === '42P01') {
                statusText.innerText = "Tabela Inexistente";
                logDebug("A tabela 'ordens_servico' não foi encontrada no seu banco de dados.", true);
            } else {
                statusText.innerText = `Erro ${status || 'Rede'}`;
            }
        } else {
            logDebug(`Conectado com sucesso! ${data?.length || 0} registros.`);
            celulares = data || [];
            statusDot.className = 'status-dot online';
            statusText.innerText = "Sincronizado";
            renderizarLista();
        }
    } catch (err: any) {
        logDebug(`Falha de rede ou CORS: ${err.message}`, true);
        statusText.innerText = "Offline / Erro CORS";
    }
};

// CRUD
const salvarCelular = async () => {
    if (estaSalvando) return;
    
    const p = (document.getElementById('proprietario') as HTMLInputElement).value.trim();
    const mo = (document.getElementById('modelo') as HTMLInputElement).value.trim();
    const cont = (document.getElementById('contato') as HTMLInputElement).value.trim();
    const d = (document.getElementById('data') as HTMLInputElement).value;
    const def = (document.getElementById('campoDefeitos') as HTMLInputElement).value.trim();
    const v = (document.getElementById('valor') as HTMLInputElement).value;

    if (!p || !mo) { 
        alert("Cliente e Modelo são obrigatórios!"); 
        return; 
    }

    estaSalvando = true;
    const b1 = document.getElementById('btn-salvar-cadastro') as HTMLButtonElement;
    const b2 = document.getElementById('btn-salvar-defeitos') as HTMLButtonElement;
    if (b1) b1.disabled = true;
    if (b2) b2.disabled = true;

    let codigoOS;
    if (idSendoEditado) {
        const item = celulares.find(c => String(c.id) === String(idSendoEditado));
        codigoOS = item?.codigo || "OS-???";
    } else {
        const numeros = celulares.map(c => {
            const extraido = parseInt(String(c.codigo || "").replace("OS-", ""));
            return isNaN(extraido) ? -1 : extraido;
        });
        const maiorNumero = numeros.length > 0 ? Math.max(...numeros) : -1;
        codigoOS = "OS-" + (maiorNumero + 1);
    }

    let fotoFinal = "";
    if (fotoFoiExcluida) {
        fotoFinal = ""; 
    } else if (fotoBase64Temporaria) {
        fotoFinal = fotoBase64Temporaria; 
    } else if (idSendoEditado) {
        const item = celulares.find(c => String(c.id) === String(idSendoEditado));
        fotoFinal = item?.foto || "";
    }

    const agora = new Date().getTime();
    const dados = { 
        codigo: codigoOS, 
        proprietario: p, 
        data: d, 
        modelo: mo, 
        contato: cont, 
        defeitos: def, 
        valor: v, 
        foto: fotoFinal,
        updatedAt: agora
    };

    try {
        logDebug(`Tentando salvar ${codigoOS}...`);
        let res;
        if (idSendoEditado) {
            res = await supabase.from('ordens_servico').update(dados).eq('id', idSendoEditado);
        } else {
            res = await supabase.from('ordens_servico').insert([{ ...dados, createdAt: agora }]);
        }
        
        if (res.error) throw res.error;

        limparCampos();
        mudarAba('cadastro');
        alert("Salvo com sucesso!");
        await carregarDados(); 
    } catch (error: any) {
        logDebug(`Erro ao salvar: ${error.message}`, true);
        alert(`Erro ao salvar: ${error.message}`);
    } finally {
        estaSalvando = false;
        if (b1) b1.disabled = false;
        if (b2) b2.disabled = false;
    }
};

const limparCampos = () => {
    (document.getElementById('proprietario') as HTMLInputElement).value = '';
    (document.getElementById('modelo') as HTMLInputElement).value = '';
    (document.getElementById('contato') as HTMLInputElement).value = '';
    (document.getElementById('data') as HTMLInputElement).value = '';
    (document.getElementById('campoDefeitos') as HTMLInputElement).value = '';
    (document.getElementById('valor') as HTMLInputElement).value = '';
    (document.getElementById('codigo') as HTMLInputElement).value = '';
    previewContainer.style.display = 'none';
    fotoDisplay.src = '';
    fotoBase64Temporaria = "";
    fotoFoiExcluida = false;
    idSendoEditado = null;
    fotoInput.value = "";
};

const renderizarLista = () => {
    const termo = buscaInput.value.toLowerCase();
    listaCelulares.innerHTML = '';
    const filtrados = celulares.filter(c => 
        (c.proprietario || "").toLowerCase().includes(termo) || 
        (c.modelo || "").toLowerCase().includes(termo) || 
        (c.codigo || "").toLowerCase().includes(termo)
    );

    if (filtrados.length === 0) {
        listaCelulares.innerHTML = '<p style="text-align:center; color:#ccc; margin-top:20px;">Nenhum registro encontrado.</p>';
        return;
    }

    filtrados.forEach((c) => {
        const div = document.createElement('div');
        div.className = 'item-celular';
        div.id = `doc-${c.id}`;
        const fotoSrc = c.foto || 'https://via.placeholder.com/70?text=Sem+Foto';
        div.innerHTML = `
            <div class="item-header">
                <img src="${fotoSrc}" class="foto-preview" alt="Foto OS" loading="lazy">
                <div class="info">
                    <small style="color: var(--warning); font-weight: bold;">#${c.codigo}</small><br>
                    <b>${c.modelo}</b><br>
                    <small>Cliente: ${c.proprietario}</small><br>
                    <small>Data: ${c.data || '--/--/--'} | R$ ${c.valor || '0,00'}</small>
                </div>
            </div>
            <div class="defeito-box">
                <strong>Defeito:</strong> ${c.defeitos || 'Não especificado.'}
            </div>
            <div class="actions-btns">
                <button class="btn-print" data-action="imprimir" data-id="${c.id}">🖨️ IMPRIMIR</button>
                <button style="background:#f59e0b; color:white;" data-action="editar" data-id="${c.id}">✎ Editar</button>
                <button style="background:#ef4444; color:white;" data-action="excluir" data-id="${c.id}">✖</button>
            </div>
        `;
        listaCelulares.appendChild(div);
    });

    listaCelulares.onclick = (e) => {
        const target = e.target as HTMLElement;
        const btn = target.closest('button');
        const img = target.closest('.foto-preview') as HTMLImageElement;
        if (img) abrirZoom(img.src);
        if (btn) {
            const action = btn.getAttribute('data-action');
            const id = btn.getAttribute('data-id');
            if (id) {
                if (action === 'imprimir') imprimirUnico(id);
                if (action === 'editar') prepararEdicao(id);
                if (action === 'excluir') excluir(id);
            }
        }
    };
};

const prepararEdicao = (id: string | number) => {
    const item = celulares.find(c => String(c.id) === String(id));
    if (!item) return;
    idSendoEditado = id;
    fotoFoiExcluida = false;
    (document.getElementById('codigo') as HTMLInputElement).value = item.codigo || "";
    (document.getElementById('proprietario') as HTMLInputElement).value = item.proprietario || "";
    (document.getElementById('contato') as HTMLInputElement).value = item.contato || "";
    (document.getElementById('data') as HTMLInputElement).value = item.data || "";
    (document.getElementById('modelo') as HTMLInputElement).value = item.modelo || "";
    (document.getElementById('campoDefeitos') as HTMLInputElement).value = item.defeitos || "";
    (document.getElementById('valor') as HTMLInputElement).value = item.valor || "";
    if(item.foto) {
        fotoDisplay.src = item.foto;
        previewContainer.style.display = 'block';
    } else {
        previewContainer.style.display = 'none';
    }
    mudarAba('cadastro');
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

const imprimirUnico = (id: string | number) => {
    document.querySelectorAll('.item-celular').forEach(el => el.classList.remove('printing'));
    const targetEl = document.getElementById(`doc-${id}`);
    if (targetEl) {
        targetEl.classList.add('printing');
        window.print();
    }
};

const excluir = async (id: string | number) => {
    if(confirm('Excluir permanentemente da nuvem?')) {
        try {
            logDebug(`Excluindo registro ${id}...`);
            const { error } = await supabase.from('ordens_servico').delete().eq('id', id);
            if (error) throw error;
            await carregarDados();
        } catch (error: any) {
            logDebug(`Erro ao excluir: ${error.message}`, true);
            alert(`Falha ao excluir: ${error.message}`);
        }
    }
};

// Realtime
if (supabase) {
    supabase.channel('public:ordens_servico')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ordens_servico' }, () => {
        logDebug("Atualização recebida via Realtime.");
        carregarDados();
      })
      .subscribe();
}

// Event Listeners
document.getElementById('btn-tab-cadastro')?.addEventListener('click', () => mudarAba('cadastro'));
document.getElementById('btn-tab-defeitos')?.addEventListener('click', () => mudarAba('defeitos'));
document.getElementById('btn-tab-config')?.addEventListener('click', () => mudarAba('config'));
document.getElementById('btn-salvar-cadastro')?.addEventListener('click', salvarCelular);
document.getElementById('btn-salvar-defeitos')?.addEventListener('click', salvarCelular);
fotoInput?.addEventListener('change', previewNovaFoto);
document.getElementById('btn-remover-foto')?.addEventListener('click', removerFotoAtual);
buscaInput?.addEventListener('input', renderizarLista);
modalZoom?.addEventListener('click', fecharZoom);
closeZoom?.addEventListener('click', fecharZoom);

document.getElementById('btn-exportar')?.addEventListener('click', () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(celulares));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "backup_assistencia.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
});

dbStatusTrigger?.addEventListener('click', () => {
    const debugPanel = document.getElementById('debug-panel');
    if (debugPanel) {
        if (debugPanel.style.display === 'block') {
            debugPanel.style.display = 'none';
        } else {
            debugPanel.style.display = 'block';
            carregarDados(); // Tenta reconectar ao abrir o painel
        }
    }
});

// Inicialização
logDebug("Assistência Cloud Iniciada.");
carregarDados();
