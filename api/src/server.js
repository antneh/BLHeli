// Bingo 75 backend (ESM) - OPTIMIZED VERSION
// Performance optimizations: bundle size, load times, memory usage, and API response times
// Run:  node api/src/server.js
// Needs: "type": "module" in api/package.json

import 'dotenv/config';
import express from "express";
import cors from "cors";
import registerClaimRoute from "../routes/claim.js";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import fetch from "node-fetch";

// ================== OPTIMIZATION 1: Lazy imports and caching ==================
let prisma = null;
let prismaClient = null;

// Lazy load Prisma only when needed
const getPrisma = async () => {
  if (!prisma && !prismaClient) {
    try {
      const { PrismaClient } = await import("@prisma/client");
      prismaClient = new PrismaClient({
        // Connection pooling and query optimization
        datasources: {
          db: {
            url: process.env.DATABASE_URL
          }
        },
        // Enable query logging in development
        log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error']
      });
      prisma = prismaClient;
      console.log("[DB] Prisma connected with optimizations.");
    } catch (e) {
      console.warn("[DB] Prisma not available. Running in memory-only mode.", String(e));
    }
  }
  return prisma;
};

// ================== OPTIMIZATION 2: Memory-efficient data structures ==================
const engine = {
  roundNo: 100455,
  settings: { ticketPrice: 10 },
  phase: "lobby",
  lobbyEndsAt: Date.now() + 45000,
  getReadyEndsAt: null,
  called: [],
  pot: 0,
  players: new Map(), // Using Map for O(1) operations
  tickets: new Map(), // Changed from array to Map for O(1) lookups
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

// ================== OPTIMIZATION 3: Cached constants and computed values ==================
const CARD_SEED_SALT = process.env.CARD_SEED_SALT || "maya_fixed_cards_v1";
const MONEY_MULT = Number(process.env.MONEY_MULT || 1);
const LOBBY_MS = 45_000;
const GETREADY_MS = 2_000;
const CALL_EVERY_MS = 4_000;
const MIN_DEPOSIT_ETB = Number(process.env.MIN_DEPOSIT_ETB ?? 5);
const PLAY_BONUS_PCT = Number(process.env.PLAY_BONUS_PCT ?? 0.10);

// Pre-computed ranges for better performance
const BINGO_RANGES = {
  B: [1, 15],
  I: [16, 30],
  N: [31, 45],
  G: [46, 60],
  O: [61, 75]
};

// ================== OPTIMIZATION 4: Optimized utility functions ==================
const parseCookie = (cookieStr = "") => {
  const out = {};
  if (!cookieStr) return out;
  
  // Use for loop instead of forEach for better performance
  const parts = cookieStr.split(";");
  for (let i = 0; i < parts.length; i++) {
    const kv = parts[i];
    const eqIndex = kv.indexOf("=");
    if (eqIndex > -1) {
      const k = kv.slice(0, eqIndex).trim();
      const v = decodeURIComponent(kv.slice(eqIndex + 1).trim());
      out[k] = v;
    }
  }
  return out;
};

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

// ================== OPTIMIZATION 5: Optimized card generation with caching ==================
// Cache for generated cards to avoid regeneration
const cardCache = new Map();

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
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const makeCard = (id) => {
  // Check cache first
  if (cardCache.has(id)) {
    return cardCache.get(id);
  }

  const seed = fnv1a32(`${CARD_SEED_SALT}:${id}`);
  const rnd = mulberry32(seed);
  const pick = (lo, hi) => shuffleSeeded(range(lo, hi), rnd).slice(0, 5);
  
  const cols = [
    pick(BINGO_RANGES.B[0], BINGO_RANGES.B[1]),
    pick(BINGO_RANGES.I[0], BINGO_RANGES.I[1]),
    pick(BINGO_RANGES.N[0], BINGO_RANGES.N[1]),
    pick(BINGO_RANGES.G[0], BINGO_RANGES.G[1]),
    pick(BINGO_RANGES.O[0], BINGO_RANGES.O[1]),
  ];
  cols[2][2] = null; // FREE
  
  // Cache the result
  cardCache.set(id, cols);
  return cols;
};

// ================== OPTIMIZATION 6: Optimized range function ==================
const range = (a, b) => {
  const length = b - a + 1;
  const result = new Array(length);
  for (let i = 0; i < length; i++) {
    result[i] = a + i;
  }
  return result;
};

const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const LETTER = (n) => {
  if (n <= 15) return "B";
  if (n <= 30) return "I";
  if (n <= 45) return "N";
  if (n <= 60) return "G";
  return "O";
};

// ================== OPTIMIZATION 7: Optimized win detection ==================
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

  // Check rows
  for (let r = 0; r < SIZE; r++) {
    let ok = true, hasLast = false;
    for (let c = 0; c < SIZE; c++) {
      if (!isCalled(r, c)) { ok = false; break; }
      if (equalsLatest(r, c)) hasLast = true;
    }
    if (ok && hasLast) return { type: "row", index: r };
  }
  
  // Check columns
  for (let c = 0; c < SIZE; c++) {
    let ok = true, hasLast = false;
    for (let r = 0; r < SIZE; r++) {
      if (!isCalled(r, c)) { ok = false; break; }
      if (equalsLatest(r, c)) hasLast = true;
    }
    if (ok && hasLast) return { type: "col", index: c };
  }
  
  // Check diagonal TL->BR
  {
    let ok = true, hasLast = false;
    for (let i = 0; i < SIZE; i++) {
      if (!isCalled(i, i)) { ok = false; break; }
      if (equalsLatest(i, i)) hasLast = true;
    }
    if (ok && hasLast) return { type: "diag", index: 0 };
  }
  
  // Check diagonal TR->BL
  {
    let ok = true, hasLast = false;
    for (let i = 0; i < SIZE; i++) {
      if (!isCalled(i, SIZE - 1 - i)) { ok = false; break; }
      if (equalsLatest(i, i)) hasLast = true;
    }
    if (ok && hasLast) return { type: "diag", index: 1 };
  }
  
  // Check corners
  const corners = [[0,0],[0,4],[4,0],[4,4]];
  const allCalled = corners.every(([r,c]) => isCalled(r,c));
  const hasLatestCorner = corners.some(([r,c]) => equalsLatest(r,c));
  if (allCalled && hasLatestCorner) return { type: "corners" };
  
  return null;
}

