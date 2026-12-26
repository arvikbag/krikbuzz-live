/**
 * 50-client real-time load test.
 *
 * Connects N socket.io clients to the demo match, measures:
 *  - event propagation latency (server persist timestamp → client receipt)
 *  - missing sequence numbers per client
 *  - duplicate ball application
 *
 * Usage: node scripts/load-test.mjs [clients] [durationSec]
 * Env:   API_URL (default http://localhost:4000)
 */
import { io } from "socket.io-client";

const CLIENTS = parseInt(process.argv[2] ?? "50", 10);
const DURATION_SEC = parseInt(process.argv[3] ?? "30", 10);
const API_URL = process.env.API_URL ?? "http://localhost:4000";
const MATCH_ID = process.env.MATCH_ID ?? "demo";

const latencies = [];
let latencyCount = 0;
const perClient = new Map(); // id -> { seqs: Set, duplicates: number, lastSeq }
let connected = 0;
let ballsSeen = new Set();

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main() {
  console.log(`Load test: ${CLIENTS} clients → ${API_URL} match=${MATCH_ID} for ${DURATION_SEC}s`);
  const sockets = [];

  for (let i = 0; i < CLIENTS; i++) {
    const socket = io(API_URL, { transports: ["websocket"], forceNew: true, reconnection: false });
    const id = i;
    perClient.set(id, { seqs: new Set(), duplicates: 0, lastSeq: 0 });
    sockets.push(socket);

    socket.on("connect", () => {
      connected++;
      socket.emit("match:join", { matchId: MATCH_ID, lastSeq: 0 });
    });
    socket.on("ball:new", (payload) => {
      const client = perClient.get(id);
      if (client.seqs.has(payload.seq)) client.duplicates++;
      client.seqs.add(payload.seq);
      client.lastSeq = Math.max(client.lastSeq, payload.seq);
      ballsSeen.add(payload.seq);
      const latency = Date.now() - new Date(payload.timestamp).getTime();
      latencies.push(latency);
    });
    socket.on("connect_error", (err) => console.error(`client ${id} error:`, err.message));
  }

  await new Promise((r) => setTimeout(r, DURATION_SEC * 1000));
  sockets.forEach((s) => s.disconnect());

  // Analysis: compare every client over the common window (after the last client's first ball),
  // so a late-joining client is not counted as missing balls it could never have received.
  const allSeqs = [...ballsSeen].sort((a, b) => a - b);
  const globalMax = allSeqs[allSeqs.length - 1] ?? 0;
  let windowStart = 0;
  for (const [, c] of perClient) {
    if (c.seqs.size) windowStart = Math.max(windowStart, Math.min(...c.seqs));
  }
  const expected = [];
  for (let s = windowStart; s <= globalMax; s++) expected.push(s);
  let missingTotal = 0;
  let duplicatesTotal = 0;
  let clientsComplete = 0;
  for (const [, c] of perClient) {
    duplicatesTotal += c.duplicates;
    let missing = 0;
    for (const s of expected) if (!c.seqs.has(s)) missing++;
    missingTotal += missing;
    if (missing === 0 && c.duplicates === 0) clientsComplete++;
  }
  const minSeq = windowStart;
  const maxSeq = globalMax;

  const report = {
    clientsRequested: CLIENTS,
    clientsConnected: connected,
    ballsBroadcast: allSeqs.length,
    commonWindowBalls: expected.length,
    seqWindow: `${minSeq}..${maxSeq}`,
    latencyMs: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      max: percentile(latencies, 100),
    },
    missingEventsTotal: missingTotal,
    duplicateEventsTotal: duplicatesTotal,
    clientsWithCompleteStream: clientsComplete,
    pass: connected === CLIENTS && missingTotal === 0 && duplicatesTotal === 0 && percentile(latencies, 95) < 1000,
  };
  console.log("\n── Load test report ──");
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
