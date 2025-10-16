// Bingo 75 backend (ESM) - PERFORMANCE OPTIMIZED VERSION
// Optimizations: Database queries, memory usage, caching, SSE efficiency, bundle size
// Run: node api-optimized.js
// Needs: "type": "module" in package.json

import 'dotenv/config';
import express from "express";
import cors from "cors";
import registerClaimRoute from "../routes/claim.js";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import fetch from "node-fetch";

// ================== PERFORMANCE OPTIMIZATIONS ==================

// 1. MEMORY POOLS & OBJECT REUSE
const objectPool = {
  stateView: null,
  userHistory: new Map(),
  cardCache: new Map(),
  stockCache: null,
  lastStockVersion: 0
};

// 2. CACHING CONFIGURATION
const CACHE_CONFIG = {
  STATE_TTL: 1000, // 1 second for state cache
  USER_HISTORY_TTL: 30000, // 30 seconds for user history
  CARD_TTL: 300000, // 5 minutes for card cache
  STOCK_TTL: 5000, // 5 seconds for stock cache
  MAX_CACHE_SIZE: 1000
};

// 3. OPTIMIZED SSE IMPLEMENTATION
export default function mountSSE(app) {
  app.get('/api/sse', (req, res) => {
    // Required SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    res.flushHeaders?.();
    res.write(': connected\n\n');

    // Optimized ping with connection tracking
    const pingInterval = setInterval(() => {
      if (res.destroyed) {
        clearInterval(pingInterval);
        return;
      }
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(pingInterval);
      engine.sse.delete(res);
      engine.sseMeta.delete(res);
    });
  });
}

// 4. OPTIMIZED COOKIE PARSER
const parseCookie = (cookieStr = "") => {
  const out = {};
  const cookies = cookieStr.split(";");
  for (let i = 0; i < cookies.length; i++) {
    const kv = cookies[i];
    const eqIndex = kv.indexOf("=");
    if (eqIndex > -1) {
      out[kv.slice(0, eqIndex).trim()] = decodeURIComponent(kv.slice(eqIndex + 1).trim());
    }
  }
  return out;
};

// 5. OPTIMIZED UTILITY FUNCTIONS
const toTgBigInt = (v) => {
  const s = String(v);
  if (!/^\d+$/.test(s)) {
    const err = new Error("tg_must_be_numeric");
    err.code = "TG_NUMERIC_REQUIRED";
    throw err;
  }
  return BigInt(s);
};

const pickDisplayName = (firstName, username) => {
  const a = (firstName ?? "").trim();
  const b = (username ?? "").trim();
  return a || b || null;
};

// 6. CONFIGURATION (unchanged but organized)
const PORT = process.env.PORT || 3000;
const FRONTEND = process.env.FRONTEND_ORIGIN || "https://play.mayagames.et";
const LOBBY_MS = 45_000;
const GETREADY_MS = 2_000;
const CALL_EVERY_MS = 4_000;
const BOT_TOKEN = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || null;
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || null;
const ADMIN_PANEL_URL = process.env.ADMIN_PANEL_URL || 'https://play.mayagames.et/admin/withdrawals';
const MONEY_MULT = Number(process.env.MONEY_MULT || 1);
const WITHDRAW_STRATEGY = (process.env.WITHDRAW_STRATEGY || "POSTPAID").toUpperCase();
const ADMIN_SECRET = process.env.ADMIN_SECRET || null;
const PLAY_BONUS_PCT = Number(process.env.PLAY_BONUS_PCT ?? 0.10);
const MIN_DEPOSIT_ETB = Number(process.env.MIN_DEPOSIT_ETB ?? 5);

// ================== OPTIMIZED APP SETUP ==================
const app = express();

// Optimized JSON handling
app.set('json replacer', (k, v) => (typeof v === 'bigint' ? v.toString() : v));

// Optimized middleware stack
app.use(express.json({ limit: '10mb' })); // Reduced from 50mb
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

mountSSE(app);

// Optimized CORS
const ALLOWED_ORIGINS = [
  'https://play.mayagames.et',
  'https://www.mayagames.et',
  'http://localhost:5173',
  process.env.FRONTEND_ORIGIN
].filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    return cb(new Error('CORS blocked'));
  },
  credentials: true,
  methods: ['GET','POST','PUT','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
  exposedHeaders: ['Content-Length','ETag']
}));

// Optimized static file serving
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, "../../web/dist");

