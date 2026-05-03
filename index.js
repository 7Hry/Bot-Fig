const express = require('express');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const sharp = require('sharp');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));
app.get('/', (req, res) => res.sendFile(__dirname + '/public/index.html'));

let sock = null;
let qrCodeCurrent = null;

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('./sessions');

    sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
    });

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            qrCodeCurrent = qr;
            io.emit('qr', qr);  // Envia QR pro painel web
            qrcode.generate(qr, { small: true });
        }
        
        if (connection === 'open') {
            console.log('✅ StickerGod Ω + Painel ONLINE!');
            io.emit('status', 'connected');
        }
        
        if (connection === 'close') {
            if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) startBot();
        }
    });

    sock.ev.on('creds.update', saveCreds);

    // Eventos de mensagens
    sock.ev.on('messages.upsert', async ({ messages }) => {
        const m = messages[0];
        if (!m.message) return;

        const from = m.key.remoteJid;
        const text = (m.message.conversation || m.message.extendedTextMessage?.text || '').toLowerCase().trim();

        if (['!s', '!sticker', '!fig'].includes(text)) createSticker(from, m, false);
        if (text === '!ss') createSticker(from, m, true);
    });
}

async function createSticker(from, m, removeBg) {
    try {
        const quoted = m.message.extendedTextMessage?.contextInfo?.quotedMessage;
        const media = quoted || m.message;
        const buffer = await require('@whiskeysockets/baileys').downloadMediaMessage(media);

        let processed = buffer;
        if (removeBg) processed = await sharp(buffer).png().toBuffer();

        const sticker = await sharp(processed)
            .resize(512, 512, { fit: 'contain', background: { r:0,g:0,b:0,alpha:0 }})
            .webp({ quality: 85 })
            .toBuffer();

        await sock.sendMessage(from, { sticker, packname: "StickerGod Ω • Dedão", author: "Web" });
    } catch (e) {
        sock.sendMessage(from, { text: '❌ Erro no sticker' });
    }
}

// WebSocket pro painel
io.on('connection', (socket) => {
    console.log('Painel web conectado');
    if (qrCodeCurrent) socket.emit('qr', qrCodeCurrent);
});

server.listen(PORT, () => console.log(`🚀 Painel rodando na porta ${PORT}`));

startBot();