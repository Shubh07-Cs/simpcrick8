// A stand-in for @poki/netlib that links browser TABS on the same computer (BroadcastChannel).
// Used for testing rooms without the internet: open the game with ?localnet in two or more tabs.
// It mimics the parts of the Netlib API the game uses: create / join / joinOrCreate / leave,
// broadcast / send, leader election, lobby customData, connected / disconnected / message events.

const HEARTBEAT = 700;
const TIMEOUT = 2600;
const rid = () => Math.random().toString(36).slice(2, 10);
const code4 = () => Array.from({ length: 4 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");

export class LocalNetwork {
  constructor() {
    this.id = rid();
    this.handlers = {};
    this.currentLobby = undefined;
    this.currentLeader = undefined;
    this.currentLobbyInfo = undefined;
    this.members = new Map(); // id -> lastSeen
    this.term = 0;
    this.joinedAt = 0;
    this.ch = new BroadcastChannel("sc8-localnet");
    this.ch.onmessage = (e) => this._on(e.data);
    this.beat = setInterval(() => this._tick(), HEARTBEAT);
    setTimeout(() => this.emit("ready"), 50);
  }
  on(ev, fn) {
    (this.handlers[ev] ??= new Set()).add(fn);
    return this;
  }
  off(ev, fn) {
    this.handlers[ev]?.delete(fn);
    return this;
  }
  emit(ev, ...a) {
    this.handlers[ev]?.forEach((fn) => fn(...a));
  }
  _post(m) {
    this.ch.postMessage({ ...m, from: this.id });
  }
  _info() {
    return { ...this.currentLobbyInfo, code: this.currentLobby, leader: this.currentLeader, playerCount: this.members.size + 1, term: this.term };
  }
  get peers() {
    return new Map([...this.members.keys()].map((id) => [id, { id }]));
  }

  async create(settings = {}) {
    await this.leave();
    const code = code4();
    this.currentLobby = code;
    this.currentLeader = this.id;
    this.term = 1;
    this.joinedAt = Date.now();
    this.currentLobbyInfo = { code, public: !!settings.public, maxPlayers: settings.maxPlayers ?? 8, customData: settings.customData ?? {} };
    this.emit("lobby", code, this._info());
    this.emit("leader", this.id);
    return code;
  }

  join(code) {
    code = String(code).trim();
    return new Promise((resolve, reject) => {
      this.leave().then(() => {
        let done = false;
        const onHere = (m) => {
          if (done || m.t !== "here" || m.code !== code || m.to !== this.id) return;
          done = true;
          this.currentLobby = code;
          this.currentLeader = m.leader;
          this.term = m.term;
          this.joinedAt = Date.now();
          this.currentLobbyInfo = m.info;
          this.emit("lobby", code, this._info());
          this.emit("leader", m.leader);
          this._post({ t: "joined", code });
          resolve(this._info());
        };
        this._waiter = onHere;
        this._post({ t: "join", code });
        setTimeout(() => {
          if (!done) {
            this._waiter = null;
            reject(new Error("lobby not found"));
          }
        }, 900);
      });
    });
  }

  async joinOrCreate(settings = {}) {
    const found = await new Promise((resolve) => {
      const offers = [];
      this._lister = (m) => offers.push(m);
      this._post({ t: "list" });
      setTimeout(() => {
        this._lister = null;
        resolve(offers.find((o) => o.info.public && o.count < (o.info.maxPlayers ?? 8)));
      }, 500);
    });
    if (found) return this.join(found.code);
    await this.create({ ...settings, public: true });
    return this._info();
  }

  async setLobbySettings(settings) {
    if (!this.currentLobby || this.currentLeader !== this.id) return new Error("not leader");
    this.currentLobbyInfo = { ...this.currentLobbyInfo, ...settings };
    this._post({ t: "update", code: this.currentLobby, info: this.currentLobbyInfo });
    this.emit("lobbyUpdated", this.currentLobby, this._info());
    return true;
  }

  async leave() {
    if (!this.currentLobby) return;
    this._post({ t: "bye", code: this.currentLobby });
    for (const id of this.members.keys()) this.emit("disconnected", { id });
    this.members.clear();
    this.currentLobby = undefined;
    this.currentLeader = undefined;
    this.emit("left");
  }

  broadcast(channel, data) {
    if (this.currentLobby) this._post({ t: "msg", code: this.currentLobby, channel, data });
  }
  send(channel, to, data) {
    if (this.currentLobby) this._post({ t: "msg", code: this.currentLobby, channel, data, to });
  }
  close() {
    this.leave();
    clearInterval(this.beat);
    this.ch.close();
  }

  _see(id) {
    if (id === this.id) return;
    if (!this.members.has(id)) {
      this.members.set(id, Date.now());
      this.emit("connected", { id });
    } else this.members.set(id, Date.now());
  }

  _tick() {
    if (!this.currentLobby) return;
    this._post({ t: "beat", code: this.currentLobby, leader: this.currentLeader, term: this.term, joinedAt: this.joinedAt });
    const now = Date.now();
    for (const [id, seen] of this.members) {
      if (now - seen > TIMEOUT) {
        this.members.delete(id);
        this.emit("disconnected", { id });
        if (id === this.currentLeader) this._elect();
      }
    }
  }

  _elect() {
    // lowest id still here becomes leader (every tab computes the same answer)
    const ids = [this.id, ...this.members.keys()].sort();
    this.currentLeader = ids[0];
    this.term += 1;
    this.emit("leader", this.currentLeader);
  }

  _on(m) {
    if (m.from === this.id) return;
    if (m.t === "list" && this.currentLobby && this.currentLeader === this.id)
      return this.ch.postMessage({ t: "offer", from: this.id, to: m.from, code: this.currentLobby, info: this.currentLobbyInfo, count: this.members.size + 1 });
    if (m.t === "offer" && m.to === this.id) return this._lister?.(m);
    if (m.t === "here") return this._waiter?.(m);
    if (!this.currentLobby || m.code !== this.currentLobby) {
      return;
    }
    switch (m.t) {
      case "join":
        if (this.currentLeader === this.id)
          this.ch.postMessage({ t: "here", from: this.id, to: m.from, code: this.currentLobby, leader: this.currentLeader, term: this.term, info: this.currentLobbyInfo });
        break;
      case "joined":
      case "beat":
        this._see(m.from);
        if (m.t === "beat" && m.term > this.term) {
          this.term = m.term;
          this.currentLeader = m.leader;
          this.emit("leader", m.leader);
        }
        break;
      case "bye":
        if (this.members.delete(m.from)) {
          this.emit("disconnected", { id: m.from });
          if (m.from === this.currentLeader) this._elect();
        }
        break;
      case "update":
        this.currentLobbyInfo = m.info;
        this.emit("lobbyUpdated", this.currentLobby, this._info());
        break;
      case "msg":
        if (m.to && m.to !== this.id) break;
        this._see(m.from);
        this.emit("message", { id: m.from }, m.channel, m.data);
        break;
    }
  }
}