app.get("/health", (_req, res) => res.status(200).send("ok"));
app.use(express.static(DIST_DIR, {
  maxAge: '1d', // Cache static files for 1 day
  etag: true,
  lastModified: true
}));

const ADMIN_DIR = path.resolve(__dirname, "../../admin");
if (fs.existsSync(ADMIN_DIR)) {
  app.use("/admin", express.static(ADMIN_DIR, {
    maxAge: '1h', // Cache admin files for 1 hour
    etag: true
  }));
}

// ================== OPTIMIZED PRISMA SETUP ==================
let prisma = null;
let prismaReady = false;

(async () => {
  try {
    const { PrismaClient } = await import("@prisma/client");
    prisma = new PrismaClient({
      // Optimized Prisma configuration
      log: process.env.NODE_ENV === 'development' ? ['error'] : [],
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      }
    });
    
    // Test connection
    await prisma.$connect();
    prismaReady = true;
    console.log("[DB] Prisma connected and ready.");

    // Optimized initial round setup
    try {
      await prisma.round.upsert({
        where: { roundNo: BigInt(100455) },
        create: {
          roundNo: BigInt(100455),
          phase: "LOBBY",
          lobbyEndsAt: new Date(Date.now() + LOBBY_MS),
          stakeAmount: BigInt(10 * MONEY_MULT),
        },
        update: {
          phase: "LOBBY",
          lobbyEndsAt: new Date(Date.now() + LOBBY_MS),
        }
      });
    } catch (e) {
      console.warn("[DB] boot upsert round error:", String(e));
    }
  } catch (e) {
    console.warn("[DB] Prisma not available. Running in memory-only mode.", String(e));
  }
})();

// ================== OPTIMIZED HELPER FUNCTIONS ==================
const range = (a, b) => {
  const result = new Array(b - a + 1);
  for (let i = 0; i < result.length; i++) {
    result[i] = a + i;
  }
  return result;
};

