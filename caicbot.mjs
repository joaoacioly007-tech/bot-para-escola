// caicbot_final.mjs
import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} from '@whiskeysockets/baileys'
import qrcode from 'qrcode-terminal'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// ===== CONFIGURAÇÃO DE GRUPOS =====
const GRUPOS = {
    FUNDAMENTAL_1: '120363397239787335@g.us', // 1º ao 5º
    FUNDAMENTAL_2: '120363397239787335@g.us', // 6º ao 9º
    EJA: '120363415859334459@g.us',
    DECLARACOES: '120363379814609679@g.us'
}

const estados = {}
let sock = null

// ===== UTILIDADES =====
function log(mensagem) {
    const time = new Date().toLocaleString('pt-BR')
    console.log(`[${time}] ${mensagem}`)
}

function validarData(data) {
    const regex = /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/
    return regex.test(data)
}

function validarTelefone(tel) {
    const numeros = tel.replace(/\D/g, '')
    return numeros.length >= 10 && numeros.length <= 13
}

function processarTurma(input) {
    const original = input.toLowerCase()
    const numeros = input.replace(/\D/g, '').trim()

    if (original.includes('eja')) {
        const periodo = numeros || "I"
        return { tipo: 'EJA', display: `EJA - ${periodo}º Período`, grupo: GRUPOS.EJA }
    }

    const ano = parseInt(numeros)
    if (ano >= 1 && ano <= 5) {
        return { tipo: 'F1', display: `${ano}º Ano (Fundamental 1)`, grupo: GRUPOS.FUNDAMENTAL_1 }
    } else if (ano >= 6 && ano <= 9) {
        return { tipo: 'F2', display: `${ano}º Ano (Fundamental 2)`, grupo: GRUPOS.FUNDAMENTAL_2 }
    }
    return null 
}

// ===== MENU COM MÍDIA =====
async function enviarMenuCompleto(from, nomeUsuario) {
    try {
        const caminhoImagem = path.join(__dirname, 'imagem_menu.jpg')
        if (fs.existsSync(caminhoImagem)) {
            await sock.sendMessage(from, { image: fs.readFileSync(caminhoImagem), caption: '📌 *MENU CAIC*' })
        }
        await sock.sendMessage(from, {
            text: `👋 *OLÁ, ${nomeUsuario.toUpperCase()}!*\n\n1️⃣ *JUSTIFICAR FALTA*\n2️⃣ *GRUPOS DO COLÉGIO*\n3️⃣ *SOLICITAR DOCUMENTO*\n4️⃣ *SOLICITAR MATRÍCULA*\n0️⃣ *ENCERRAR*\n\n*DIGITE O NÚMERO:*`
        })
    } catch (e) { log(`Erro menu: ${e.message}`) }
}