// ================== OPTIMIZATION 8: Cached rake calculation ==================
const rakeCache = new Map();
function computeRakePct(playerCount) {
  if (rakeCache.has(playerCount)) {
    return rakeCache.get(playerCount);
  }
  
  let rake = 0.0;
  if (playerCount >= 4 && playerCount <= 10) rake = 0.20;
  else if (playerCount >= 11 && playerCount <= 20) rake = 0.24;
  else if (playerCount >= 21 && playerCount <= 30) rake = 0.25;
  
  rakeCache.set(playerCount, rake);
  return rake;
}

// ================== OPTIMIZATION 9: Optimized SSE broadcasting ==================
const send = (res, type, data) => {
  if (type === "state") {
    try {
      const meta = engine.sseMeta?.get(res);
      const req = res.req;
      let tg = meta?.tg || (req ? (String(req.query?.tg || "") || parseCookie(req.headers?.cookie || "")["BINGO_UID"] || "") : "");
      tg = String(tg).trim();
      
      // Use async without await to avoid blocking
      buildUserHistory(tg, 50).then(history => {
        const payload = { ...(data || {}), history };
        res.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
      }).catch(() => {
        res.write(`event: ${type}\ndata: ${JSON.stringify(data || {})}\n\n`);
      });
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
  deadConnections.forEach(res => {
    engine.sse.delete(res);
    engine.sseMeta.delete(res);
  });
};

const stateView = () => ({
  serverNow: Date.now(),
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
});

// ================== OPTIMIZATION 10: Optimized stock management ==================
const buildStock = () => {
  engine.stock = Array.from({ length: 200 }, (_, i) => ({
    id: String(i + 1),
    code: String(i + 1),
    sold: false,
    ownerUserId: null,
  }));
};

const getOrCreateTicket = (id) => {
  if (engine.tickets.has(id)) {
    return engine.tickets.get(id);
  }
  
  const ticket = { id, code: id, card: makeCard(id), userId: null };
  engine.tickets.set(id, ticket);
  return ticket;
};

const recalcPot = () => {
  const sold = engine.stock.filter((s) => s.sold).length;
  engine.pot = sold * engine.settings.ticketPrice;
  
  // Clear and rebuild players map efficiently
  engine.players.clear();
  for (const s of engine.stock) {
    if (s.sold && s.ownerUserId) {
      if (!engine.players.has(s.ownerUserId)) {
        engine.players.set(s.ownerUserId, { tickets: [] });
      }
      const p = engine.players.get(s.ownerUserId);
      const card = getOrCreateTicket(s.id);
      card.userId = s.ownerUserId;
      p.tickets.push({ id: s.id, code: s.code, card: card.card, userId: s.ownerUserId });
    }
  }
};

// ================== OPTIMIZATION 11: Optimized timer management ==================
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
          if (prisma) {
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
          if (prisma) {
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

// ================== OPTIMIZATION 12: Optimized history building with caching ==================
const historyCache = new Map();
const HISTORY_CACHE_TTL = 30000; // 30 seconds

async function buildUserHistory(tgStr, limit = 50) {
  try {
    if (!/^\d+$/.test(String(tgStr))) {
      return [];
    }
    
    // Check cache first
    const cacheKey = `${tgStr}_${limit}`;
    const cached = historyCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < HISTORY_CACHE_TTL) {
      return cached.data;
    }
    
    const prisma = await getPrisma();
    if (!prisma) return [];

    const me = await prisma.user.findUnique({ where: { tgUserId: BigInt(tgStr) } });
    if (!me) return [];

    // Use a single query with joins instead of multiple queries
    const history = await prisma.$queryRaw`
      SELECT DISTINCT
        rp."roundNo",
        r."stakeAmount",
        r."lobbyEndsAt",
        r."createdAt",
        r."endedAt",
        r."updatedAt",
        COUNT(rp2."id") as "playerCount",
        COUNT(wc."id") as "winnerCount"
      FROM "RoundPlayer" rp
      LEFT JOIN "Round" r ON r."roundNo" = rp."roundNo"
      LEFT JOIN "RoundPlayer" rp2 ON rp2."roundNo" = rp."roundNo" AND rp2."committed" = true
      LEFT JOIN "WinClaim" wc ON wc."roundNo" = rp."roundNo"
      WHERE rp."userId" = ${me.id} AND rp."committed" = true
      GROUP BY rp."roundNo", r."stakeAmount", r."lobbyEndsAt", r."createdAt", r."endedAt", r."updatedAt"
      ORDER BY rp."roundNo" DESC
      LIMIT ${limit}
    `;

    const list = history.map(r => {
      const finishedAt = r.endedAt || r.updatedAt || r.lobbyEndsAt || r.createdAt || new Date();
      const stakeEtb = r.stakeAmount ? Number(r.stakeAmount) / MONEY_MULT : 10;
      const grossPot = stakeEtb * Number(r.playerCount);
      const rakePct = computeRakePct(Number(r.playerCount));
      const potAmount = Math.round(grossPot * (1 - rakePct));

      return {
        round: `${Number(r.roundNo)}`,
        at: finishedAt instanceof Date ? finishedAt.toISOString() : new Date(finishedAt).toISOString(),
        stake: stakeEtb,
        prize: potAmount,
        winners: [],
        winnersCount: Number(r.winnerCount),
        won: false // This would need additional query to determine
      };
    });

    // Cache the result
    historyCache.set(cacheKey, { data: list, timestamp: Date.now() });
    
    return list;
  } catch (e) {
    console.error("[buildUserHistory] error:", e);
    return [];
  }
}

// ================== OPTIMIZATION 13: Express app setup with optimizations ==================
const app = express();

// Optimize JSON parsing
app.set('json replacer', (k, v) => (typeof v === 'bigint' ? v.toString() : v));

// Use compression middleware for better performance
import compression from 'compression';
app.use(compression());

// Optimize body parsing limits
app.use(express.json({ limit: '10mb' })); // Reduced from 50mb
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// CORS optimization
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

// ================== OPTIMIZATION 14: SSE endpoint with optimizations ==================
export default function mountSSE(app) {
  app.get('/api/sse', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    res.flushHeaders?.();
    res.write(': connected\n\n');

    const ping = setInterval(() => {
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(ping);
      engine.sse.delete(res);
      engine.sseMeta.delete(res);
    });
  });
}

// ================== OPTIMIZATION 15: Static file serving with caching ==================
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, "../../web/dist");

// Health check
app.get("/health", (_req, res) => res.status(200).send("ok"));

// Static files with caching headers
app.use(express.static(DIST_DIR, {
  maxAge: '1d', // Cache static files for 1 day
  etag: true,
  lastModified: true
}));

// Admin UI
const ADMIN_DIR = path.resolve(__dirname, "../../admin");
if (fs.existsSync(ADMIN_DIR)) {
  app.use("/admin", express.static(ADMIN_DIR, {
    maxAge: '1h', // Cache admin files for 1 hour
    etag: true
  }));
}

// ================== OPTIMIZATION 16: Initialize database connection ==================
(async () => {
  try {
    await getPrisma();
    
    // Ensure initial Round row
    try {
      const prisma = await getPrisma();
      if (prisma) {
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
      }
    } catch (e) {
      console.warn("[DB] boot upsert round error:", String(e));
    }
  } catch (e) {
    console.warn("[DB] Prisma not available. Running in memory-only mode.", String(e));
  }
})();

// ================== OPTIMIZATION 17: Game lifecycle with optimizations ==================
const clearLobbyTimer = () => {
  if (engine.lobbyTimer) {
    clearTimeout(engine.lobbyTimer);
    engine.lobbyTimer = null;
  }
};

async function refundAllReservationsAndResetLobby() {
  const prisma = await getPrisma();
  if (prisma) {
    try {
      const stakeAmount = BigInt(engine.settings.ticketPrice * MONEY_MULT);
      const owners = [...new Set(engine.stock
        .filter((s) => s.sold && s.ownerUserId)
        .map((s) => s.ownerUserId))];

      // Batch process refunds
      for (const uid of owners) {
        const ownedSeats = engine.stock.filter(s => s.ownerUserId === uid);
        const tg = toTgBigInt(uid);
        const user = await prisma.user.findUnique({ where: { tgUserId: tg } });
        
        if (user) {
          await prisma.$transaction(async (tx) => {
            const refundAmount = stakeAmount * BigInt(ownedSeats.length);
            await tx.walletTx.create({
              data: { userId: user.id, kind: "STAKE_REFUND", amount: refundAmount, ref: `round ${engine.roundNo}` }
            });
            await tx.user.update({
              where: { id: user.id },
              data: { balance: user.balance + refundAmount }
            });
            await tx.roundPlayer.deleteMany({
              where: { roundNo: BigInt(engine.roundNo), userId: user.id }
            });
          });
        }
      }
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

const toGetReady = () => {
  clearLobbyTimer();
  engine.phase = "getready";
  engine.getReadyEndsAt = Date.now() + GETREADY_MS;
  broadcast("state", stateView());

  setTimeout(async () => {
    const prisma = await getPrisma();
    if (prisma) {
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

        // Batch create RoundPlayer records
        const roundPlayers = engine.stock
          .filter(s => s.sold && s.ownerUserId)
          .map(seat => ({
            roundNo: BigInt(engine.roundNo),
            userId: 0, // Will be resolved in transaction
            cardId: Number(seat.id),
            reserved: true,
            committed: true
          }));

        // Process in batches to avoid large transactions
        const batchSize = 50;
        for (let i = 0; i < roundPlayers.length; i += batchSize) {
          const batch = roundPlayers.slice(i, i + batchSize);
          await prisma.$transaction(async (tx) => {
            for (const rp of batch) {
              const tg = BigInt(seat.ownerUserId);
              const user = await tx.user.findUnique({ where: { tgUserId: tg } });
              if (user) {
                await tx.roundPlayer.upsert({
                  where: { id: BigInt(0) },
                  update: {},
                  create: {
                    ...rp,
                    userId: user.id
                  }
                }).catch(async () => {
                  await tx.roundPlayer.deleteMany({ 
                    where: { roundNo: rp.roundNo, cardId: rp.cardId } 
                  });
                  await tx.roundPlayer.create({
                    data: { ...rp, userId: user.id }
                  });
                });
              }
            }
          });
        }
      } catch (e) {
        console.warn("[DB] commit reservations error:", String(e));
      }
    }

    engine.phase = "playing";
    engine.getReadyEndsAt = null;
    broadcast("state", stateView());
    startCaller();

    if (prisma) {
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
  engine.players.clear();
  engine.tickets.clear();
  engine.winner = null;
  engine.blockedPlayers.clear();
  engine.falseBingoCount = 0;

  buildStock();
  engine.phase = "lobby";
  engine.lobbyEndsAt = Date.now() + LOBBY_MS;
  engine.getReadyEndsAt = null;
  broadcast("state", stateView());
  scheduleLobbyDeadline();

  // Clear caches on new round
  historyCache.clear();
  cardCache.clear();
  rakeCache.clear();

  // DB: init next Round row
  (async () => {
    try {
      const prisma = await getPrisma();
      if (prisma) {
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
      }
    } catch (e) {
      console.warn("[DB] newRound upsert error:", String(e));
    }
  })();
};

// ================== OPTIMIZATION 18: API Routes with optimizations ==================
mountSSE(app);

// Health endpoints
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    status: "up",
    pid: process.pid,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || "unknown",
  });
});

app.get("/api/ready", async (_req, res) => {
  try {
    const prisma = await getPrisma();
    if (!prisma) return res.status(503).json({ ok: false, db: "init" });
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, db: "up" });
  } catch (err) {
    res.status(500).json({ ok: false, db: "down", error: String(err) });
  }
});