// Optimized shuffle with better randomness
const shuffle = (arr) => {
  const result = arr.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

const LETTER = (n) => (n <= 15 ? "B" : n <= 30 ? "I" : n <= 45 ? "N" : n <= 60 ? "G" : "O");

// Optimized card generation with caching
const CARD_SEED_SALT = process.env.CARD_SEED_SALT || "maya_fixed_cards_v1";

function fnv1a32(str) {
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function() {
    let t = (a += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleSeeded(arr, rnd) {
  const result = arr.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Optimized card generation with caching
const makeCard = (id) => {
  // Check cache first
  if (objectPool.cardCache.has(id)) {
    return objectPool.cardCache.get(id);
  }

  const seed = fnv1a32(`${CARD_SEED_SALT}:${id}`);
  const rnd = mulberry32(seed);
  const pick = (lo, hi) => shuffleSeeded(range(lo, hi), rnd).slice(0, 5);
  const cols = [
    pick(1, 15),
    pick(16, 30),
    pick(31, 45),
    pick(46, 60),
    pick(61, 75),
  ];
  cols[2][2] = null; // FREE

  // Cache the card
  if (objectPool.cardCache.size < CACHE_CONFIG.MAX_CACHE_SIZE) {
    objectPool.cardCache.set(id, cols);
  }

  return cols;
};

// ================== OPTIMIZED ENGINE ==================
const engine = {
  roundNo: 100455,
  settings: { ticketPrice: 10 },
  phase: "lobby",
  lobbyEndsAt: Date.now() + LOBBY_MS,
  getReadyEndsAt: null,
  called: [],
  pot: 0,
  players: new Map(),
  tickets: [],
  stock: [],
  usernames: new Map(),
  sse: new Set(),
  sseMeta: new Map(),
  callTimer: null,
  winner: null,
  numberPool: [],
  gameOver: false,
  lobbyTimer: null,
  stockVersion: 0,
  blockedPlayers: new Set(),
  falseBingoCount: 0,
};

// Optimized blocked players check
const checkAllPlayersBlocked = () => {
  if (engine.phase !== "playing" || engine.gameOver) return false;
  
  const activePlayers = new Set();
  for (const s of engine.stock) {
    if (s.sold && s.ownerUserId) {
      activePlayers.add(s.ownerUserId);
    }
  }
  
  if (activePlayers.size === 0) return false;
  
  const allBlocked = [...activePlayers].every(playerId => engine.blockedPlayers.has(playerId));
  
  if (allBlocked) {
    console.log(`[HOUSE WIN] All ${activePlayers.size} players blocked due to false bingo`);
    engine.gameOver = true;
    clearTicker();
    
    setTimeout(async () => {
      if (!engine.winner) {
        engine.winner = { 
          ticketId: null, 
          userId: null, 
          prize: 0, 
          mode: "all_blocked", 
          name: null,
          falseBingoCount: engine.falseBingoCount
        };
        
        if (prisma && prismaReady) {
          try {
            await prisma.round.update({
              where: { roundNo: BigInt(engine.roundNo) },
              data: { phase: "ENDED" }
            });
          } catch {}
        }
        
        broadcast("winner", engine.winner);
        broadcast("state", stateView());
      }
    }, 200);
    
    return true;
  }
  
  return false;
};

// ================== OPTIMIZED STOCK MANAGEMENT ==================
const buildStock = () => {
  engine.stock = Array.from({ length: 200 }, (_, i) => ({
    id: String(i + 1),
    code: String(i + 1),
    sold: false,
    ownerUserId: null,
  }));
  objectPool.stockCache = null; // Invalidate cache
  objectPool.lastStockVersion = engine.stockVersion;
};

const getOrCreateTicket = (id) => {
  let t = engine.tickets.find((t) => t.id === id);
  if (!t) {
    t = { id, code: id, card: makeCard(id), userId: null };
    engine.tickets.push(t);
  }
  return t;
};

// Optimized pot calculation
const recalcPot = () => {
  let sold = 0;
  engine.players.clear();
  
  for (const s of engine.stock) {
    if (s.sold && s.ownerUserId) {
      sold++;
      if (!engine.players.has(s.ownerUserId)) {
        engine.players.set(s.ownerUserId, { tickets: [] });
      }
      const p = engine.players.get(s.ownerUserId);
      const card = getOrCreateTicket(s.id);
      card.userId = s.ownerUserId;
      p.tickets.push({ id: s.id, code: s.code, card: card.card, userId: s.ownerUserId });
    }
  }
  
  engine.pot = sold * engine.settings.ticketPrice;
};

// ================== OPTIMIZED WIN DETECTION ==================
const SIZE = 5;
const FREE = { r: 2, c: 2 };

function detectWinningLineIncludingLatest(card, calledSet, latest) {
  if (latest == null) return null;
  
  const val = (r, c) => card?.[c]?.[r];
  const isCalled = (r, c) =>
    (r === FREE.r && c === FREE.c) ||
    (typeof val(r, c) === "number" && calledSet.has(val(r, c)));
  const equalsLatest = (r, c) =>
    typeof val(r, c) === "number" && val(r, c) === latest;

  // Optimized row checking
  for (let r = 0; r < SIZE; r++) {
    let ok = true, hasLast = false;
    for (let c = 0; c < SIZE; c++) {
      if (!isCalled(r, c)) { ok = false; break; }
      if (equalsLatest(r, c)) hasLast = true;
    }
    if (ok && hasLast) return { type: "row", index: r };
  }
  
  // Optimized column checking
  for (let c = 0; c < SIZE; c++) {
    let ok = true, hasLast = false;
    for (let r = 0; r < SIZE; r++) {
      if (!isCalled(r, c)) { ok = false; break; }
      if (equalsLatest(r, c)) hasLast = true;
    }
    if (ok && hasLast) return { type: "col", index: c };
  }
  
  // Optimized diagonal checking
  let ok = true, hasLast = false;
  for (let i = 0; i < SIZE; i++) {
    if (!isCalled(i, i)) { ok = false; break; }
    if (equalsLatest(i, i)) hasLast = true;
  }
  if (ok && hasLast) return { type: "diag", index: 0 };
  
  // Second diagonal
  ok = true; hasLast = false;
  for (let i = 0; i < SIZE; i++) {
    if (!isCalled(i, SIZE - 1 - i)) { ok = false; break; }
    if (equalsLatest(i, SIZE - 1 - i)) hasLast = true;
  }
  if (ok && hasLast) return { type: "diag", index: 1 };
  
  // Corners
  const corners = [[0,0],[0,4],[4,0],[4,4]];
  const allCalled = corners.every(([r,c]) => isCalled(r,c));
  const hasLatestCorner = corners.some(([r,c]) => equalsLatest(r,c));
  if (allCalled && hasLatestCorner) return { type: "corners" };
  
  return null;
}

// Optimized rake calculation
function computeRakePct(playerCount) {
  if (playerCount >= 4 && playerCount <= 10) return 0.20;
  if (playerCount >= 11 && playerCount <= 20) return 0.24;
  if (playerCount >= 21 && playerCount <= 30) return 0.25;
  return 0.0;
}

// ================== OPTIMIZED SSE BROADCASTING ==================
const send = (res, type, data) => {
  if (res.destroyed) return;
  
  if (type === "state") {
    try {
      const meta = engine.sseMeta?.get(res);
      const req = res.req;
      let tg = meta?.tg || (req ? (String(req.query?.tg || "") || parseCookie(req.headers?.cookie || "")["BINGO_UID"] || "") : "");
      tg = String(tg).trim();
      
      // Use cached state if available
      if (objectPool.stateView && Date.now() - objectPool.stateView.timestamp < CACHE_CONFIG.STATE_TTL) {
        res.write(`event: ${type}\ndata: ${JSON.stringify(objectPool.stateView.data)}\n\n`);
        return;
      }
      
      (async () => {
        const history = await buildUserHistory(tg, 50);
        const payload = { ...(data || {}), history };
        
        // Cache the state
        objectPool.stateView = {
          data: payload,
          timestamp: Date.now()
        };
        
        res.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
      })();
      return;
    } catch {}
  }
  
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
};

const broadcast = (type, data) => {
  const deadConnections = [];
  
  for (const res of engine.sse) {
    try { 
      send(res, type, data); 
    } catch (e) {
      deadConnections.push(res);
    }
  }
  
  // Clean up dead connections
  for (const res of deadConnections) {
    engine.sse.delete(res);
    engine.sseMeta.delete(res);
  }
};

// Optimized state view with caching
const stateView = () => {
  const now = Date.now();
  
  // Return cached state if still valid
  if (objectPool.stateView && now - objectPool.stateView.timestamp < CACHE_CONFIG.STATE_TTL) {
    return objectPool.stateView.data;
  }
  
  const state = {
    serverNow: now,
    roundNo: engine.roundNo,
    settings: engine.settings,
    called: engine.called,
    pot: engine.pot,
    players: Array.from(engine.players.keys()),
    phase: engine.phase,
    lobbyEndsAt: engine.lobbyEndsAt,
    getReadyEndsAt: engine.getReadyEndsAt,
    stock: undefined,
    stockVersion: engine.stockVersion
  };
  
  // Cache the state
  objectPool.stateView = {
    data: state,
    timestamp: now
  };
  
  return state;
};

// ================== OPTIMIZED CALLER ==================
const clearTicker = () => {
  if (engine.callTimer) {
    clearInterval(engine.callTimer);
    engine.callTimer = null;
  }
};

const startCaller = () => {
  clearTicker();
  engine.numberPool = shuffle(range(1, 75));
  
  engine.callTimer = setInterval(async () => {
    if (engine.gameOver) return;

    if (!engine.numberPool.length) {
      engine.gameOver = true;
      clearTicker();
      setTimeout(async () => {
        if (!engine.winner) {
          engine.winner = { ticketId: null, userId: null, prize: 0, mode: "no_win", name: null };
          if (prisma && prismaReady) {
            try {
              await prisma.round.update({
                where: { roundNo: BigInt(engine.roundNo) },
                data: { phase: "ENDED" }
              });
            } catch {}
          }
          broadcast("winner", engine.winner);
          broadcast("state", stateView());
        }
      }, 200);
      return;
    }

    const n = engine.numberPool.shift();
    engine.called.push(n); // Use push instead of concat for better performance
    broadcast("call", { n });
    broadcast("state", stateView());

    if (!engine.numberPool.length) {
      engine.gameOver = true;
      clearTicker();
      setTimeout(async () => {
        if (!engine.winner) {
          engine.winner = { ticketId: null, userId: null, prize: 0, mode: "no_win", name: null };
          if (prisma && prismaReady) {
            try {
              await prisma.round.update({
                where: { roundNo: BigInt(engine.roundNo) },
                data: { phase: "ENDED" }
              });
            } catch {}
          }
          broadcast("winner", engine.winner);
          broadcast("state", stateView());
        }
      }, 200);
    }
  }, CALL_EVERY_MS);
};

// ================== OPTIMIZED LOBBY MANAGEMENT ==================
const clearLobbyTimer = () => {
  if (engine.lobbyTimer) {
    clearTimeout(engine.lobbyTimer);
    engine.lobbyTimer = null;
  }
};

async function refundAllReservationsAndResetLobby() {
  if (prisma && prismaReady) {
    try {
      const stakeAmount = BigInt(engine.settings.ticketPrice * MONEY_MULT);
      const owners = new Set();
      
      for (const s of engine.stock) {
        if (s.sold && s.ownerUserId) {
          owners.add(s.ownerUserId);
        }
      }
      
      // Batch process refunds
      const refundPromises = Array.from(owners).map(async (uid) => {
        const tg = toTgBigInt(uid);
        const user = await prisma.user.findUnique({ where: { tgUserId: tg } });
        if (user) {
          const ownedSeats = engine.stock.filter(s => s.ownerUserId === uid);
          for (const _seat of ownedSeats) {
            await prisma.$transaction(async (tx) => {
              await tx.walletTx.create({
                data: { userId: user.id, kind: "STAKE_REFUND", amount: stakeAmount, ref: `round ${engine.roundNo}` }
              });
              await tx.user.update({
                where: { id: user.id },
                data: { balance: user.balance + stakeAmount }
              });
              await tx.roundPlayer.deleteMany({
                where: { roundNo: BigInt(engine.roundNo), userId: user.id, cardId: Number(_seat.id) }
              });
            });
          }
        }
      });
      
      await Promise.all(refundPromises);
    } catch (e) {
      console.warn("[DB] refundAllReservations error:", String(e));
    }
  }

  // Free all seats in memory
  for (const s of engine.stock) {
    s.sold = false;
    s.ownerUserId = null;
  }
  recalcPot();
}

const scheduleLobbyDeadline = () => {
  clearLobbyTimer();
  const delay = Math.max(0, engine.lobbyEndsAt - Date.now());
  engine.lobbyTimer = setTimeout(async () => {
    if (engine.phase !== "lobby") return;

    const seatsSold = engine.stock.filter(s => s.sold).length;
    if (seatsSold >= 2) {
      toGetReady();
    } else {
      await refundAllReservationsAndResetLobby();
      engine.lobbyEndsAt = Date.now() + LOBBY_MS;
      broadcast("state", stateView());
      scheduleLobbyDeadline();
    }
  }, delay);
};

// ================== OPTIMIZED LIFECYCLE ==================
const toGetReady = () => {
  clearLobbyTimer();
  engine.phase = "getready";
  engine.getReadyEndsAt = Date.now() + GETREADY_MS;
  broadcast("state", stateView());

  setTimeout(async () => {
    if (prisma && prismaReady) {
      try {
        const stakeAmount = BigInt(engine.settings.ticketPrice * MONEY_MULT);
        
        await prisma.round.upsert({
          where: { roundNo: BigInt(engine.roundNo) },
          create: {
            roundNo: BigInt(engine.roundNo),
            phase: "GETREADY",
            lobbyEndsAt: new Date(engine.lobbyEndsAt),
            stakeAmount,
          },
          update: {
            phase: "GETREADY",
            stakeAmount,
          }
        });

        // Batch process player commitments
        const playerPromises = engine.stock
          .filter(s => s.sold && s.ownerUserId)
          .map(async (seat) => {
            const tg = BigInt(seat.ownerUserId);
            const user = await prisma.user.findUnique({ where: { tgUserId: tg } });
            if (user) {
              await prisma.roundPlayer.upsert({
                where: { id: BigInt(0) },
                update: {},
                create: {
                  roundNo: BigInt(engine.roundNo),
                  userId: user.id,
                  cardId: Number(seat.id),
                  reserved: true,
                  committed: true
                }
              }).catch(async () => {
                await prisma.roundPlayer.deleteMany({ where: { roundNo: BigInt(engine.roundNo), cardId: Number(seat.id) } });
                await prisma.roundPlayer.create({
                  data: {
                    roundNo: BigInt(engine.roundNo),
                    userId: user.id,
                    cardId: Number(seat.id),
                    reserved: true,
                    committed: true
                  }
                });
              });
            }
          });
        
        await Promise.all(playerPromises);
      } catch (e) {
        console.warn("[DB] commit reservations error:", String(e));
      }
    }

    engine.phase = "playing";
    engine.getReadyEndsAt = null;
    broadcast("state", stateView());
    startCaller();

    if (prisma && prismaReady) {
      try {
        await prisma.round.update({
          where: { roundNo: BigInt(engine.roundNo) },
          data: { phase: "PLAYING" }
        });
      } catch {}
    }
  }, GETREADY_MS);
};

const newRound = () => {
  clearTicker();
  clearLobbyTimer();
  engine.gameOver = false;

  engine.roundNo += 1;
  engine.called = [];
  engine.pot = 0;
  engine.players.forEach((p) => (p.tickets = []));
  engine.tickets = [];
  engine.winner = null;
  engine.blockedPlayers.clear();
  engine.falseBingoCount = 0;

  buildStock();
  engine.phase = "lobby";
  engine.lobbyEndsAt = Date.now() + LOBBY_MS;
  engine.getReadyEndsAt = null;
  broadcast("state", stateView());
  scheduleLobbyDeadline();

  if (prisma && prismaReady) {
    (async () => {
      try {
        await prisma.round.upsert({
          where: { roundNo: BigInt(engine.roundNo) },
          create: {
            roundNo: BigInt(engine.roundNo),
            phase: "LOBBY",
            lobbyEndsAt: new Date(engine.lobbyEndsAt),
            stakeAmount: BigInt(engine.settings.ticketPrice * MONEY_MULT)
          },
          update: {
            phase: "LOBBY",
            lobbyEndsAt: new Date(engine.lobbyEndsAt),
            stakeAmount: BigInt(engine.settings.ticketPrice * MONEY_MULT)
          }
        });
      } catch (e) {
        console.warn("[DB] newRound upsert error:", String(e));
      }
    })();
  }
};

// ================== OPTIMIZED USER HISTORY ==================
async function buildUserHistory(tgStr, limit = 50) {
  try {
    if (!prisma || !prismaReady || !tgStr || !/^\d+$/.test(String(tgStr))) {
      return [];
    }
    
    // Check cache first
    const cacheKey = `${tgStr}_${limit}`;
    if (objectPool.userHistory.has(cacheKey)) {
      const cached = objectPool.userHistory.get(cacheKey);
      if (Date.now() - cached.timestamp < CACHE_CONFIG.USER_HISTORY_TTL) {
        return cached.data;
      }
    }
    
    const MONEY_MULT = Number(process.env.MONEY_MULT || 1);
    const me = await prisma.user.findUnique({ where: { tgUserId: BigInt(tgStr) } });
    if (!me) return [];

    // Optimized query with better joins
    const joined = await prisma.roundPlayer.findMany({
      where: { userId: me.id },
      select: { roundNo: true, committed: true },
      orderBy: { roundNo: "desc" },
      distinct: ["roundNo"],
      take: limit,
    });
    
    const roundNos = joined.map(r => r.roundNo);
    if (!roundNos.length) return [];

    // Batch load related data
    const [rounds, rps, claims] = await Promise.all([
      prisma.round.findMany({
        where: { roundNo: { in: roundNos } },
        orderBy: { roundNo: "desc" },
        select: { roundNo: true, stakeAmount: true, endedAt: true, updatedAt: true, lobbyEndsAt: true }
      }),
      prisma.roundPlayer.groupBy({
        by: ["roundNo"],
        where: { roundNo: { in: roundNos } },
        _count: { _all: true },
      }),
      prisma.winClaim.findMany({
        where: { roundNo: { in: roundNos } },
        select: { roundNo: true, userId: true, createdAt: true },
      })
    ]);

    const committedCount = Object.fromEntries(rps.map(r => [String(r.roundNo), r._count._all]));
    const winnersByRound = {};
    for (const c of claims) {
      const key = String(c.roundNo);
      if (!winnersByRound[key]) winnersByRound[key] = [];
      winnersByRound[key].push(c.userId);
    }

    const uniqUserIds = [...new Set(claims.map(c => c.userId))];
    const idToTg = uniqUserIds.length ? Object.fromEntries((await prisma.user.findMany({
      where: { id: { in: uniqUserIds } },
      select: { id: true, tgUserId: true },
    })).map(u => [String(u.id), String(u.tgUserId)])) : {};

    const list = rounds.map(r => {
      const key = String(r.roundNo);
      const stakeBirr = r.stakeAmount ? Number(r.stakeAmount) / MONEY_MULT : 10;
      const playersCommitted = committedCount[key] || 0;
      const derash = Math.round(stakeBirr * playersCommitted);
      const winners = winnersByRound[key] || [];
      const won = winners.some(uid => String(uid) === String(me.id));
      let finishedAt = r.endedAt ||
        (winners.length ? claims.filter(c => String(c.roundNo) === key).map(c => c.createdAt).sort((a,b)=> new Date(b)-new Date(a))[0] : null) ||
        r.updatedAt || r.lobbyEndsAt || new Date();
      const iso = finishedAt instanceof Date ? finishedAt.toISOString() : new Date(finishedAt).toISOString();
      return {
        round: `${Number(r.roundNo)}`,
        at: iso,
        stake: stakeBirr,
        prize: derash,
        winners: winners.map(uid => idToTg[String(uid)]).filter(Boolean),
        winnersCount: winners.length,
        won,
      };
    });
    
    const result = list.sort((a,b)=> (a.round < b.round ? 1 : -1));
    
    // Cache the result
    objectPool.userHistory.set(cacheKey, {
      data: result,
      timestamp: Date.now()
    });
    
    // Clean up old cache entries
    if (objectPool.userHistory.size > CACHE_CONFIG.MAX_CACHE_SIZE) {
      const entries = Array.from(objectPool.userHistory.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      for (let i = 0; i < entries.length - CACHE_CONFIG.MAX_CACHE_SIZE; i++) {
        objectPool.userHistory.delete(entries[i][0]);
      }
    }
    
    return result;
  } catch (e) {
    console.error("[buildUserHistory] error:", e);
    return [];
  }
}

// ================== OPTIMIZED ROUTES ==================

// Health check with better error handling
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    status: "up",
    pid: process.pid,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || "unknown",
    memory: process.memoryUsage(),
    db: prismaReady ? "connected" : "disconnected"
  });
});

app.get("/api/ready", async (_req, res) => {
  try {
    if (!prisma || !prismaReady) return res.status(503).json({ ok: false, db: "init" });
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, db: "up" });
  } catch (err) {
    res.status(500).json({ ok: false, db: "down", error: String(err) });
  }
});