// ===== FLUXO DE MENSAGENS =====
async function processarMensagem(from, text, nomeUsuario) {
    const textLower = text.toLowerCase().trim()
    
    if (['oi', 'ola', 'olá', 'menu', 'inicio', 'caic', 'bom dia', 'boa tarde', 'boa noite'].includes(textLower)) {
        estados[from] = { passo: 'menu' }
        await enviarMenuCompleto(from, nomeUsuario)
        return
    }

    if (!estados[from]) return
    const estado = estados[from]

    if (estado.passo === 'menu') {
        if (text === '1') { estado.fluxo = 'falta'; estado.passo = 'nome'; await sock.sendMessage(from, { text: '👤 *NOME DO ALUNO:*' }) }
        else if (text === '2') { await sock.sendMessage(from, { text: '📢 *GRUPOS:* https://linktr.ee/arthur.ramos7' }) }
        else if (text === '3') { estado.fluxo = 'declaracao'; estado.passo = 'nome'; await sock.sendMessage(from, { text: '📄 *NOME DO ALUNO:*' }) }
        else if (text === '4') { estado.fluxo = 'matricula'; estado.passo = 'nome'; await sock.sendMessage(from, { text: '🎓 *NOME DO ALUNO:*' }) }
        else if (text === '0') { delete estados[from]; await sock.sendMessage(from, { text: '✅ Atendimento encerrado.' }) }
        return
    }

    if (estado.passo === 'nome') {
        estado.nome = text; estado.passo = 'turma'
        await sock.sendMessage(from, { text: '🏫 *TURMA OU PERÍODO EJA?*\n(Ex: 4, 8, EJA 2)' })
        return
    }

    if (estado.passo === 'turma') {
        const info = processarTurma(text)
        if (!info) return await sock.sendMessage(from, { text: '❌ *Turma inválida.* Digite o ano (1 a 9) ou EJA.' })
        estado.turmaInfo = info; estado.passo = 'data'
        await sock.sendMessage(from, { text: '📅 *DATA (DD/MM/AAAA):*' })
        return
    }

    if (estado.passo === 'data') {
        if (!validarData(text)) return await sock.sendMessage(from, { text: '❌ *Data incorreta.* Use o formato: 15/05/2024' })
        estado.data = text; estado.passo = 'motivo'
        await sock.sendMessage(from, { text: '📝 *MOTIVO DA SOLICITAÇÃO:*' })
        return
    }

    if (estado.passo === 'motivo') {
        estado.motivo = text
        if (estado.fluxo === 'matricula') {
            estado.passo = 'nome_responsavel'
            await sock.sendMessage(from, { text: '👨‍👩‍👧 *NOME DO RESPONSÁVEL:*' })
        } else {
            estado.passo = 'contato'
            await sock.sendMessage(from, { text: '📱 *SEU WHATSAPP COM DDD:*' })
        }
        return
    }

    if (estado.passo === 'nome_responsavel') {
        estado.responsavel = text; estado.passo = 'cpf'
        await sock.sendMessage(from, { text: '🆔 *CPF DO RESPONSÁVEL:*' })
        return
    }
    if (estado.passo === 'cpf') {
        estado.cpf = text; estado.passo = 'endereco'
        await sock.sendMessage(from, { text: '🏠 *ENDEREÇO COMPLETO:*' })
        return
    }
    if (estado.passo === 'endereco') {
        estado.endereco = text; estado.passo = 'contato'
        await sock.sendMessage(from, { text: '📱 *WHATSAPP DO RESPONSÁVEL (com DDD):*' })
        return
    }

    if (estado.passo === 'contato') {
        if (!validarTelefone(text)) return await sock.sendMessage(from, { text: '❌ *Número inválido.* Ex: 82999998888' })
        estado.telefone = text; estado.passo = 'email'
        await sock.sendMessage(from, { text: '📧 *E-MAIL (ou digite NÃO):*' })
        return
    }

    if (estado.passo === 'email') {
        estado.email = text.toLowerCase() === 'nao' ? 'Não informado' : text
        await finalizar(from, estado)
    }
}

async function finalizar(from, estado) {
    const link = `https://wa.me/55${estado.telefone.replace(/\D/g, '')}`
    let relatorio = `📌 *SOLICITAÇÃO: ${estado.fluxo.toUpperCase()}*\n\n👤 *ALUNO:* ${estado.nome}\n🏫 *TURMA:* ${estado.turmaInfo.display}\n📅 *DATA:* ${estado.data}\n📝 *MOTIVO:* ${estado.motivo}\n`
    
    if (estado.fluxo === 'matricula') {
        relatorio += `👨‍👩‍👧 *RESP:* ${estado.responsavel}\n🆔 *CPF:* ${estado.cpf}\n🏠 *END:* ${estado.endereco}\n`
    }
    relatorio += `\n📞 *CONTATO:* ${estado.telefone}\n📧 *EMAIL:* ${estado.email}\n🔗 *LINK:* ${link}`

    const destino = (estado.fluxo === 'falta') ? estado.turmaInfo.grupo : GRUPOS.DECLARACOES
    
    await sock.sendMessage(destino, { text: relatorio })
    await sock.sendMessage(from, { text: '✅ *ENVIADO!* A secretaria recebeu seus dados.' })
    delete estados[from]
}

// ===== INICIALIZAÇÃO DO BOT COM RECONEXÃO E QR CODE =====
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sessao_caic')
    const { version } = await fetchLatestBaileysVersion()

    sock = makeWASocket({
        auth: state,
        version,
        browser: ['CAIC-BOT', 'Chrome', '3.0'],
        syncFullHistory: false
    })

    // Salva as credenciais para permanecer logado
    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update

        // Mostra o QR Code no terminal se precisar conectar
        if (qr) {
            console.log('\n📱 ESCANEIE O QR CODE ABAIXO PARA CONECTAR:\n')
            qrcode.generate(qr, { small: false })
        }

        if (connection === 'open') {
            log('✅ BOT ONLINE E CONECTADO!')
        }

        if (connection === 'close') {
            const code = lastDisconnect?.error?.output?.statusCode
            const shouldReconnect = code !== DisconnectReason.loggedOut
            
            log(`🔄 Conexão fechada (${code}). Reconectando: ${shouldReconnect}`)
            
            if (shouldReconnect) {
                setTimeout(() => startBot(), 5000) // Tenta reconectar em 5s
            } else {
                log('❌ Deslogado manualmente. Apague a pasta "sessao_caic" para gerar novo QR.')
            }
        }
    })

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0]
        if (!msg.message || msg.key.fromMe) return
        const from = msg.key.remoteJid
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ''
        const nome = msg.pushName || 'Usuário'
        if (text) await processarMensagem(from, text, nome)
    })
}

// Inicia o bot
startBot()