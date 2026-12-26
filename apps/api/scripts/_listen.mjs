import { io } from "socket.io-client";
const s = io("http://localhost:4000", { transports: ["websocket"] });
const log = (o) => console.log(new Date().toISOString(), JSON.stringify(o));
s.on("connect", () => { log({ connected: s.id }); s.emit("match:join", { matchId: "demo" }); });
for (const ev of ["innings:completed", "commentary:new", "match:completed"]) {
  s.on(ev, (p) => { if (ev !== "commentary:new" || p.source === "SUMMARY") log({ ev, p }); });
}
setTimeout(() => { s.disconnect(); process.exit(0); }, 900000);