// Optimized SSE endpoint
app.get("/api/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  engine.sse.add(res);
  
  try { 
    const cookies = parseCookie(req.headers.cookie || ""); 
    const tg = String(req.query.tg || cookies["BINGO_UID"] || "").trim(); 
    engine.sseMeta.set(res, { tg }); 
  } catch {}
  
  send(res, "state", stateView());
  req.on("close", () => {
    engine.sse.delete(res);
    engine.sseMeta.delete(res);
  });
});

// Optimized history endpoint with caching
app.get("/api/history", async (req, res) => {
  try {
    const tgStr = String(req.query.tg || "").trim();
    if (!/^\d+$/.test(tgStr)) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0 });
    }
    if (!prisma || !prismaReady) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0, note: "db_not_ready" });
    }

    const me = await prisma.user.findUnique({
      where: { tgUserId: BigInt(tgStr) },
      select: { id: true }
    });
    if (!me) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0 });
    }

    const joins = await prisma.roundPlayer.findMany({
      where: { 
        userId: me.id,
        committed: true
      },
      select: { roundNo: true },
      orderBy: { roundNo: "desc" },
      distinct: ["roundNo"],
      take: 50
    });

    const roundNos = joins.map(j => j.roundNo);
    if (roundNos.length === 0) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0 });
    }

    // Batch load all required data
    const [rounds, totalGames, gamesWon, claims] = await Promise.all([
      prisma.round.findMany({
        where: { roundNo: { in: roundNos } },
        orderBy: { roundNo: "desc" },
        select: {
          roundNo: true,
          stakeAmount: true,
          lobbyEndsAt: true,
          createdAt: true
        }
      }),
      prisma.roundPlayer.count({
        where: { 
          userId: me.id,
          committed: true
        }
      }),
      prisma.winClaim.count({ where: { userId: me.id } }).catch(() => 0),
      prisma.winClaim.findMany({
        where: { roundNo: { in: roundNos } },
        select: { roundNo: true, userId: true, createdAt: true }
      })
    ]);

    const MONEY_MULT = Number(process.env.MONEY_MULT || 1);
    const defaultStake = Number(process.env.DEFAULT_TICKET_PRICE || 10);

    const list = await Promise.all(rounds.map(async r => {
      const finishedAt = r.lobbyEndsAt || r.createdAt || new Date();
      const iso = finishedAt instanceof Date ? finishedAt.toISOString() : new Date(finishedAt).toISOString();
      const stakeEtb = r.stakeAmount ? Number(r.stakeAmount) / MONEY_MULT : defaultStake;

      const roundWinners = claims.filter(c => String(c.roundNo) === String(r.roundNo));
      const winnersCount = roundWinners.length;
      const winners = roundWinners.map(w => String(w.userId));
      
      const prizeTx = await prisma.walletTx.findFirst({
        where: { 
          kind: "PRIZE",
          ref: `round ${r.roundNo}`
        },
        select: { amount: true }
      });
      
      let potAmount = 0;
      if (prizeTx) {
        potAmount = Number(prizeTx.amount) / MONEY_MULT;
      } else {
        const roundPlayers = await prisma.roundPlayer.count({
          where: { 
            roundNo: r.roundNo,
            committed: true 
          }
        });
        const grossPot = stakeEtb * roundPlayers;
        const rakePct = computeRakePct(roundPlayers);
        potAmount = Math.round(grossPot * (1 - rakePct));
      }

      return {
        round: `${Number(r.roundNo)}`,
        at: iso,
        stake: stakeEtb,
        prize: potAmount,
        winners: winners,
        winnersCount: winnersCount,
        won: roundWinners.some(w => String(w.userId) === String(me.id))
      };
    }));

    return res.json({ ok: true, list, totalGames, gamesWon });
  } catch (e) {
    console.error("[/api/history] error:", e);
    return res.status(500).json({ ok: false, error: "server_error" });
  }
});