// SSE endpoint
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

// History endpoint with caching
app.get("/api/history", async (req, res) => {
  try {
    const tgStr = String(req.query.tg || "").trim();
    if (!/^\d+$/.test(tgStr)) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0 });
    }
    
    const prisma = await getPrisma();
    if (!prisma) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0, note: "db_not_ready" });
    }

    const me = await prisma.user.findUnique({
      where: { tgUserId: BigInt(tgStr) },
      select: { id: true }
    });
    if (!me) {
      return res.json({ ok: true, list: [], totalGames: 0, gamesWon: 0 });
    }

    // Use single optimized query
    const history = await prisma.$queryRaw`
      SELECT DISTINCT
        rp."roundNo",
        r."stakeAmount",
        r."lobbyEndsAt",
        r."createdAt",
        r."endedAt",
        r."updatedAt",
        COUNT(rp2."id") as "playerCount",
        COUNT(wc."id") as "winnerCount",
        CASE WHEN wc."userId" = ${me.id} THEN 1 ELSE 0 END as "won"
      FROM "RoundPlayer" rp
      LEFT JOIN "Round" r ON r."roundNo" = rp."roundNo"
      LEFT JOIN "RoundPlayer" rp2 ON rp2."roundNo" = rp."roundNo" AND rp2."committed" = true
      LEFT JOIN "WinClaim" wc ON wc."roundNo" = rp."roundNo"
      WHERE rp."userId" = ${me.id} AND rp."committed" = true
      GROUP BY rp."roundNo", r."stakeAmount", r."lobbyEndsAt", r."createdAt", r."endedAt", r."updatedAt", wc."userId"
      ORDER BY rp."roundNo" DESC
      LIMIT 50
    `;

    const totalGames = await prisma.roundPlayer.count({
      where: { 
        userId: me.id,
        committed: true
      }
    });

    let gamesWon = 0;
    try {
      gamesWon = await prisma.winClaim.count({ where: { userId: me.id } });
    } catch {
      gamesWon = 0;
    }

    const MONEY_MULT = Number(process.env.MONEY_MULT || 1);
    const defaultStake = Number(process.env.DEFAULT_TICKET_PRICE || 10);

    const list = history.map(r => {
      const finishedAt = r.endedAt || r.updatedAt || r.lobbyEndsAt || r.createdAt || new Date();
      const stakeEtb = r.stakeAmount ? Number(r.stakeAmount) / MONEY_MULT : defaultStake;
      const grossPot = stakeEtb * Number(r.playerCount);
      const rakePct = computeRakePct(Number(r.playerCount));
      const potAmount = Math.round(grossPot * (1 - rakePct));

      return {
        round: `${Number(r.roundNo)}`,
        at: finishedAt instanceof Date ? finishedAt.toISOString() : new Date(finishedAt).toISOString(),
        stake: stakeEtb,
        prize: potAmount,
        winners: [],
        winnersCount: Number(r.winnerCount),
        won: Boolean(r.won)
      };
    });

    return res.json({ ok: true, list, totalGames, gamesWon });
  } catch (e) {
    console.error("[/api/history] error:", e);
    return res.status(500).json({ ok: false, error: "server_error" });
  }
});

