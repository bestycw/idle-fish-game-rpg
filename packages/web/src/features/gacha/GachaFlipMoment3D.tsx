import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { cn } from '@/lib/utils';
import { createCardBackTexture, createCardFrontTexture } from './gachaFlipTextures';

export type GachaFlipMomentMode = 'single' | 'ten';

export type GachaFlipTiming = {
  chargeMs: number;
  flipMs: number;
  spreadMs: number;
};

type GachaFlipMoment3DProps = {
  mode: GachaFlipMomentMode;
  active: boolean;
  legendary?: boolean;
  flipping: boolean;
  timing?: GachaFlipTiming;
  onFlipComplete: () => void;
  className?: string;
};

const DEFAULT_TIMING: GachaFlipTiming = { chargeMs: 0, flipMs: 520, spreadMs: 320 };

const CARD_W = 2.05;
const CARD_H = CARD_W * (13 / 10);
const CARD_DEPTH = 0.06;

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBack(t: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function makeCardMesh(backTex: THREE.Texture, frontTex: THREE.Texture): THREE.Mesh {
  const geo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_DEPTH);
  const mats = [
    new THREE.MeshStandardMaterial({ color: '#1a1520', metalness: 0.2, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: '#1a1520', metalness: 0.2, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ map: frontTex, metalness: 0.35, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ map: backTex, metalness: 0.35, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: '#0d1018', metalness: 0.3, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#0d1018', metalness: 0.3, roughness: 0.9 }),
  ];
  return new THREE.Mesh(geo, mats);
}

function tenGridPositions(): THREE.Vector3[] {
  const cols = 5;
  const rows = 2;
  const gapX = 0.22;
  const gapY = 0.28;
  const cellW = CARD_W * 0.42;
  const cellH = CARD_H * 0.42;
  const totalW = cols * cellW + (cols - 1) * gapX;
  const totalH = rows * cellH + (rows - 1) * gapY;
  const out: THREE.Vector3[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * (cellW + gapX) - totalW / 2 + cellW / 2;
      const y = -(r * (cellH + gapY) - totalH / 2 + cellH / 2);
      out.push(new THREE.Vector3(x, y, 0));
    }
  }
  return out;
}

export function GachaFlipMoment3D({
  mode,
  active,
  legendary = false,
  flipping,
  timing = DEFAULT_TIMING,
  onFlipComplete,
  className,
}: GachaFlipMoment3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onFlipComplete);
  const flippingRef = useRef(flipping);
  const flipStartRef = useRef(0);

  onCompleteRef.current = onFlipComplete;

  useEffect(() => {
    flippingRef.current = flipping;
    if (flipping) {
      flipStartRef.current = performance.now();
    } else {
      flipStartRef.current = 0;
    }
  }, [flipping]);

  useEffect(() => {
    if (!active) return;
    completedRef.current = false;
    flipStartRef.current = flipping ? performance.now() : 0;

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

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    camera.position.set(0, 0, 5.2);

    const ambient = new THREE.AmbientLight(0xa8b0c8, 1.05);
    const key = new THREE.PointLight(legendary ? 0xffc866 : 0xe2a04a, 2.4, 24);
    key.position.set(1.2, 2, 4);
    const rim = new THREE.PointLight(legendary ? 0xffaa44 : 0x6688ff, legendary ? 1.4 : 0.9, 20);
    rim.position.set(-2, -1, 3);
    scene.add(ambient, key, rim);

    const backTex = createCardBackTexture(false);
    const frontTex = createCardFrontTexture(legendary);

    const cardGroup = new THREE.Group();
    scene.add(cardGroup);

    const cards: THREE.Mesh[] = [];
    const homePositions: THREE.Vector3[] = [];
    const initialRotZ: number[] = [];

    if (mode === 'single') {
      const mesh = makeCardMesh(backTex, frontTex);
      cardGroup.add(mesh);
      cards.push(mesh);
      homePositions.push(new THREE.Vector3(0, 0, 0));
    } else {
      const targets = tenGridPositions();
      for (let i = 0; i < 10; i++) {
        const mesh = makeCardMesh(backTex, frontTex);
        if (i === 0) {
          mesh.scale.setScalar(1);
        } else {
          mesh.visible = false;
        }
        mesh.position.set(0, 0, -i * 0.015);
        const rz = (Math.random() - 0.5) * 0.06;
        initialRotZ.push(rz);
        mesh.rotation.set(0, 0, rz);
        cardGroup.add(mesh);
        cards.push(mesh);
        homePositions.push(targets[i]!.clone());
      }
    }

    const shockGeo = new THREE.RingGeometry(0.5, 0.65, 48);
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockwave = new THREE.Mesh(shockGeo, shockMat);
    shockwave.rotation.x = -Math.PI / 2;
    scene.add(shockwave);

    const particleCount = mode === 'single' ? 100 : 140;
    const positions = new Float32Array(particleCount * 3);
    const velocities: THREE.Vector3[] = [];
    for (let i = 0; i < particleCount; i++) {
      const r = 2.5 + Math.random() * 2;
      const a = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 2.5;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(a) * r - 1;
      velocities.push(new THREE.Vector3());
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: legendary ? 0xffd166 : 0xe2a04a,
      size: mode === 'single' ? 0.04 : 0.034,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    const chargeMs = timing.chargeMs;
    const spreadMs = mode === 'ten' ? timing.spreadMs : 0;
    const flipMs = timing.flipMs;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent?.clientWidth ?? window.innerWidth;
      const h = parent?.clientHeight ?? window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let raf = 0;
    const glowStart = performance.now();
    let burstFired = false;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    };

    const tick = (now: number) => {
      const isFlipping = flippingRef.current && flipStartRef.current > 0;
      const flipElapsed = isFlipping ? now - flipStartRef.current : 0;
      const afterCharge = Math.max(0, flipElapsed - chargeMs);
      const tSpread = mode === 'ten' && spreadMs > 0 ? Math.min(1, afterCharge / spreadMs) : 1;
      const flipPhaseStart = chargeMs + spreadMs;
      const tFlip = isFlipping
        ? Math.min(1, Math.max(0, (flipElapsed - flipPhaseStart) / flipMs))
        : 0;
      const tCharge = chargeMs > 0 ? Math.min(1, flipElapsed / chargeMs) : 1;
      const preFlip = isFlipping && flipElapsed < flipPhaseStart;

      const glowT = (now - glowStart) * 0.001;
      const glowPulse = 0.92 + Math.sin(glowT * (legendary ? 4.2 : 3)) * 0.08;
      const glowLift = legendary ? 1.06 : 1.02;

      if (!isFlipping) {
        cardGroup.rotation.y = Math.sin(glowT * 0.8) * 0.04;
        cardGroup.rotation.z = Math.sin(glowT * 1.1) * 0.02;
        cardGroup.position.y = Math.sin(glowT * 2) * 0.04;
        cardGroup.scale.setScalar(glowPulse * glowLift);
        key.intensity = 1.6 + Math.sin(glowT * 3) * 0.5 + (legendary ? 0.6 : 0);
        rim.intensity = (legendary ? 1.2 : 0.75) + Math.sin(glowT * 2.5) * 0.25;
        pMat.opacity = 0.35 + Math.sin(glowT * 2) * 0.15 + (legendary ? 0.15 : 0);
      } else {
        const shakeAmp = legendary ? (preFlip ? 0.07 * tCharge : 0.05 * (1 - tFlip)) : 0.025 * (1 - tFlip);
        const shake = shakeAmp * Math.sin(flipElapsed * (legendary ? 0.09 : 0.05));
        cardGroup.rotation.z = shake;
        const chargeScale = legendary && preFlip ? 1 + tCharge * 0.08 : 1;
        const breathe = 1 + Math.sin(flipElapsed * 0.008) * 0.015 * (1 - tFlip);
        cardGroup.scale.setScalar(breathe * glowLift * chargeScale);

        const camZ = 5.2 - easeInOutCubic(tFlip) * (legendary ? 0.75 : 0.5);
        camera.position.z = camZ;
        camera.position.x = shake * 0.8;
        camera.lookAt(0, 0, 0);

        key.intensity = 2 + tFlip * (legendary ? 3.2 : 1.4);
        rim.intensity = (legendary ? 2 : 1) + tFlip * 0.8;

        if (legendary && tFlip > 0.12 && tFlip < 0.5) {
          const shockT = (tFlip - 0.12) / 0.38;
          shockwave.scale.setScalar(0.6 + shockT * 2.8);
          shockMat.opacity = (1 - shockT) * 0.55;
        } else {
          shockMat.opacity = 0;
        }

        if (legendary && tFlip > 0.35 && !burstFired) {
          burstFired = true;
          const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < particleCount; i++) {
            const px = posAttr.getX(i);
            const py = posAttr.getY(i);
            const pz = posAttr.getZ(i);
            const dir = new THREE.Vector3(px, py, pz).normalize();
            velocities[i]!.copy(dir.multiplyScalar(0.15 + Math.random() * 0.12));
          }
        }
        pMat.opacity = 0.45 + tFlip * 0.45;
      }

      const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        const px = posAttr.getX(i);
        const py = posAttr.getY(i);
        const pz = posAttr.getZ(i);
        if (!isFlipping) {
          const target = new THREE.Vector3(0, 0, 0);
          const pull = 0.008 + (legendary ? 0.006 : 0);
          velocities[i]!.x += (target.x - px) * pull;
          velocities[i]!.y += (target.y - py) * pull;
          velocities[i]!.z += (target.z - pz) * pull;
        }
        velocities[i]!.multiplyScalar(isFlipping ? 0.96 : 0.9);
        posAttr.setXYZ(i, px + velocities[i]!.x, py + velocities[i]!.y, pz + velocities[i]!.z);
      }
      posAttr.needsUpdate = true;

      if (mode === 'single') {
        const mesh = cards[0]!;
        const rotY =
          isFlipping && flipElapsed >= flipPhaseStart ? easeInOutCubic(tFlip) * Math.PI : 0;
        mesh.rotation.y = rotY;
        mesh.position.z =
          isFlipping && flipElapsed >= flipPhaseStart
            ? Math.sin(tFlip * Math.PI) * (legendary ? 0.48 : 0.32)
            : legendary && preFlip
              ? tCharge * 0.12
              : 0;
      } else if (isFlipping) {
        const stackEase = easeOutBack(tSpread);
        cards.forEach((mesh, i) => {
          if (i > 0) mesh.visible = tSpread > 0.08;
          mesh.scale.setScalar(THREE.MathUtils.lerp(1, 0.42, Math.min(1, tSpread * 1.1)));
          const home = homePositions[i]!;
          const from = new THREE.Vector3(0, 0, -i * 0.015);
          mesh.position.lerpVectors(from, home, stackEase);
          mesh.rotation.z = THREE.MathUtils.lerp(initialRotZ[i] ?? 0, 0, stackEase);
          const flip = preFlip ? 0 : easeInOutCubic(tFlip);
          mesh.rotation.y = flip * Math.PI;
          mesh.position.z = home.z + Math.sin(flip * Math.PI) * (legendary ? 0.28 : 0.2);
        });
      }

      renderer.render(scene, camera);

      if (isFlipping && flipElapsed >= flipPhaseStart + flipMs + 60) {
        finish();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      backTex.dispose();
      frontTex.dispose();
      shockGeo.dispose();
      shockMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      cards.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material[]).forEach((mat) => mat.dispose());
      });
    };
  }, [active, mode, legendary, timing.chargeMs, timing.flipMs, timing.spreadMs]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className={cn('pointer-events-none absolute inset-0 z-[8] h-full w-full', className)}
      aria-hidden
    />
  );
}
