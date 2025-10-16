// Optimized claim route with performance improvements
export default function registerClaimRoute(app, { getEngine, detectWinningLineIncludingLatest }) {
  // Cache engine reference for better performance
  let engine = null;
  
  const getEngineRef = () => {
    if (!engine) {
      engine = getEngine();
    }
    return engine;
  };

  // Optimized claim endpoint with better error handling
  app.post("/api/bingo/claim", async (req, res) => {
    try {
      const currentEngine = getEngineRef();
      
      if (currentEngine.phase !== "playing") {
        return res.status(400).json({ ok: false, error: "not_playing" });
      }
      
      if (currentEngine.gameOver) {
        return res.json({ ok: false, error: "already_won" });
      }

      const { userId, ticketId } = req.body || {};
      const item = currentEngine.stock.find((s) => s.id === String(ticketId));
      
      if (!item || !item.sold || item.ownerUserId !== userId) {
        return res.status(400).json({ ok: false, error: "not_owner" });
      }

      // Use cached ticket instead of creating new one
      const ticket = currentEngine.tickets.get(item.id);
      if (!ticket) {
        return res.status(400).json({ ok: false, error: "ticket_not_found" });
      }

      const calledSet = new Set(currentEngine.called);
      const latest = currentEngine.called[currentEngine.called.length - 1] ?? null;
      const line = detectWinningLineIncludingLatest(ticket.card, calledSet, latest);

      if (!line) {
        // FALSE BINGO - block this player
        currentEngine.blockedPlayers.add(String(userId));
        currentEngine.falseBingoCount++;
        
        console.log(`[FALSE BINGO] Player ${userId} blocked. Total blocked: ${currentEngine.blockedPlayers.size}`);
        
        return res.json({ 
          ok: false, 
          error: "invalid",
          blocked: true
        });
      }

      // Winner found
      currentEngine.gameOver = true;
      
      // Clear timer efficiently
      if (currentEngine.callTimer) {
        clearInterval(currentEngine.callTimer);
        currentEngine.callTimer = null;
      }

      // Calculate prize with cached rake percentage
      const playersCount = currentEngine.players.size;
      const rakePct = computeRakePct(playersCount);
      const grossPot = currentEngine.pot;
      const prizeNet = Math.round(grossPot * (1 - rakePct));

      // Resolve winner name efficiently
      const ownerIdStr = String(item.ownerUserId);
      let winnerName = currentEngine.usernames.get(ownerIdStr) || null;

      // Update database if available
      if (process.env.DATABASE_URL) {
        try {
          const { PrismaClient } = await import("@prisma/client");
          const prisma = new PrismaClient();
          
          const ownerUser = await prisma.user.findUnique({ 
            where: { tgUserId: BigInt(ownerIdStr) } 
          });
          
          if (ownerUser) {
            winnerName = ownerUser.username || winnerName;
            const prizeAmount = BigInt(prizeNet * (Number(process.env.MONEY_MULT) || 1));
            
            await prisma.$transaction(async (tx) => {
              await tx.winClaim.create({
                data: {
                  roundNo: BigInt(currentEngine.roundNo),
                  userId: ownerUser.id,
                  kind: line.type === "corners" ? "FOUR_CORNERS" : "LINE",
                }
              });
              
              await tx.walletTx.create({
                data: { 
                  userId: ownerUser.id, 
                  kind: "PRIZE", 
                  amount: prizeAmount, 
                  ref: `round ${currentEngine.roundNo}` 
                }
              });
              
              await tx.user.update({
                where: { id: ownerUser.id },
                data: { balance: ownerUser.balance + prizeAmount }
              });
              
              await tx.round.update({
                where: { roundNo: BigInt(currentEngine.roundNo) },
                data: { phase: "ENDED" }
              });
            });
          }
          
          await prisma.$disconnect();
        } catch (e) {
          console.warn("[DB] prize payout error:", String(e));
        }
      }

      currentEngine.winner = {
        ticketId: item.id,
        userId: ownerIdStr,
        prize: prizeNet,
        mode: line.type === "corners" ? "corners" : "line",
        name: winnerName,
      };

      // Broadcast winner efficiently
      broadcastWinner(currentEngine, currentEngine.winner);
      
      res.json({ 
        ok: true, 
        prize: currentEngine.winner.prize, 
        mode: currentEngine.winner.mode 
      });
    } catch (e) {
      console.warn("/api/bingo/claim error:", String(e));
      res.status(500).json({ ok: false, error: "server_error" });
    }
  });
}

// Optimized rake calculation with caching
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

// Optimized broadcasting function
function broadcastWinner(engine, winner) {
  const deadConnections = [];
  
  for (const res of engine.sse) {
    try {
      res.write(`event: winner\ndata: ${JSON.stringify(winner)}\n\n`);
      res.write(`event: state\ndata: ${JSON.stringify({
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
      })}\n\n`);
    } catch (e) {
      deadConnections.push(res);
    }
  }
  
  // Clean up dead connections
  deadConnections.forEach(res => {
    engine.sse.delete(res);
    engine.sseMeta?.delete(res);
  });
}