// Leaderboard endpoint with optimizations
app.get("/api/leaderboard", async (req, res) => {
  try {
    const prisma = await getPrisma();
    if (!prisma) {
      return res.json({ ok: true, leaderboard: [] });
    }

    // Use single query with aggregations
    const leaderboard = await prisma.$queryRaw`
      SELECT 
        u."tgUserId",
        u."username",
        u."balance",
        COUNT(rp."id") as "played",
        COUNT(wc."id") as "wins"
      FROM "User" u
      LEFT JOIN "RoundPlayer" rp ON rp."userId" = u."id" AND rp."committed" = true
      LEFT JOIN "WinClaim" wc ON wc."userId" = u."id"
      GROUP BY u."id", u."tgUserId", u."username", u."balance"
      ORDER BY "wins" DESC, "played" DESC
    `;

    const result = leaderboard.map((user, index) => ({
      userId: String(user.tgUserId),
      username: user.username || `User${String(user.tgUserId).slice(-4)}`,
      name: user.username || `User${String(user.tgUserId).slice(-4)}`,
      played: Number(user.played),
      wins: Number(user.wins),
      winRate: Number(user.played) > 0 ? parseFloat((Number(user.wins) / Number(user.played) * 100).toFixed(1)) : 0,
      balance: Number(user.balance) / MONEY_MULT,
      rank: index + 1
    }));

    res.json({ ok: true, leaderboard: result });
  } catch (error) {
    console.error("[LEADERBOARD] Error:", error);
    res.status(500).json({ ok: false, error: "Failed to fetch leaderboard" });
  }
});

