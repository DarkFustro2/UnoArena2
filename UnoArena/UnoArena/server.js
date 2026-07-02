const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, { cors: { origin: "*" } });

app.use(express.static('public'));

let rooms = {};

// ---------- Yardımcı Fonksiyonlar ----------

function createDeck() {
  const colors = ['red', 'blue', 'green', 'yellow'];
  const values = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'Skip', 'Reverse', '+2'];
  let deck = [];

  for (let color of colors) {
    for (let value of values) {
      deck.push({ color, value });
      if (value !== '0') deck.push({ color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ color: 'black', value: 'Wild' });
    deck.push({ color: 'black', value: '+4' });
  }
  return shuffle(deck);
}

function shuffle(arr) {
  // Fisher-Yates - Math.random() ile sort() kullanmak güvenilir bir karıştırma değildir
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function drawCards(room, player, count) {
  let drawn = [];
  for (let i = 0; i < count; i++) {
    if (room.deck.length === 0) reshuffleDiscardIntoDeck(room);
    if (room.deck.length === 0) break; // hiç kart kalmadıysa dur
    const card = room.deck.pop();
    player.cards.push(card);
    drawn.push(card);
  }
  return drawn;
}

function reshuffleDiscardIntoDeck(room) {
  if (room.discardPile.length <= 1) return;
  const topCard = room.discardPile.pop();
  room.deck = shuffle(room.discardPile);
  room.discardPile = [topCard];
}

function findRoomBySocket(socketId) {
  for (let code in rooms) {
    const room = rooms[code];
    if (room.players.some(p => p.id === socketId)) return code;
  }
  return null;
}

function nextIndex(room, from) {
  return (from + room.direction + room.players.length) % room.players.length;
}

function activePlayer(room) {
  return room.players[room.currentTurn];
}

function processCardAction(room, playedCard) {
  if (playedCard.value === 'Reverse') {
    room.direction *= -1;
    // İki kişilik oyunda Reverse fiilen Skip gibi davranır (sıra atan oyuncuya geri döner)
    if (room.players.length === 2) {
      room.currentTurn = nextIndex(room, room.currentTurn);
      return;
    }
  }

  let nextTurn = nextIndex(room, room.currentTurn);

  if (playedCard.value === 'Skip') {
    nextTurn = nextIndex(room, nextTurn);
  } else if (playedCard.value === '+2') {
    const victim = room.players[nextTurn];
    drawCards(room, victim, 2);
    nextTurn = nextIndex(room, nextTurn);
  }
  room.currentTurn = nextTurn;
}

function checkWin(room, roomCode, player) {
  if (player.cards.length === 0) {
    io.to(roomCode).emit('gameOver', { winner: player.name });
    delete rooms[roomCode];
    return true;
  }
  return false;
}

function sendStateToAll(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;

  room.players.forEach((player, index) => {
    const opponents = room.players
      .filter(p => p.id !== player.id)
      .map(p => ({ name: p.name, cardCount: p.cards.length, isHost: p.id === room.host }));

    io.to(player.id).emit('gameStateUpdate', {
      myCards: player.cards,
      myName: player.name,
      opponents: opponents,
      discardPile: room.discardPile,
      deckCount: room.deck.length,
      isMyTurn: room.currentTurn === index && !room.pendingColorChange,
      currentTurnName: room.players[room.currentTurn].name,
      pendingColorChange: room.pendingColorChange,
      direction: room.direction
    });
  });
}

function broadcastLobby(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;
  io.to(roomCode).emit('playerJoined', {
    players: room.players.map(p => ({ name: p.name, id: p.id, isHost: p.id === room.host })),
    hostId: room.host
  });
}

// ---------- Socket Olayları ----------

io.on('connection', (socket) => {

  // 1. Oda Oluşturma
  socket.on('createRoom', (data) => {
    let roomCode;
    do {
      roomCode = Math.random().toString(36).substring(2, 7).toUpperCase();
    } while (rooms[roomCode]);

    const playerName = (data && data.name && data.name.trim()) || "Oyuncu 1";

    rooms[roomCode] = {
      host: socket.id,
      players: [{ id: socket.id, name: playerName, cards: [] }],
      started: false,
      deck: [],
      discardPile: [],
      currentTurn: 0,
      direction: 1,
      pendingColorChange: false
    };
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.emit('roomCreated', { roomCode, players: rooms[roomCode].players, hostId: socket.id });
  });

  // 2. Odaya Katılma
  socket.on('joinRoom', (data) => {
    const roomCode = data && data.roomCode ? data.roomCode.trim().toUpperCase() : "";
    const playerName = (data && data.name && data.name.trim()) || "Oyuncu";

    if (!roomCode || !rooms[roomCode]) {
      return socket.emit('errorMsg', 'Oda bulunamadı veya kod yanlış!');
    }
    const room = rooms[roomCode];
    if (room.players.length >= 4) {
      return socket.emit('errorMsg', 'Oda dolu! (Maksimum 4 kişi)');
    }
    if (room.started) {
      return socket.emit('errorMsg', 'Bu oda için oyun zaten başladı!');
    }

    room.players.push({ id: socket.id, name: playerName, cards: [] });
    socket.join(roomCode);
    socket.data.roomCode = roomCode;

    socket.emit('joinedRoom', { roomCode, players: room.players, hostId: room.host });
    broadcastLobby(roomCode);
  });

  // 3. Oyunu Başlatma
  socket.on('startGame', (roomCode) => {
    const room = rooms[roomCode];
    if (!room) return socket.emit('errorMsg', 'Oda bulunamadı!');
    if (room.host !== socket.id) return socket.emit('errorMsg', 'Sadece oda kurucusu oyunu başlatabilir!');
    if (room.players.length < 2) return socket.emit('errorMsg', 'Oyunu başlatmak için en az 2 oyuncu gerekiyor!');

    room.started = true;
    room.deck = createDeck();
    room.discardPile = [];
    room.direction = 1;
    room.pendingColorChange = false;

    room.players.forEach(player => {
      player.cards = [];
      drawCards(room, player, 7);
    });

    let firstCard = room.deck.pop();
    while (firstCard.color === 'black') {
      room.deck.unshift(firstCard);
      firstCard = room.deck.pop();
    }
    room.discardPile.push(firstCard);
    room.currentTurn = 0;

    // İlk kart özel bir aksiyon kartıysa uygula (Skip/Reverse/+2)
    if (['Skip', 'Reverse', '+2'].includes(firstCard.value)) {
      processCardAction(room, firstCard);
    }

    sendStateToAll(roomCode);
  });

  // 4. Kart Atma
  socket.on('playCard', (data) => {
    const roomCode = data && data.roomCode;
    const room = rooms[roomCode];
    if (!room) return socket.emit('errorMsg', 'Oda bulunamadı!');
    if (!room.started) return socket.emit('errorMsg', 'Oyun henüz başlamadı!');
    if (room.pendingColorChange) return socket.emit('errorMsg', 'Önce renk seçimi bekleniyor!');

    const player = activePlayer(room);
    if (player.id !== socket.id) {
      return socket.emit('errorMsg', 'Sıra sende değil!');
    }

    const topCard = room.discardPile[room.discardPile.length - 1];
    const playedCard = data.card;
    if (!playedCard) return;

    const isValid = playedCard.color === topCard.color ||
                     playedCard.value === topCard.value ||
                     playedCard.color === 'black';

    if (!isValid) {
      return socket.emit('errorMsg', 'Bu kartı oynayamazsın! Renk veya değer uyuşmuyor.');
    }

    const cardIndex = player.cards.findIndex(c => c.color === playedCard.color && c.value === playedCard.value);
    if (cardIndex === -1) {
      return socket.emit('errorMsg', 'Bu kart elinde yok!');
    }

    player.cards.splice(cardIndex, 1);
    room.discardPile.push(playedCard);

    if (checkWin(room, roomCode, player)) return;

    if (playedCard.color === 'black') {
      room.pendingColorChange = true;
      socket.emit('chooseColor', { value: playedCard.value });
      sendStateToAll(roomCode);
      return;
    }

    processCardAction(room, playedCard);
    sendStateToAll(roomCode);
  });

  // Renk Seçimi Sonrası (Wild / +4)
  socket.on('colorSelected', (data) => {
    const roomCode = data && data.roomCode;
    const room = rooms[roomCode];
    if (!room || !room.pendingColorChange) return;

    const validColors = ['red', 'blue', 'green', 'yellow'];
    if (!validColors.includes(data.color)) return;

    const topCard = room.discardPile[room.discardPile.length - 1];
    topCard.color = data.color;
    room.pendingColorChange = false;

    if (topCard.value === '+4') {
      const nextTurn = nextIndex(room, room.currentTurn);
      const victim = room.players[nextTurn];
      drawCards(room, victim, 4);
      room.currentTurn = nextIndex(room, nextTurn);
    } else {
      room.currentTurn = nextIndex(room, room.currentTurn);
    }

    sendStateToAll(roomCode);
  });

  // Kart Çekme
  socket.on('drawCard', (roomCode) => {
    const room = rooms[roomCode];
    if (!room) return socket.emit('errorMsg', 'Oda bulunamadı!');
    if (!room.started) return;
    if (room.pendingColorChange) return socket.emit('errorMsg', 'Önce renk seçimi bekleniyor!');

    const player = activePlayer(room);
    if (player.id !== socket.id) {
      return socket.emit('errorMsg', 'Sıra sende değil!');
    }

    drawCards(room, player, 1);
    room.currentTurn = nextIndex(room, room.currentTurn);
    sendStateToAll(roomCode);
  });

  // Odadan Çıkma
  socket.on('leaveRoom', (roomCode) => {
    handleLeave(socket, roomCode);
    socket.emit('leftRoom');
  });

  socket.on('disconnect', () => {
    const roomCode = socket.data.roomCode || findRoomBySocket(socket.id);
    if (roomCode) handleLeave(socket, roomCode);
  });

  function handleLeave(socket, roomCode) {
    const room = rooms[roomCode];
    if (!room) return;

    const leavingWasActive = room.started && activePlayer(room).id === socket.id;
    const activeIdBefore = room.started ? activePlayer(room).id : null;

    room.players = room.players.filter(p => p.id !== socket.id);
    socket.leave(roomCode);

    if (room.players.length === 0) {
      delete rooms[roomCode];
      return;
    }

    // Host ayrıldıysa yeni host ata, oyunu iptal etme
    if (room.host === socket.id) {
      room.host = room.players[0].id;
    }

    if (room.started) {
      if (room.players.length < 2) {
        io.to(roomCode).emit('gameOver', { winner: room.players[0] ? room.players[0].name : null, reason: 'Rakip oyundan ayrıldı.' });
        delete rooms[roomCode];
        return;
      }

      if (leavingWasActive) {
        // Sıra zaten ayrılan oyuncudaydı; aynı index artık bir sonraki oyuncuyu gösteriyor
        room.currentTurn = room.currentTurn % room.players.length;
      } else {
        // Sırası gelmemiş biri ayrıldıysa, aktif oyuncunun index'ini yeni diziye göre bul
        const newIndex = room.players.findIndex(p => p.id === activeIdBefore);
        room.currentTurn = newIndex > -1 ? newIndex : 0;
      }
      sendStateToAll(roomCode);
    }

    broadcastLobby(roomCode);
  }
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => console.log(`Sunucu aktif. Port: ${PORT}`));
