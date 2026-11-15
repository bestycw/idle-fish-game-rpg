import { gachaPoolIds, getTemplate, type GachaPullItem, type PlayerState } from '@moyu/game-core';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { cn } from '@/lib/utils';
import { createCardBackTexture, createPrizeCardTexture } from './gachaFlipTextures';
import { easeOutQuart, prizeFlyPoint } from './gachaPresentation';

type PoolFace = { id: string; name: string; rarity: string };
export type GachaPoolMode = 'idle' | 'stir' | 'result';

type GachaPoolScene3DProps = {
  player: PlayerState;
  mode: GachaPoolMode;
  items: GachaPullItem[];
  flipAllNonce: number;
  focusIndex?: number | null;
  boardActive?: boolean;
  onStirDone?: () => void;
  onPick?: (index: number) => void;
  className?: string;
};

const CARD_W = 0.62;
const CARD_H = CARD_W * 1.32;
const CARD_D = 0.028;
const POOL_W = 0.4;
const POOL_H = POOL_W * 1.32;
const SPHERE_N = 20;
const RADIUS = 1.28;
const INJECT = 520;
const IMPLODE = 900;
const HOLD = 480;
const BURST = 280;
const FLY = 1150;
export const GACHA_INJECT_MS = INJECT;
export const GACHA_IMPLODE_MS = IMPLODE;
export const GACHA_HOLD_MS = HOLD;
export const GACHA_BURST_MS = BURST;
export const GACHA_RITUAL_MS = INJECT + IMPLODE + HOLD + BURST;
export const GACHA_FLY_MS = FLY;
const RITUAL = GACHA_RITUAL_MS;

function easeInCubic(t: number) {
  return t * t * t;
}
function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}
function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function fibonacciSphere(n: number, radius: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const phi = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (n === 1 ? 0 : (i / (n - 1)) * 2);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    pts.push(new THREE.Vector3(Math.cos(theta) * r * radius, y * radius, Math.sin(theta) * r * radius));
  }
  return pts;
}

function gridSlot(i: number, n: number): THREE.Vector3 {
  if (n <= 1) return new THREE.Vector3(0, 0.12, 2.72);
  const cols = Math.min(5, n);
  const rows = Math.ceil(n / cols);
  const col = i % cols;
  const row = Math.floor(i / cols);
  const x = (col - (cols - 1) / 2) * 0.64;
  const y = ((rows - 1) / 2 - row) * 0.94;
  return new THREE.Vector3(x, y, 2.35);
}

function makeMesh(back: THREE.Texture, front: THREE.Texture, w = CARD_W, h = CARD_H) {
  const geo = new THREE.BoxGeometry(w, h, CARD_D);
  const side = new THREE.MeshStandardMaterial({ color: '#2a241c', roughness: 0.7, metalness: 0.08 });
  const frontMat = new THREE.MeshStandardMaterial({
    map: front,
    roughness: 0.52,
    metalness: 0.22,
    emissive: new THREE.Color(0x1a1410),
    emissiveIntensity: 0.08,
  });
  const backMat = new THREE.MeshStandardMaterial({
    map: back,
    roughness: 0.48,
    metalness: 0.32,
    emissive: new THREE.Color(0x3a2818),
    emissiveIntensity: 0.12,
  });
  return new THREE.Mesh(geo, [side, side.clone(), side.clone(), side.clone(), frontMat, backMat]);
}

function makePrizeMesh(back: THREE.Texture, front: THREE.Texture, w: number, h: number) {
  const geo = new THREE.BoxGeometry(w, h, CARD_D);
  const side = new THREE.MeshBasicMaterial({ color: '#2a241c' });
  const frontMat = new THREE.MeshBasicMaterial({ map: front });
  const backMat = new THREE.MeshBasicMaterial({ map: back });
  return new THREE.Mesh(geo, [side, side.clone(), side.clone(), side.clone(), frontMat, backMat]);
}

function disposeMesh(mesh: THREE.Mesh) {
  mesh.geometry.dispose();
  const mats = mesh.material;
  if (!Array.isArray(mats)) return;
  const seen = new Set<THREE.Material>();
  mats.forEach((m) => {
    if (seen.has(m)) return;
    seen.add(m);
    m.dispose();
  });
}

function makeSparkTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,236,180,1)');
  grd.addColorStop(0.35, 'rgba(226,160,74,0.55)');
  grd.addColorStop(1, 'rgba(226,160,74,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function GachaPoolScene3D({
  player,
  mode,
  items,
  flipAllNonce,
  focusIndex = null,
  boardActive = false,
  onStirDone,
  onPick,
  className,
}: GachaPoolScene3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  const itemsRef = useRef(items);
  const flipRef = useRef(flipAllNonce);
  const doneRef = useRef(onStirDone);
  const pickRef = useRef(onPick);
  const focusRef = useRef(focusIndex);
  const boardRef = useRef(boardActive);
  modeRef.current = mode;
  itemsRef.current = items;
  flipRef.current = flipAllNonce;
  doneRef.current = onStirDone;
  pickRef.current = onPick;
  focusRef.current = focusIndex;
  boardRef.current = boardActive;

  const poolKey = gachaPoolIds(player).join(',');
  const faces = useMemo((): PoolFace[] => {
    const out: PoolFace[] = [];
    for (const id of poolKey.split(',')) {
      if (!id) continue;
      const t = getTemplate(id);
      if (!t) continue;
      out.push({ id, name: t.name, rarity: t.rarity });
    }
    return out;
  }, [poolKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0e14, 0.044);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.08, 80);
    camera.position.set(0, 0.12, 7.85);

    scene.add(new THREE.HemisphereLight(0x4a6088, 0x080a10, 0.52));
    scene.add(new THREE.AmbientLight(0x1a2230, 0.28));
    const key = new THREE.PointLight(0xffc878, 1.95, 28);
    key.position.set(2.2, 2.4, 5.4);
    scene.add(key);
    const rim = new THREE.PointLight(0x5a88c8, 0.72, 22);
    rim.position.set(-3, -1.2, 3.4);
    scene.add(rim);
    const coreLight = new THREE.PointLight(0xffd090, 1.55, 12);
    scene.add(coreLight);
    const wellLight = new THREE.PointLight(0xffe0b0, 0.42, 14);
    wellLight.position.set(0, 0, 0);
    scene.add(wellLight);

    const auraFill = new THREE.Mesh(
      new THREE.SphereGeometry(RADIUS * 0.86, 40, 40),
      new THREE.MeshBasicMaterial({
        color: 0x1a2840,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    scene.add(auraFill);

    const shellGeo = new THREE.IcosahedronGeometry(RADIUS * 0.94, 2);
    const shellMat = new THREE.MeshBasicMaterial({
      color: 0xe2a04a,
      transparent: true,
      opacity: 0.11,
      wireframe: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shell = new THREE.Mesh(shellGeo, shellMat);
    const shell2 = new THREE.Mesh(
      new THREE.IcosahedronGeometry(RADIUS * 1.06, 1),
      new THREE.MeshBasicMaterial({
        color: 0xc8dce8,
        transparent: true,
        opacity: 0.06,
        wireframe: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    scene.add(shell, shell2);

    const coreMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.2, 2),
      new THREE.MeshPhysicalMaterial({
        color: 0xffe090,
        metalness: 0.08,
        roughness: 0.06,
        transmission: 0.65,
        thickness: 0.55,
        ior: 1.45,
        transparent: true,
        opacity: 0.95,
        emissive: new THREE.Color(0xffc860),
        emissiveIntensity: 0.55,
      }),
    );
    scene.add(coreMesh);

    const revealLight = new THREE.PointLight(0xfff2d8, 0, 14);
    revealLight.position.set(0, 0.4, 3.2);
    scene.add(revealLight);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(RADIUS * 0.98, 0.009, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xe2a04a, transparent: true, opacity: 0.32 }),
    );
    ring.rotation.x = Math.PI / 2.12;
    scene.add(ring);

    const riverGroup = new THREE.Group();
    const riverBands: THREE.Mesh[] = [];
    const bandSpecs = [
      { r: RADIUS * 1.18, tilt: 0.52, hue: 0x5a88c8, op: 0.16 },
      { r: RADIUS * 1.32, tilt: -0.38, hue: 0x78a8d8, op: 0.12 },
      { r: RADIUS * 1.48, tilt: 0.22, hue: 0xe2a04a, op: 0.1 },
    ];
    for (const b of bandSpecs) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(b.r, 0.008, 6, 120),
        new THREE.MeshBasicMaterial({
          color: b.hue,
          transparent: true,
          opacity: b.op,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      band.rotation.x = Math.PI / 2 + b.tilt;
      band.scale.set(1, 0.42, 1);
      riverGroup.add(band);
      riverBands.push(band);
    }
    scene.add(riverGroup);

    const streamN = 48;
    const streamPos: number[] = [];
    for (let i = 0; i < streamN; i++) {
      const t = i / (streamN - 1);
      const ang = t * Math.PI * 4;
      const rr = RADIUS * (1.05 + Math.sin(t * Math.PI * 2) * 0.18);
      streamPos.push(Math.cos(ang) * rr, Math.sin(ang * 0.35) * 0.35, Math.sin(ang) * rr);
    }
    const streamGeo = new THREE.BufferGeometry();
    streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(streamPos, 3));
    const streamMat = new THREE.LineBasicMaterial({
      color: 0x88b8e8,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const streamLine = new THREE.Line(streamGeo, streamMat);
    riverGroup.add(streamLine);

    const sparkTex = makeSparkTex();
    const moteN = 72;
    const motePos = new Float32Array(moteN * 3);
    const moteHome = new Float32Array(moteN * 3);
    for (let i = 0; i < moteN; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(Math.random() * 2 - 1);
      const rr = RADIUS * (0.2 + Math.random() * 1.35);
      const x = Math.sin(b) * Math.cos(a) * rr;
      const y = Math.cos(b) * rr * 0.92;
      const z = Math.sin(b) * Math.sin(a) * rr;
      motePos[i * 3] = x;
      motePos[i * 3 + 1] = y;
      motePos[i * 3 + 2] = z;
      moteHome[i * 3] = x;
      moteHome[i * 3 + 1] = y;
      moteHome[i * 3 + 2] = z;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: sparkTex,
      color: 0xffffff,
      size: 0.07,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    const pool = new THREE.Group();
    scene.add(pool);
    const resultGroup = new THREE.Group();
    scene.add(resultGroup);

    const backTex = createCardBackTexture(false);
    const homes = fibonacciSphere(SPHERE_N, RADIUS);

    type Piece = { mesh: THREE.Mesh; home: THREE.Vector3; phase: number };
    const pieces: Piece[] = [];
    for (let i = 0; i < SPHERE_N; i++) {
      const mesh = makeMesh(backTex, backTex, POOL_W, POOL_H);
      mesh.position.copy(homes[i]!);
      pool.add(mesh);
      pieces.push({ mesh, home: homes[i]!, phase: Math.random() * Math.PI * 2 });
    }

    const ticket = makeMesh(backTex, backTex, 0.34, 0.44);
    ticket.visible = false;
    scene.add(ticket);

    type ResultPiece = {
      mesh: THREE.Mesh;
      from: THREE.Vector3;
      to: THREE.Vector3;
      delay: number;
      flipped: boolean;
      flipping: boolean;
      flipT: number;
      legendary: boolean;
      index: number;
      baseScale: number;
    };
    let results: ResultPiece[] = [];
    let resultKey: string | null = null;
    let resultTex: THREE.CanvasTexture[] = [];

    const rebuildResults = (list: GachaPullItem[]) => {
      const key = list.map((it) => `${it.templateId}:${it.kind}:${it.shardsGained}`).join('|');
      if (key === resultKey) return;
      resultKey = key;
      results.forEach((r) => {
        resultGroup.remove(r.mesh);
        disposeMesh(r.mesh);
      });
      resultTex.forEach((t) => t.dispose());
      resultTex = [];
      results = [];
      list.forEach((it, i) => {
        const ft = createPrizeCardTexture(it.name, it.rarity);
        resultTex.push(ft);
        const s = list.length === 1 ? 1.92 : 0.94;
        const mesh = makePrizeMesh(backTex, ft, CARD_W * s, CARD_H * s);
        const from = new THREE.Vector3();
        pieces[i % pieces.length]!.mesh.getWorldPosition(from);
        mesh.position.copy(from);
        mesh.rotation.set(0, Math.PI, 0);
        mesh.visible = false;
        resultGroup.add(mesh);
        results.push({
          mesh,
          from,
          to: gridSlot(i, list.length),
          delay: list.length === 1 ? 0 : i * 0.055,
          flipped: false,
          flipping: false,
          flipT: 0,
          legendary: it.rarity === 'legendary',
          index: i,
          baseScale: s,
        });
      });
    };

    const resize = () => {
      const p = canvas.parentElement;
      const w = p?.clientWidth ?? 320;
      const h = p?.clientHeight ?? 240;
      renderer.setSize(w, h, false);
      camera.aspect = Math.max(w / Math.max(h, 1), 0.45);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let drag = false;
    let lastX = 0;
    let lastY = 0;
    let userY = 0;
    let userX = 0;
    let velY = 0;
    let velX = 0;
    const pointer = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    let hoverIdx = -1;

    const setPointer = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onDown = (ev: PointerEvent) => {
      setPointer(ev);
      if (modeRef.current === 'result' && !boardRef.current) {
        ray.setFromCamera(pointer, camera);
        const hits = ray.intersectObjects(results.map((r) => r.mesh));
        const piece = results.find((r) => r.mesh === hits[0]?.object);
        if (!piece) return;
        if (!piece.flipped && !piece.flipping) {
          piece.flipping = true;
          piece.flipT = 0;
        } else if (piece.flipped) pickRef.current?.(piece.index);
        return;
      }
      if (modeRef.current !== 'idle') return;
      drag = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      canvas.setPointerCapture(ev.pointerId);
    };
    const pickHover = () => {
      hoverIdx = -1;
      if (modeRef.current !== 'result') {
        canvas.style.cursor = drag ? 'grabbing' : '';
        return;
      }
      ray.setFromCamera(pointer, camera);
      const hits = ray.intersectObjects(results.map((r) => r.mesh));
      const piece = results.find((r) => r.mesh === hits[0]?.object);
      hoverIdx = piece ? piece.index : -1;
      canvas.style.cursor = piece ? 'pointer' : '';
    };

    const onMove = (ev: PointerEvent) => {
      setPointer(ev);
      if (modeRef.current === 'result') {
        pickHover();
        return;
      }
      if (!drag) return;
      velY = (ev.clientX - lastX) * 0.005;
      velX = (ev.clientY - lastY) * 0.003;
      userY += velY;
      userX += velX;
      lastX = ev.clientX;
      lastY = ev.clientY;
    };
    const onUp = (ev: PointerEvent) => {
      drag = false;
      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);

    let raf = 0;
    let stirAt = 0;
    let fired = false;
    let lastFlipNonce = 0;
    let smoothCamZ = 7.45;
    let smoothLookY = 0.06;
    const tmp = new THREE.Vector3();
    const inv = new THREE.Vector3();

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const m = modeRef.current;
      if (m === 'stir' && stirAt === 0) {
        stirAt = now;
        fired = false;
        ticket.visible = true;
        ticket.position.set(0, -3.35, 3.55);
      }
      if (m === 'result' && stirAt === 0) {
        stirAt = now - RITUAL - FLY;
        fired = true;
      }
      if (m === 'idle') {
        stirAt = 0;
        fired = false;
        resultKey = null;
        ticket.visible = false;
        results.forEach((r) => {
          r.mesh.visible = false;
        });
      }
      if (m === 'result') rebuildResults(itemsRef.current);
      if (flipRef.current !== lastFlipNonce) {
        lastFlipNonce = flipRef.current;
        results.forEach((r) => {
          if (!r.flipped && !r.flipping) {
            r.flipping = true;
            r.flipT = 0;
          }
        });
      }

      if (!drag) {
        userY += velY;
        userX += velX;
        velY *= 0.94;
        velX *= 0.94;
        if (m === 'idle') userY += 0.0014;
      }
      userX = THREE.MathUtils.clamp(userX, -0.48, 0.48);

      const elapsed = stirAt ? now - stirAt : 0;
      const tInj = stirAt ? Math.min(1, elapsed / INJECT) : 0;
      const tImp = stirAt ? Math.min(1, Math.max(0, (elapsed - INJECT) / IMPLODE)) : 0;
      const tHold = stirAt ? Math.min(1, Math.max(0, (elapsed - INJECT - IMPLODE) / HOLD)) : 0;
      const tBurst = stirAt ? Math.min(1, Math.max(0, (elapsed - INJECT - IMPLODE - HOLD) / BURST)) : 0;
      const tFly = m === 'result' ? Math.min(1, Math.max(0, (elapsed - RITUAL) / FLY)) : 0;
      const settle = m === 'result' ? easeOutCubic(tFly) : 0;
      const inside = easeInOut(tImp) * (1 - easeOutCubic(tBurst)) * (1 - settle);

      const spinBoost = tImp * 0.055 + tHold * 0.11 + tBurst * 0.03;
      pool.rotation.y = userY + now * 0.00005 + elapsed * spinBoost * 0.001;
      pool.rotation.x = userX + Math.sin(now * 0.00022) * 0.035;
      shell.rotation.y = pool.rotation.y * 0.42;
      shell.rotation.z = now * 0.00008;
      shell2.rotation.y = -pool.rotation.y * 0.28;
      ring.rotation.z += 0.0038 + tImp * 0.028;
      ring.rotation.x = Math.PI / 2.12 + Math.sin(now * 0.0004) * 0.04;
      riverGroup.rotation.y = pool.rotation.y * 0.35 + now * 0.00012;
      riverBands.forEach((band, bi) => {
        band.rotation.z += (bi % 2 === 0 ? 0.0022 : -0.0016) + tImp * 0.012;
      });
      streamMat.opacity = 0.1 + tHold * 0.12 + (m === 'idle' ? 0.05 : 0);
      motes.rotation.y -= 0.0008 + inside * 0.003;
      riverGroup.visible = settle < 0.55;
      shell.visible = settle < 0.5;
      shell2.visible = settle < 0.5;
      ring.visible = settle < 0.45;

      const ritualGlow = (easeInCubic(tImp) * 0.55 + tHold * 0.4) * (1 - settle);
      const corePulse = 0.2 + Math.sin(now * 0.0042) * 0.03 + ritualGlow * 0.55;
      coreMesh.scale.setScalar((corePulse / 0.2) * (1 - settle * 0.72));
      coreMesh.visible = settle < 0.92;
      coreMesh.rotation.y += 0.012 + tHold * 0.05 * (1 - settle);
      coreMesh.rotation.x += 0.004;
      (coreMesh.material as THREE.MeshPhysicalMaterial).emissiveIntensity =
        (0.28 + tHold * 1.1 + tImp * 0.6) * (1 - settle);
      coreLight.intensity = 1.05 + (tImp * 2.6 + tHold * 2.1) * (1 - settle);
      wellLight.intensity = 0.4 + inside * 1.8;
      key.intensity = 2.05 + tHold * 1.6 * (1 - settle);

      const moteAttr = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteN; i++) {
        const hx = moteHome[i * 3]!;
        const hy = moteHome[i * 3 + 1]!;
        const hz = moteHome[i * 3 + 2]!;
        const suck = easeInCubic(tImp) * (1 - tBurst);
        motePos[i * 3] = hx * (1 - suck * 0.92);
        motePos[i * 3 + 1] = hy * (1 - suck * 0.92);
        motePos[i * 3 + 2] = hz * (1 - suck * 0.92);
        if (tBurst > 0) {
          const blast = easeOutCubic(tBurst);
          motePos[i * 3]! += hx * blast * 0.55;
          motePos[i * 3 + 1]! += hy * blast * 0.55;
          motePos[i * 3 + 2]! += hz * blast * 0.55;
        }
      }
      moteAttr.needsUpdate = true;
      moteMat.opacity = 0.32 + tHold * 0.22;
      revealLight.intensity = settle * 2.4 + (m === 'result' && tFly > 0.5 ? 0.8 : 0);

      if (ticket.visible && m !== 'idle') {
        const p = easeOutQuart(tInj);
        ticket.position.set(0, -3.35 + p * 3.35, 3.55 - p * 3.55);
        ticket.rotation.x = p * Math.PI * 1.1;
        ticket.rotation.z = p * Math.PI * 0.35;
        ticket.scale.setScalar(Math.max(0.02, 1 - tImp * 1.05));
        if (tImp > 0.78) ticket.visible = false;
      }

      const targetCamZ =
        m === 'result'
          ? THREE.MathUtils.lerp(6.85, 6.25, settle)
          : 7.45 - inside * 1.35 - easeOutCubic(tBurst) * 0.25 * (1 - settle);
      smoothCamZ += (targetCamZ - smoothCamZ) * 0.07;
      const targetLookY = m === 'result' ? 0.1 : 0.04;
      smoothLookY += (targetLookY - smoothLookY) * 0.08;
      camera.position.x *= 0.92;
      camera.position.y = 0.14 + (m === 'idle' ? Math.sin(now * 0.00035) * 0.02 : 0);
      camera.position.z = smoothCamZ;
      camera.fov = 30;
      camera.updateProjectionMatrix();
      camera.lookAt(0, smoothLookY, 0);

      const sphereOut = m === 'result' ? 1 - easeOutQuart(tFly) * 0.95 : 1;
      auraFill.visible = settle < 0.55;
      auraFill.scale.setScalar(1 + Math.sin(now * 0.0018) * 0.02 + ritualGlow * 0.06);
      (auraFill.material as THREE.MeshBasicMaterial).opacity = (0.18 + ritualGlow * 0.14) * sphereOut;
      pool.scale.setScalar(0.38 + sphereOut * 0.62);
      pool.position.z = m === 'result' ? -easeOutQuart(tFly) * 2.8 : inside * -0.1;
      shellMat.opacity = (0.1 + tImp * 0.08 + tHold * 0.1) * sphereOut;
      (shell2.material as THREE.MeshBasicMaterial).opacity = 0.08 * sphereOut;

      pieces.forEach((p) => {
        const breathe = 1 + Math.sin(now * 0.00135 + p.phase) * 0.02;
        inv.copy(p.home).multiplyScalar(-0.14);
        const outer = tmp.copy(p.home).multiplyScalar(breathe);
        const through = easeInOut(tImp);
        tmp.lerpVectors(outer, inv, through);
        if (tBurst > 0) {
          tmp.addScaledVector(p.home, easeOutQuart(tBurst) * 0.12);
        }
        p.mesh.position.copy(tmp);
        if (through > 0.55) {
          p.mesh.lookAt(tmp.clone().multiplyScalar(8));
        } else {
          p.mesh.lookAt(0, 0, 0);
          p.mesh.rotateY(Math.PI);
        }
        p.mesh.visible = m !== 'result' && sphereOut > 0.12;
      });

      results.forEach((r) => {
        if (m !== 'result' || boardRef.current) {
          r.mesh.visible = false;
          return;
        }
        const local = Math.min(1, Math.max(0, (tFly - r.delay) / Math.max(0.42, 1 - r.delay)));
        const k = easeOutQuart(local);
        r.mesh.visible = local > 0;
        r.mesh.position.copy(prizeFlyPoint(r.from, r.to, k));
        const hot = hoverIdx === r.index || focusRef.current === r.index;
        const land = 1 + Math.sin(Math.min(1, k * 1.05) * Math.PI) * 0.05;
        const scale = r.baseScale * land * (hot && k > 0.92 ? 1.06 : 1);
        if (hot && k > 0.92) r.mesh.position.z += 0.12;

        if (r.flipping) {
          const speed = r.legendary ? 0.028 : 0.034;
          r.flipT = Math.min(1, r.flipT + speed);
          const turn = Math.PI + (r.legendary ? Math.PI * 0.5 : 0);
          r.mesh.rotation.y = Math.PI - easeOutQuart(r.flipT) * turn;
          r.mesh.rotation.x = 0;
          r.mesh.rotation.z = 0;
          r.mesh.scale.setScalar(scale);
          if (r.flipT >= 1) {
            r.flipping = false;
            r.flipped = true;
            r.mesh.rotation.set(0, 0, 0);
          }
        } else if (!r.flipped) {
          r.mesh.rotation.set(0, Math.PI, 0);
          r.mesh.scale.setScalar(scale);
        } else {
          r.mesh.rotation.set(0, 0, 0);
          r.mesh.scale.setScalar(scale);
        }
      });

      if (m === 'stir' && elapsed >= RITUAL) {
        if (!fired) {
          fired = true;
          doneRef.current?.();
        }
      }

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      ro.disconnect();
      renderer.dispose();
      backTex.dispose();
      sparkTex.dispose();
      resultTex.forEach((t) => t.dispose());
      moteGeo.dispose();
      moteMat.dispose();
      auraFill.geometry.dispose();
      (auraFill.material as THREE.Material).dispose();
      shellGeo.dispose();
      shellMat.dispose();
      shell2.geometry.dispose();
      (shell2.material as THREE.Material).dispose();
      coreMesh.geometry.dispose();
      (coreMesh.material as THREE.Material).dispose();
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
      riverBands.forEach((b) => {
        b.geometry.dispose();
        (b.material as THREE.Material).dispose();
      });
      streamGeo.dispose();
      streamMat.dispose();
      disposeMesh(ticket);
      pieces.forEach((p) => disposeMesh(p.mesh));
      results.forEach((r) => disposeMesh(r.mesh));
    };
  }, [faces]);

  return (
    <canvas
      ref={canvasRef}
      className={cn('gx-cinema-canvas absolute inset-0 z-0 h-full w-full touch-none', className)}
    />
  );
}