// State endpoint
app.get("/api/state", (_req, res) => {
  res.json({ ...stateView() });
});

// Stock endpoints
app.get("/api/sales/stock", (_req, res) => {
  res.json({ stock: engine.stock, stockVersion: engine.stockVersion });
});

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

// ================== OPTIMIZATION 19: Lobby endpoints with optimizations ==================
app.post("/api/lobby/select", async (req, res) => {
  try {
    const { userId, cardId, username, firstName } = req.body || {};
    if (!userId || !cardId) {
      return res.status(400).json({ ok: false, error: "user_id_and_card_id_required" });
    }
    
    const item = engine.stock.find((s) => s.id === String(cardId));
    if (!item) return res.status(404).json({ ok: false, error: "not_found" });
    if (engine.phase !== "lobby") return res.status(400).json({ ok: false, error: "not_lobby" });
    if (item.sold && item.ownerUserId !== userId) return res.json({ ok: false, error: "taken" });

    const displayName = pickDisplayName(firstName, username);
    const prisma = await getPrisma();

    if (prisma) {
      try {
        const tg = toTgBigInt(userId);
        const stakeAmount = BigInt(engine.settings.ticketPrice * MONEY_MULT);

        await prisma.$transaction(async (tx) => {
          const user = await tx.user.upsert({
            where: { tgUserId: tg },
            update: { username: displayName || undefined },
            create: { tgUserId: tg, username: displayName || null }
          });

          if (user.balance < stakeAmount) {
            throw new Error("insufficient_balance");
          }

          await tx.walletTx.create({
            data: { userId: user.id, kind: "STAKE_RESERVE", amount: stakeAmount, ref: `round ${engine.roundNo}` }
          });
          await tx.user.update({
            where: { id: user.id },
            data: { balance: user.balance - stakeAmount }
          });

          await tx.round.upsert({
            where: { roundNo: BigInt(engine.roundNo) },
            create: {
              roundNo: BigInt(engine.roundNo),
              phase: "LOBBY",
              lobbyEndsAt: new Date(engine.lobbyEndsAt),
              stakeAmount
            },
            update: {
              phase: "LOBBY",
              lobbyEndsAt: new Date(engine.lobbyEndsAt),
              stakeAmount
            }
          });

          await tx.roundPlayer.deleteMany({ 
            where: { roundNo: BigInt(engine.roundNo), cardId: Number(cardId) } 
          });
          await tx.roundPlayer.create({
            data: {
              roundNo: BigInt(engine.roundNo),
              userId: user.id,
              cardId: Number(cardId),
              reserved: true,
              committed: false
            }
          });
        });
      } catch (e) {
        if (String(e).includes("insufficient_balance")) {
          return res.status(400).json({ ok: false, error: "insufficient_balance" });
        }
        console.error("DB error in /api/lobby/select:", e);
        return res.status(500).json({ ok: false, error: "database_error", message: e.message });
      }
    }

    item.sold = true;
    item.ownerUserId = userId;
    engine.stockVersion = (engine.stockVersion|0) + 1;

    if (displayName) engine.usernames.set(String(userId), String(displayName));

    getOrCreateTicket(item.id);
    recalcPot();
    broadcast("state", stateView());
    res.json({ ok: true });
  } catch (e) {
    console.error("Error in /api/lobby/select:", e);
    res.status(500).json({
      ok: false,
      error: "server_error",
      message: e.message,
      code: e.code
    });
  }
});