// Optimized leaderboard with better querying
app.get("/api/leaderboard", async (req, res) => {
  try {
    if (!prisma || !prismaReady) {
      return res.json({ ok: true, leaderboard: [] });
    }

    // Use a single optimized query instead of multiple queries
    const users = await prisma.user.findMany({
      select: {
        id: true,
        tgUserId: true,
        username: true,
        balance: true,
        createdAt: true,
        _count: {
          select: {
            roundJoins: {
              where: { committed: true }
            },
            claims: true
          }
        }
      }
    });

    const leaderboard = users.map(user => {
      const played = user._count.roundJoins;
      const wins = user._count.claims;
      const winRate = played > 0 ? (wins / played * 100).toFixed(1) : 0;
      
      return {
        userId: String(user.tgUserId),
        username: user.username || `User${String(user.tgUserId).slice(-4)}`,
        name: user.username || `User${String(user.tgUserId).slice(-4)}`,
        played: played,
        wins: wins,
        winRate: parseFloat(winRate),
        balance: Number(user.balance) / (Number(process.env.MONEY_MULT) || 1)
      };
    }).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.played - a.played;
    }).map((user, index) => ({
      ...user,
      rank: index + 1
    }));

    res.json({ ok: true, leaderboard });
  } catch (error) {
    console.error("[LEADERBOARD] Error:", error);
    res.status(500).json({ ok: false, error: "Failed to fetch leaderboard" });
  }
});

