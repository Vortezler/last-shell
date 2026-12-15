// Event-driven match presentation. Views arrive from the connection; their
// numbered events animate one by one with input locked, then the scene snaps
// to the authoritative state. A first view (or a gap) jumps straight there.
import * as THREE from 'three';
import { CAMERA_HOME, CAMERA_LOOK, OPPONENT_Z, TABLE_Y, box, ease, flat } from './scene/common';
import { Effects } from './scene/effects';
import { Table } from './scene/table';
import { Shotgun } from './scene/shotgun';
import { Opponent } from './scene/opponent';
import { ItemRack } from './scene/items';
import { buildBunker } from './arenas/bunker';
import { buildCasino } from './arenas/casino';
import { buildShip } from './arenas/ship';
import { buildSaloon } from './arenas/saloon';
import type { ArenaContext, ArenaScene } from './arenas/shared';
import { Hud } from './ui/hud';
import { Results } from './ui/results';
import { heartbeat, sfx, startAmbience, stopAmbience, unlockAudio } from './audio';
import { ARENA_NAMES, ITEM_INFO, MAX_HEALTH, TURN_SECONDS, type Arena, type Item, type MatchView, type Seat, type ShellEvent, type ShellView, type Target, other } from './shared/view';
import type { Connection } from './net/types';

type PoseName = 'rest' | 'meReady' | 'meFoe' | 'meSelf' | 'foeReady' | 'foeMe' | 'foeSelf';
interface Pose { pos: THREE.Vector3; quat: THREE.Quaternion }

const HEAD = new THREE.Vector3(0, 1.76, OPPONENT_Z);
const CHEST = new THREE.Vector3(0, 1.42, OPPONENT_Z);

function makePose(pos: THREE.Vector3, target: THREE.Vector3, roll = 0): Pose {
  const o = new THREE.Object3D();
  o.position.copy(pos);
  o.lookAt(target);
  o.rotateZ(roll);
  return { pos: pos.clone(), quat: o.quaternion.clone() };
}

const POSES: Record<PoseName, Pose> = {
  rest: makePose(new THREE.Vector3(0.05, TABLE_Y + 0.045, 0.02), new THREE.Vector3(3, TABLE_Y + 0.045, 0.02), Math.PI / 2),
  meReady: makePose(new THREE.Vector3(0.2, 1.2, 0.95), new THREE.Vector3(0.05, 1.0, -0.6), 0.05),
  meFoe: makePose(new THREE.Vector3(0.13, 1.33, 0.86), CHEST, 0),
  meSelf: makePose(new THREE.Vector3(0.02, 1.42, 0.6), CAMERA_HOME, 0.25),
  foeReady: makePose(new THREE.Vector3(0.12, 1.18, -0.82), new THREE.Vector3(0, 1.0, 0.6), 0),
  foeMe: makePose(new THREE.Vector3(0.04, 1.36, -0.7), CAMERA_HOME, 0),
  foeSelf: makePose(new THREE.Vector3(0.32, 1.58, -0.86), HEAD, -0.3),
};

const builders: Record<Arena, (ctx: ArenaContext) => ArenaScene> = {
  bunker: buildBunker, casino: buildCasino, ship: buildShip, saloon: buildSaloon,
};

interface Tween { elapsed: number; duration: number; fn: (t: number) => void; resolve: () => void }