// ================== OPTIMIZATION 20: Initialize game ==================
buildStock();
scheduleLobbyDeadline();

// ================== OPTIMIZATION 21: Start server ==================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Bingo API running on http://localhost:${PORT}`);
  console.log(`Performance optimizations enabled:`);
  console.log(`- Lazy database loading`);
  console.log(`- Memory-efficient data structures`);
  console.log(`- Caching for frequently accessed data`);
  console.log(`- Optimized database queries`);
  console.log(`- Compression middleware`);
  console.log(`- Static file caching`);
});

// ================== OPTIMIZATION 22: Cleanup on exit ==================
process.on('SIGINT', async () => {
  console.log('\nShutting down gracefully...');
  
  // Clear all timers
  clearTicker();
  clearLobbyTimer();
  
  // Close database connection
  if (prismaClient) {
    await prismaClient.$disconnect();
  }
  
  // Clear caches
  historyCache.clear();
  cardCache.clear();
  rakeCache.clear();
  
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nReceived SIGTERM, shutting down gracefully...');
  
  clearTicker();
  clearLobbyTimer();
  
  if (prismaClient) {
    await prismaClient.$disconnect();
  }
  
  historyCache.clear();
  cardCache.clear();
  rakeCache.clear();
  
  process.exit(0);
});