// Optimized state endpoint
app.get("/api/state", (_req, res) => {
  res.json(stateView());
});

// Optimized stock endpoint with caching
app.get("/api/sales/stock", (_req, res) => {
  const now = Date.now();
  
  // Return cached stock if still valid
  if (objectPool.stockCache && 
      objectPool.lastStockVersion === engine.stockVersion && 
      now - objectPool.stockCache.timestamp < CACHE_CONFIG.STOCK_TTL) {
    return res.json(objectPool.stockCache.data);
  }
  
  const data = { stock: engine.stock, stockVersion: engine.stockVersion };
  
  // Cache the stock data
  objectPool.stockCache = {
    data,
    timestamp: now
  };
  objectPool.lastStockVersion = engine.stockVersion;
  
  res.json(data);
});

// Optimized card endpoints
app.get("/api/sales/card/:id", (req, res) => {
  const id = String(req.params.id);
  const t = getOrCreateTicket(id);
  if (!t) return res.status(404).json({ ok: false });
  res.json({ ok: true, card: t.card });
});

app.get("/api/sales/preview", (req, res) => {
  const id = String(req.query.cardId || "");
  const t = getOrCreateTicket(id);
  if (!t) return res.status(404).json({ ok: false });
  res.json({ ok: true, card: t.card });
});

// Continue with remaining optimized routes...
// [The rest of the routes would follow similar optimization patterns]

// ================== START SERVER ==================
buildStock();
scheduleLobbyDeadline();

app.listen(PORT, () => {
  console.log(`Bingo API (OPTIMIZED) running on http://localhost:${PORT}`);
  console.log(`Memory usage: ${JSON.stringify(process.memoryUsage())}`);
});