export interface GameOptions { leaveLabel: string; rematchLabel: string; onExit: () => void; hub: boolean }

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.03, 40);
  private effects: Effects;
  private hud: Hud;
  private results: Results;
  private ambient = new THREE.HemisphereLight(0xffffff, 0x000000, 0.5);
  private fill = new THREE.PointLight(0xffb070, 1.2, 4, 1.5);
  private gun = new Shotgun();
  private rack = new ItemRack();
  private table: Table | null = null;
  private opponent: Opponent | null = null;
  private arena: ArenaScene | null = null;
  private arenaName: Arena | null = null;
  private ejected = new THREE.Group();
  private myArms: THREE.Group[] = [];
  private tweens: Tween[] = [];
  private queue: ShellEvent[] = [];
  private busy = false;
  private pending = false;
  private aiming = false;
  private latest: ShellView | null = null;
  private matchId = '';
  private lastSeq = 0;
  private clockOffset = 0;
  private me: Seat = 1;
  private gunHolder: 'table' | 'me' | 'foe' = 'table';
  private gunPose: PoseName = 'rest';
  private shown = { health: [MAX_HEALTH, MAX_HEALTH] as [number, number], wins: [0, 0] as [number, number],
    left: 0, counts: null as { live: number; blank: number } | null };
  private timeScale = 1;
  private timeTarget = 1;
  private fovTarget = 60;
  private mouse = new THREE.Vector2();
  private look = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private time = 0;
  private lastTick = 0;
  private ended = false;
  private quality = 1;
  private frameTimes: number[] = [];
  private endedLayer: HTMLDivElement | null = null;

  constructor(private root: HTMLElement, private connection: Connection, private options: GameOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.className = 'stage';
    root.append(this.renderer.domElement);
    this.effects = new Effects(this.renderer, this.scene, this.camera, root);
    this.gun.reduced = this.effects.reduced;
    this.hud = new Hud({
      onRaise: () => this.raise(),
      onLower: () => this.lower(),
      onShoot: target => this.shoot(target),
      onReduced: value => { this.effects.setReduced(value); this.gun.reduced = value; },
      onLeave: () => this.leave(),
    }, this.effects.reduced, options.leaveLabel);
    this.results = new Results(options.rematchLabel, options.leaveLabel, () => this.rematch(), () => this.leave());
    root.append(this.hud.root, this.results.root);
    this.fill.position.set(0.4, 1.25, 0.7);
    this.scene.add(this.ambient, this.fill, this.gun.group, this.rack.group, this.ejected);
    this.applyPose('rest');
    void this.gun.load(`${import.meta.env.BASE_URL}models/pump_action_shotgun.glb`);
    this.buildArms();
    this.camera.position.copy(CAMERA_HOME);
    this.camera.lookAt(CAMERA_LOOK);
    addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.domElement.addEventListener('pointermove', event => this.pointerMove(event));
    this.renderer.domElement.addEventListener('click', event => this.click(event));
    root.addEventListener('pointerdown', () => unlockAudio(), { once: false });
    connection.onView((view, initial) => this.onView(view, initial));
    connection.onEnded(message => this.showEnded(message));
    this.renderer.setAnimationLoop(now => this.frame(now));
  }

  // ---- setup ------------------------------------------------------------

  private buildArms() {
    const sleeve = flat(0x2a2a30);
    const skin = flat(0x8a6a52);
    for (let i = 0; i < 2; i++) {
      const arm = new THREE.Group();
      arm.add(box(0.055, 0.06, 0.5, sleeve, 0, 0, 0.25), box(0.05, 0.035, 0.08, skin, 0, 0, 0.53));
      arm.visible = false;
      this.myArms.push(arm);
      this.scene.add(arm);
    }
  }

  private ensureArena(name: Arena) {
    if (this.arenaName === name) return;
    if (this.arena) this.scene.remove(this.arena.group);
    if (this.table) this.scene.remove(this.table.group);
    if (this.opponent) this.scene.remove(this.opponent.group);
    const ctx: ArenaContext = { reduced: () => this.effects.reduced, thunder: () => this.thunder() };
    this.arena = builders[name](ctx);
    this.arenaName = name;
    this.table = new Table(this.arena.table);
    this.opponent = new Opponent(this.arena.coat);
    this.scene.add(this.arena.group, this.table.group, this.opponent.group);
    this.scene.fog = new THREE.FogExp2(this.arena.fog, this.arena.fogDensity);
    this.scene.background = new THREE.Color(this.arena.fog);
    this.ambient.color.setHex(this.arena.ambient);
    this.ambient.intensity = this.arena.ambientIntensity;
    startAmbience(name);
  }

  private thunder() {
    if (!this.effects.reduced) this.effects.flash('#c8d8ff', 0.25, 220);
    this.effects.shake(0.01, 0.6);
  }

  /** Internal resolution: at most ~900 rendered lines, scaled down further when frames run slow. */
  private pixelRatio() {
    const height = this.root.clientHeight || innerHeight;
    return Math.min(devicePixelRatio, 1.5, 900 / height) * this.quality;
  }

  private resize() {
    const width = this.root.clientWidth || innerWidth;
    const height = this.root.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(width, height);
    this.effects.resize(width, height, this.pixelRatio());
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  // ---- views ------------------------------------------------------------

  private onView(view: ShellView, initial: boolean) {
    this.latest = view;
    this.clockOffset = view.server_time - Date.now();
    const m = view.match;
    if (view.lobby_status === 'closed') this.showEnded('The lobby closed.');
    if (!m) return;
    const gap = m.events.length > 0 && m.events[0].seq > this.lastSeq + 1;
    if (initial || m.match_id !== this.matchId || gap) {
      this.jump(view);
      return;
    }
    const fresh = m.events.filter(e => e.seq > this.lastSeq);
    if (fresh.length) {
      this.lastSeq = fresh[fresh.length - 1].seq;
      this.queue.push(...fresh);
    }
    if (!this.busy) {
      if (this.queue.length) void this.drain();
      else this.applyState();
    }
  }

  private jump(view: ShellView) {
    const m = view.match!;
    this.queue = [];
    this.matchId = m.match_id;
    this.lastSeq = m.last_seq;
    this.me = m.you ?? 1;
    this.ensureArena(m.arena);
    this.effects.clearBlood();
    this.ejected.clear();
    this.table!.clearShells();
    this.opponent!.revive();
    this.aiming = false;
    heartbeat(false);
    this.applyPose('rest');
    this.gunHolder = 'table';
    this.shown.health = [...m.health];
    this.shown.wins = [...m.wins];
    this.shown.left = m.shells_left;
    this.shown.counts = m.counts;
    this.rack.sync(0, m.items[String(this.me) as '1' | '2'], false);
    this.rack.sync(1, m.items[String(other(this.me)) as '1' | '2'], false);
    if (m.status === 'playing' && m.round === 1 && m.load === 1 && m.events.some(e => e.kind === 'load')) {
      this.hud.announce(ARENA_NAMES[m.arena], m.best_of === 1 ? 'One round' : `Best of ${m.best_of}`, 2600);
    }
    if (!this.busy) {
      this.applyState();
      this.connection.idle();
    }
  }

  private side(seat: Seat): 0 | 1 { return seat === this.me ? 0 : 1; }
  private name(seat: Seat) {
    const m = this.latest?.match;
    if (!m) return '';
    return seat === this.me ? 'You' : m.names[seat - 1];
  }

  /** Snap every indicator to the authoritative state. */
  private applyState() {
    const view = this.latest;
    const m = view?.match;
    if (!m || !this.table) return;
    const foe = other(this.me);
    this.shown.health = [...m.health];
    this.shown.wins = [...m.wins];
    this.shown.left = m.shells_left;
    this.shown.counts = m.counts;
    this.table.setHealth(0, m.health[this.me - 1]);
    this.table.setHealth(1, m.health[foe - 1]);
    this.rack.sync(0, m.items[String(this.me) as '1' | '2'], true);
    this.rack.sync(1, m.items[String(foe) as '1' | '2'], true);
    this.gun.setOvercharged(m.overcharged && m.status === 'playing');
    const needed = Math.floor(m.best_of / 2) + 1;
    const foeStatus = m.connected[foe - 1] ? '' : 'Reconnecting…';
    this.hud.players([m.names[this.me - 1] + ' (you)', m.health[this.me - 1], m.wins[this.me - 1], ''],
      [m.names[foe - 1], m.health[foe - 1], m.wins[foe - 1], foeStatus], needed);
    this.hud.setRound(m.best_of === 1 ? 'SINGLE ROUND' : `ROUND ${m.round} · BEST OF ${m.best_of}`);
    const mine = m.status === 'playing' && m.turn_seat === this.me;
    this.hud.setTurn(m.status !== 'playing' ? 'MATCH OVER' : mine ? 'YOUR TURN' : `${m.names[foe - 1].toUpperCase()}'S TURN`, mine);
    this.hud.setShells(m.shells_left, m.counts);
    const chips: { text: string; tone: string }[] = [];
    if (m.overcharged) chips.push({ text: m.turn_seat === this.me ? 'OVERCHARGED: next live shot does 2' : 'Opponent is overcharged', tone: 'warn' });
    if (m.skip_seat) chips.push({ text: m.skip_seat === this.me ? 'Tripwire: you lose your next turn' : 'Tripwire set on opponent', tone: 'wire' });
    if (m.tripwire_locked === this.me && mine) chips.push({ text: 'Tripwire on cooldown', tone: 'dim' });
    if (m.xray !== null && mine) chips.push({ text: `X-RAY: chamber is ${m.xray ? 'LIVE' : 'BLANK'}`, tone: m.xray ? 'live' : 'blank' });
    this.hud.setChips(chips);
    if (m.status === 'finished') {
      heartbeat(false);
      this.results.show({
        won: m.winner === this.me, forfeit: m.forfeit, wins: [m.wins[this.me - 1], m.wins[foe - 1]],
        names: ['You', m.names[foe - 1]], waiting: m.rematch.includes(this.me), opponentWants: m.rematch.includes(foe),
        canRematch: !this.ended && (!this.options.hub || view!.lobby_status === 'finished'),
      });
    } else this.results.hide();
    this.updateActions();
  }

  private canAct() {
    const m = this.latest?.match;
    return !!m && !this.busy && !this.pending && !this.ended && m.status === 'playing' && m.turn_seat === this.me;
  }

  private updateActions() {
    if (!this.canAct()) {
      this.hud.setActions('none');
      if (this.aiming && !this.busy && !this.pending) this.lower();
      return;
    }
    this.hud.setActions(this.aiming ? 'aim' : 'raise');
  }

  // ---- input ------------------------------------------------------------

  private raise() {
    if (!this.canAct()) return;
    this.aiming = true;
    this.gunHolder = 'me';
    void this.moveGun('meReady', 0.55);
    this.beat(true);
    this.updateActions();
  }

  private lower() {
    this.aiming = false;
    this.beat(false);
    if (this.gunHolder === 'me') void this.moveGun('rest', 0.5).then(() => { if (!this.aiming) this.gunHolder = 'table'; });
    this.updateActions();
  }

  private shoot(target: Target) {
    if (!this.canAct()) return;
    this.pending = true;
    this.hud.setActions('none');
    void this.moveGun(target === 'self' ? 'meSelf' : 'meFoe', 0.45);
    this.connection.act('shoot', null, target).catch(error => {
      this.hud.error((error as Error).message);
      this.lower();
    }).finally(() => {
      this.pending = false;
      if (!this.busy && !this.queue.length) this.applyState();
    });
  }

  private useItem(kind: Item) {
    if (!this.canAct()) return;
    this.pending = true;
    this.hud.setActions('none');
    this.connection.act('use_item', kind, null).catch(error => this.hud.error((error as Error).message)).finally(() => {
      this.pending = false;
      if (!this.busy && !this.queue.length) this.applyState();
    });
  }

  private rematch() {
    this.connection.rematch().catch(error => this.hud.error((error as Error).message));
  }

  private leave() {
    heartbeat(false);
    stopAmbience();
    this.connection.leave();
    this.options.onExit();
  }

  private showEnded(message: string) {
    if (this.ended) return;
    this.ended = true;
    heartbeat(false);
    this.endedLayer = document.createElement('div');
    this.endedLayer.className = 'overlay ended';
    const card = document.createElement('div');
    card.className = 'card';
    const text = document.createElement('p');
    text.textContent = message;
    const button = document.createElement('button');
    button.className = 'act primary';
    button.textContent = 'Return to Game Hub';
    button.onclick = () => this.leave();
    card.append(text, button);
    this.endedLayer.append(card);
    this.root.append(this.endedLayer);
    this.hud.setActions('none');
  }

  private pick(event: MouseEvent): THREE.Group | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.rack.group.children, true)[0];
    let object: THREE.Object3D | null = hit?.object ?? null;
    while (object && !object.userData.kind) object = object.parent;
    return (object as THREE.Group) ?? null;
  }

  private pointerMove(event: PointerEvent) {
    this.mouse.set((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1);
    const group = this.pick(event);
    const usable = !!group && group.userData.side === 0 && this.canAct();
    this.rack.setHover(usable ? group : null);
    this.renderer.domElement.style.cursor = usable ? 'pointer' : 'default';
    this.hud.showTooltip(group ? group.userData.kind : null, event.clientX, event.clientY, usable);
  }

  private click(event: MouseEvent) {
    unlockAudio();
    const group = this.pick(event);
    if (group && group.userData.side === 0) this.useItem(group.userData.kind);
  }

  // ---- animation primitives ----------------------------------------------

  private tween(duration: number, fn: (t: number) => void) {
    return new Promise<void>(resolve => this.tweens.push({ elapsed: 0, duration, fn, resolve }));
  }
  private wait(seconds: number) { return this.tween(seconds, () => {}); }

  private applyPose(name: PoseName) {
    this.gun.group.position.copy(POSES[name].pos);
    this.gun.group.quaternion.copy(POSES[name].quat);
  }

  private moveGun(name: PoseName, duration: number) {
    const fromPos = this.gun.group.position.clone();
    const fromQuat = this.gun.group.quaternion.clone();
    const to = POSES[name];
    this.gunPose = name;
    const arc = name === 'rest' || fromPos.y < TABLE_Y + 0.1 ? 0.15 : 0;
    return this.tween(duration, t => {
      const k = ease.inOut(t);
      this.gun.group.position.lerpVectors(fromPos, to.pos, k);
      this.gun.group.position.y += Math.sin(Math.PI * k) * arc;
      this.gun.group.quaternion.slerpQuaternions(fromQuat, to.quat, k);
    });
  }

  private beat(on: boolean) {
    heartbeat(on, on ? 1.15 : 1);
    this.timeTarget = on ? 0.35 : 1;
    this.fovTarget = on ? 53 : 60;
    this.arena?.lamp.setDim(on ? 0.75 : 1);
  }

  // ---- event animations -------------------------------------------------

  private async drain() {
    this.busy = true;
    this.hud.setActions('none');
    this.hud.showTooltip(null);
    while (this.queue.length) {
      const event = this.queue.shift()!;
      try { await this.animate(event); } catch (error) { console.error(error); }
    }
    this.busy = false;
    this.applyState();
    this.connection.idle();
  }

  private async animate(event: ShellEvent) {
    const table = this.table!;
    const opponent = this.opponent!;
    switch (event.kind) {
      case 'match':
        return;
      case 'round': {
        opponent.revive();
        this.effects.clearBlood();
        this.ejected.clear();
        this.shown.health = [MAX_HEALTH, MAX_HEALTH];
        table.setHealth(0, MAX_HEALTH);
        table.setHealth(1, MAX_HEALTH);
        this.rack.sync(0, [], true);
        this.rack.sync(1, [], true);
        const starter = event.data.starter === this.me ? 'You go first' : `${this.name(event.data.starter)} goes first`;
        this.hud.announce(`ROUND ${event.data.round}`, starter, 2000);
        await this.wait(1.6);
        return;
      }
      case 'load': {
        const { live, blank, items } = event.data;
        this.ejected.clear();
        this.shown.left = live + blank;
        this.shown.counts = { live, blank };
        this.hud.setShells(this.shown.left, this.shown.counts);
        table.showShells(live, blank);
        for (let i = 0; i < live + blank; i++) sfx.shellDrop(i);
        await this.tween(0.9, t => table.animateShells(t, 0));
        this.hud.announce(`${live} LIVE · ${blank} BLANK`, 'Remember them. The order is secret.', 3000, 'load');
        await this.wait(2.6);
        await this.tween(0.5, t => table.animateShells(1, ease.in(t)));
        table.clearShells();
        sfx.rack();
        const mine = items[String(this.me) as '1' | '2'];
        const theirs = items[String(other(this.me)) as '1' | '2'];
        this.rack.sync(0, [...this.currentRack(0), ...mine].slice(0, 6), true);
        this.rack.sync(1, [...this.currentRack(1), ...theirs].slice(0, 6), true);
        await this.wait(0.7);
        return;
      }
      case 'item':
        return this.animateItem(event.data.seat, event.data.item, event.data);
      case 'shot':
        return this.animateShot(event.data);
      case 'skip':
        sfx.item('tripwire');
        this.hud.announce(event.data.seat === this.me ? 'TRIPPED' : 'OPPONENT TRIPPED',
          event.data.seat === this.me ? 'You lose this turn.' : `${this.name(event.data.seat)} loses this turn.`, 2000, 'wire');
        await this.wait(1.5);
        return;
      case 'round_end': {
        const won = event.data.winner === this.me;
        this.shown.wins = [...event.data.wins];
        sfx.sting(won);
        this.hud.announce(won ? 'ROUND WON' : 'ROUND LOST', `${event.data.wins[this.me - 1]} – ${event.data.wins[other(this.me) - 1]}`, 2600, won ? 'win' : 'lose');
        await this.wait(2.4);
        return;
      }
      case 'match_end':
        heartbeat(false);
        if (event.data.forfeit) this.hud.announce(event.data.winner === this.me ? 'OPPONENT FORFEITED' : 'FORFEIT', '', 2000);
        await this.wait(1.0);
        return;
    }
  }

  private currentRack(side: 0 | 1): Item[] {
    return this.rack.group.children.filter(g => g.userData.side === side).map(g => g.userData.kind as Item);
  }

  private async animateItem(seat: Seat, kind: Item, data: { live?: boolean; health?: number }) {
    const side = this.side(seat);
    const opponent = this.opponent!;
    let model = this.rack.take(side, kind);
    if (!model) {
      model = new THREE.Group();
      this.rack.group.add(model);
    }
    const start = model.position.clone();
    if (side === 1) {
      opponent.reach(start.clone().setY(TABLE_Y + 0.05));
      await this.wait(0.45);
    }
    const end = this.gun.muzzle.getWorldPosition(new THREE.Vector3()).lerp(this.gun.group.position, 0.6).add(new THREE.Vector3(0, 0.12, 0));
    sfx.item(kind);
    await this.tween(0.55, t => {
      const k = ease.inOut(t);
      model!.position.lerpVectors(start, end, k);
      model!.position.y += Math.sin(Math.PI * k) * 0.25;
      model!.scale.setScalar(1 - k * 0.8);
      model!.rotation.y += 0.2;
    });
    this.rack.group.remove(model);
    if (side === 1) opponent.idle();
    const info = ITEM_INFO[kind].name;
    const mine = side === 0;
    switch (kind) {
      case 'xray': {
        this.gun.pulseColor(0x3cf0ff);
        const result = mine ? this.latest?.match?.xray : null;
        if (mine && result !== null && result !== undefined) this.hud.announce(`X-RAY: ${result ? 'LIVE' : 'BLANK'}`, 'Only you can see this.', 2600, result ? 'lose' : 'blank');
        else this.hud.announce(mine ? info : `Opponent used ${info}`, mine ? '' : 'They know what is chambered.', 2000);
        break;
      }
      case 'pry': {
        const live = !!data.live;
        const shell = this.table!.ejectedShell(live);
        const from = this.gun.muzzle.getWorldPosition(new THREE.Vector3());
        const land = new THREE.Vector3((Math.random() - 0.5) * 0.4, TABLE_Y + 0.03, 0.18 + Math.random() * 0.1);
        this.ejected.add(shell);
        sfx.shellDrop(0);
        void this.tween(0.7, t => {
          shell.position.lerpVectors(from, land, t);
          shell.position.y += Math.sin(Math.PI * t) * 0.35;
          shell.rotation.set(t * 9, 0, Math.PI / 2 + t * 4);
        });
        if (this.shown.counts) {
          if (live) this.shown.counts.live -= 1; else this.shown.counts.blank -= 1;
        }
        this.shown.left -= 1;
        this.hud.setShells(this.shown.left, this.shown.counts);
        this.hud.announce(`EJECTED: ${live ? 'LIVE' : 'BLANK'}`, mine ? 'You pried it out.' : `${this.name(seat)} pried it out.`, 2200, live ? 'lose' : 'blank');
        break;
      }
      case 'stim': {
        this.shown.health[seat - 1] = data.health ?? this.shown.health[seat - 1] + 1;
        this.table!.setHealth(side, this.shown.health[seat - 1]);
        this.effects.flash('#4dff88', 0.12, 300);
        this.hud.announce(mine ? '+1 HEALTH' : `${this.name(seat)} +1 health`, '', 1600, 'win');
        break;
      }
      case 'tripwire':
        this.hud.announce(mine ? 'TRIPWIRE SET' : 'TRIPWIRE', mine ? 'Your opponent loses their next turn.' : 'You lose your next turn.', 2200, 'wire');
        break;
      case 'overcharge':
        this.gun.setOvercharged(true);
        this.effects.shake(0.01, 0.4);
        this.hud.announce('OVERCHARGED', 'The next live shot does 2 damage.', 2000, 'warn');
        break;
      case 'polarity':
        this.gun.pulseColor(0xb04aff);
        this.shown.counts = null;
        this.hud.setShells(this.shown.left, null);
        this.hud.announce('POLARITY SWITCHED', 'The chambered shell flipped. Counts are now unknown.', 2400, 'wire');
        break;
      case 'crank': {
        const base = this.gun.group.position.clone();
        await this.tween(0.8, t => {
          this.gun.group.position.copy(base).add(new THREE.Vector3((Math.random() - 0.5) * 0.02 * (1 - t), Math.sin(t * 40) * 0.015 * (1 - t), 0));
        });
        this.gun.group.position.copy(base);
        this.hud.announce('RESHUFFLED', 'The remaining shells were cranked into a new order.', 2000);
        break;
      }
    }
    await this.wait(kind === 'xray' && mine ? 1.2 : 0.8);
  }

  private async animateShot(data: { seat: Seat; target: Target; target_seat: Seat; live: boolean; damage: number; health: [number, number]; timeout: boolean }) {
    const opponent = this.opponent!;
    const shooter = this.side(data.seat);
    const hitSide = this.side(data.target_seat);
    const fatal = data.health[data.target_seat - 1] === 0;
    this.aiming = false;
    if (data.timeout) {
      this.hud.announce("TIME'S UP", `${data.seat === this.me ? 'You fire' : this.name(data.seat) + ' fires'} at the opponent.`, 1800, 'warn');
      await this.wait(0.8);
    }
    if (shooter === 0) {
      this.gunHolder = 'me';
      const pose: PoseName = data.target === 'self' ? 'meSelf' : 'meFoe';
      if (!this.gun.group.position.equals(POSES[pose].pos)) await this.moveGun(pose, 0.5);
      this.beat(true);
      await this.wait(data.target === 'self' ? 1.3 : 1.0);
    } else {
      this.gunHolder = 'foe';
      await this.moveGun('foeReady', 0.6);
      opponent.look(0);
      await this.wait(0.3);
      await this.moveGun(data.target === 'self' ? 'foeSelf' : 'foeMe', 0.55);
      this.beat(true);
      await this.wait(1.4);
    }
    this.beat(false);
    this.timeScale = 1;
    if (data.live) {
      this.gun.fire(true);
      sfx.blast();
      this.arena?.lamp.setDim(1.6);
      setTimeout(() => this.arena?.lamp.setDim(1), 120);
      if (hitSide === 0) {
        this.effects.flash('#fff3c8', 0.95, 140);
        this.effects.shake(0.18, 0.7);
        this.effects.splatter();
        sfx.ring(this.effects.reduced);
        this.shown.health = [...data.health];
        await this.effects.blackout(fatal ? 1600 : 650, 900);
        this.table!.setHealth(0, data.health[this.me - 1]);
      } else {
        this.effects.flash('#fff3c8', 0.6, 120);
        this.effects.shake(0.07, 0.45);
        opponent.hit(fatal);
        const from = shooter === 1 ? opponent.headWorld.clone() : opponent.chestWorld.clone();
        const direction = shooter === 1 ? new THREE.Vector3(-1, 0.4, 0) : new THREE.Vector3(0, 0.25, -1);
        this.effects.bloodBurst(from, direction, this.effects.reduced ? 18 : 34);
        this.shown.health = [...data.health];
        this.table!.setHealth(1, data.health[other(this.me) - 1]);
        this.hud.announce(data.damage === 2 ? '-2' : '-1', '', 1200, 'lose');
      }
    } else {
      sfx.dryClick();
      this.effects.shake(0.006, 0.2);
      this.hud.announce('BLANK', data.target === 'self' ? (shooter === 0 ? 'You keep your turn.' : 'They keep their turn.') : '', 1500, 'blank');
    }
    if (this.shown.counts) {
      if (data.live) this.shown.counts.live -= 1; else this.shown.counts.blank -= 1;
    }
    this.shown.left = Math.max(0, this.shown.left - 1);
    this.hud.setShells(this.shown.left, this.shown.counts);
    this.gun.setOvercharged(false);
    await this.wait(0.7);
    opponent.idle();
    sfx.rack();
    await this.moveGun('rest', 0.7);
    this.gunHolder = 'table';
  }

  // ---- frame ------------------------------------------------------------

  private frame(now: number) {
    const raw = (now - (this.lastTick || now)) / 1000;
    const real = Math.min(0.05, raw);
    this.lastTick = now;
    this.adapt(raw);
    this.timeScale += (this.timeTarget - this.timeScale) * (1 - Math.exp(-real * 4));
    const dt = real * this.timeScale;
    this.time += dt;
    for (const tween of [...this.tweens]) {
      tween.elapsed += real;
      const t = Math.min(1, tween.elapsed / tween.duration);
      tween.fn(t);
      if (t >= 1) {
        this.tweens.splice(this.tweens.indexOf(tween), 1);
        tween.resolve();
      }
    }
    this.arena?.update(dt, this.time);
    this.gun.update(real, this.time);
    this.rack.update(real, this.time);
    if (this.opponent) {
      if (this.gunHolder === 'foe') {
        this.opponent.hold(this.gun.group.localToWorld(new THREE.Vector3(0, -0.05, -0.12)),
          this.gun.group.localToWorld(new THREE.Vector3(0, -0.02, 0.16)));
      }
      this.opponent.update(dt, this.time);
    }
    this.effects.update(real, this.time);
    // Camera: home position, gentle mouse look, shake, ship roll, beat zoom.
    this.look.lerp(this.mouse, 1 - Math.exp(-real * 3));
    this.camera.position.copy(CAMERA_HOME).add(this.effects.offset);
    const target = CAMERA_LOOK.clone().add(new THREE.Vector3(this.look.x * 0.35, -this.look.y * 0.2, 0));
    this.camera.lookAt(target);
    this.camera.rotateZ(this.effects.roll + (this.arena?.roll?.() ?? 0));
    this.camera.fov += (this.fovTarget - this.camera.fov) * (1 - Math.exp(-real * 3));
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.updateArms();
    this.updateClock();
    this.effects.render();
  }

  /** Lowers (or restores) render resolution to hold 60 fps on integrated graphics. */
  private adapt(raw: number) {
    if (raw <= 0 || raw > 0.25 || document.hidden) return;
    this.frameTimes.push(raw);
    if (this.frameTimes.length < 90) return;
    const average = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    const next = average > 0.0185 ? Math.max(0.55, this.quality - 0.1) : average < 0.0135 ? Math.min(1, this.quality + 0.05) : this.quality;
    if (next !== this.quality) {
      this.quality = next;
      this.resize();
    }
  }

  private updateArms() {
    const visible = this.gunHolder === 'me' && this.gunPose !== 'meSelf' && this.gunPose !== 'rest';
    const anchors = [new THREE.Vector3(-0.3, -0.5, -0.2), new THREE.Vector3(0.32, -0.52, -0.12)];
    const holds = [new THREE.Vector3(0, -0.02, 0.16), new THREE.Vector3(0, -0.05, -0.12)];
    this.myArms.forEach((arm, i) => {
      arm.visible = visible;
      if (!visible) return;
      arm.position.copy(this.camera.localToWorld(anchors[i].clone()));
      const goal = this.gun.group.localToWorld(holds[i].clone());
      arm.lookAt(goal);
      arm.scale.z = THREE.MathUtils.clamp(arm.position.distanceTo(goal) / 0.58, 0.5, 1.4);
    });
  }

  private updateClock() {
    const m: MatchView | null | undefined = this.latest?.match;
    if (!m || m.status !== 'playing' || m.deadline === null || this.busy) {
      this.hud.setClock(null);
      return;
    }
    const remaining = (m.deadline - (Date.now() + this.clockOffset)) / 1000;
    this.hud.setClock(Math.min(1, remaining / TURN_SECONDS), Math.max(0, remaining));
  }
}
