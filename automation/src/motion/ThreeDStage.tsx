import React, { useMemo } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export type ChartTowerPoint = {
  label: string;
  value: number;
  display?: string;
};

/**
 * Deterministic camera controller driven strictly by Remotion's current frame
 * (never useFrame delta timers so renders are 100% frame-accurate and reproducible).
 */
const DeterministicCamera: React.FC<{
  position: [number, number, number];
  lookAt: [number, number, number];
}> = ({ position, lookAt }) => {
  const { camera } = useThree();
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
  return null;
};

/**
 * Soft radial bokeh sprite texture (eliminates blocky square WebGL points).
 */
function createBokehTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.26, "rgba(255,255,255,0.85)");
  g.addColorStop(0.62, "rgba(255,255,255,0.22)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Soft vertical gradient texture for MagnatesMedia volumetric light pillars.
 */
function createLightPillarTexture(topHex = "#FFD88A", midHex = "#FF9A3C"): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, topHex);
  g.addColorStop(0.35, midHex);
  g.addColorStop(0.82, "#C2591A");
  g.addColorStop(1, "rgba(18, 12, 8, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 512);

  // Subtle vertical luminous core sheen
  const h = ctx.createLinearGradient(0, 0, 128, 0);
  h.addColorStop(0, "rgba(255, 250, 230, 0.0)");
  h.addColorStop(0.45, "rgba(255, 250, 230, 0.36)");
  h.addColorStop(0.55, "rgba(255, 250, 230, 0.36)");
  h.addColorStop(1, "rgba(255, 250, 230, 0.0)");
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 128, 512);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Seeded 3D particle field floating organically in space using a soft radial bokeh texture.
 */
const ParticleField3D: React.FC<{
  count?: number;
  spread?: number;
  color: string;
  frame: number;
  seedOffset?: number;
  size?: number;
  opacity?: number;
}> = ({ count = 180, spread = 18, color, frame, seedOffset = 1, size = 0.14, opacity = 0.68 }) => {
  const { positions, spriteMap } = useMemo(() => {
    const arr = new Float32Array(count * 3);
    let s = 1337 + seedOffset * 97;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rand() - 0.5) * spread * 1.4;
      arr[i * 3 + 1] = (rand() - 0.35) * spread * 0.9;
      arr[i * 3 + 2] = (rand() - 0.5) * spread;
    }
    return { positions: arr, spriteMap: createBokehTexture() };
  }, [count, spread, seedOffset]);

  return (
    <points rotation={[0, frame * 0.0014, 0]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color={color}
        map={spriteMap ?? undefined}
        size={size}
        transparent
        opacity={opacity}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

/**
 * Crisp 3D Dot-Matrix Spatial Plane (Iman Gadzhi dark tech navy grid).
 */
const DotMatrixPlane3D: React.FC<{
  rows?: number;
  cols?: number;
  spacing?: number;
  color?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  size?: number;
  opacity?: number;
}> = ({
  rows = 30,
  cols = 42,
  spacing = 0.68,
  color = "#4C6EF5",
  position = [0, 0, -4.5],
  rotation = [0, 0, 0],
  size = 0.055,
  opacity = 0.42,
}) => {
  const { positions, spriteMap } = useMemo(() => {
    const arr = new Float32Array(rows * cols * 3);
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        arr[idx++] = (c - (cols - 1) / 2) * spacing;
        arr[idx++] = (r - (rows - 1) / 2) * spacing;
        arr[idx++] = 0;
      }
    }
    return { positions: arr, spriteMap: createBokehTexture() };
  }, [rows, cols, spacing]);

  return (
    <points position={position} rotation={rotation}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color={color}
        map={spriteMap ?? undefined}
        size={size}
        transparent
        opacity={opacity}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

/**
 * 1. Iman Gadzhi Midnight-Navy Dot-Matrix & Volumetric Light-Wave 3D Stage
 * Zero generic spinning torus knots — pure luxury dark navy spatial depth for
 * tilted 3D glass UI cards, rolling counters, and mixed-weight glowing typography.
 */
const ImanStudioSceneContent: React.FC<{
  accentColor: string;
  secondaryColor: string;
  frame: number;
  durationInFrames: number;
  isVertical: boolean;
}> = ({ accentColor, secondaryColor, frame, durationInFrames, isVertical }) => {
  const p = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const { waveGeoA, waveGeoB } = useMemo(() => {
    const curveA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12, -4.5, -5.5),
      new THREE.Vector3(-4.2, -1.2, -4.2),
      new THREE.Vector3(2.8, 2.2, -5.0),
      new THREE.Vector3(11.5, 5.2, -6.5),
    ]);
    const curveB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-11, 3.6, -6.8),
      new THREE.Vector3(-3.0, 0.8, -5.6),
      new THREE.Vector3(4.5, -2.1, -4.8),
      new THREE.Vector3(12.2, -4.4, -6.2),
    ]);
    return {
      waveGeoA: new THREE.TubeGeometry(curveA, 96, 1.35, 16, false),
      waveGeoB: new THREE.TubeGeometry(curveB, 96, 0.95, 16, false),
    };
  }, []);

  const camX = Math.sin(p * Math.PI * 1.2) * (isVertical ? 0.55 : 0.85);
  const camY = Math.cos(p * Math.PI) * 0.28;
  const camZ = (isVertical ? 10.6 : 9.4) - p * 0.85;

  return (
    <>
      <color attach="background" args={["#040814"]} />
      <fog attach="fog" args={["#040814", 6, 22]} />
      <DeterministicCamera position={[camX, camY, camZ]} lookAt={[0, 0, -2.5]} />

      <ambientLight intensity={0.45} color="#748FFC" />
      <pointLight position={[-6, 4.5, 2]} intensity={72} distance={26} color="#4F46E5" />
      <pointLight position={[6, -2.5, 1]} intensity={55} distance={24} color={secondaryColor} />
      <pointLight position={[0, 2, -2]} intensity={28} distance={18} color={accentColor} />

      {/* Crisp background spatial dot-matrix grid */}
      <DotMatrixPlane3D
        rows={isVertical ? 36 : 26}
        cols={isVertical ? 26 : 44}
        spacing={0.72}
        color="#748FFC"
        position={[Math.sin(p * Math.PI) * 0.35, 0, -4.8]}
        rotation={[0.06, -0.06, 0]}
        size={0.105}
        opacity={0.72}
      />

      {/* Tilted reflective floor dot-matrix plane for genuine 3D depth */}
      <DotMatrixPlane3D
        rows={24}
        cols={34}
        spacing={0.85}
        color="#5C7CFA"
        position={[0, -3.5, -1.8]}
        rotation={[-Math.PI / 2.08, 0, 0]}
        size={0.088}
        opacity={0.54}
      />

      {/* Sweeping volumetric dark-indigo & cobalt light wave ribbons */}
      <mesh
        geometry={waveGeoA}
        position={[0, Math.sin(frame * 0.015) * 0.32, -1.8]}
        rotation={[0, 0, -0.08 + p * 0.06]}
      >
        <meshStandardMaterial
          color="#1E3A8A"
          emissive="#6366F1"
          emissiveIntensity={0.85}
          transparent
          opacity={0.34}
          roughness={0.35}
        />
      </mesh>
      <mesh
        geometry={waveGeoB}
        position={[0, Math.cos(frame * 0.013) * 0.28, -2.6]}
        rotation={[0, 0, 0.06 - p * 0.05]}
      >
        <meshStandardMaterial
          color="#163E68"
          emissive={secondaryColor}
          emissiveIntensity={0.62}
          transparent
          opacity={0.28}
          roughness={0.35}
        />
      </mesh>

      {/* Sparse luminous floating dust particles */}
      <ParticleField3D count={130} spread={18} color="#94A3CE" frame={frame} seedOffset={17} size={0.12} opacity={0.52} />
    </>
  );
};

export const ImanStudioBackdrop3D: React.FC<{
  accentColor?: string;
  secondaryColor?: string;
}> = ({ accentColor = "#6E6BF5", secondaryColor = "#38BDF8" }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 44, near: 0.1, far: 100, position: [0, 0, isVertical ? 10.6 : 9.4] }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        <ImanStudioSceneContent
          accentColor={accentColor}
          secondaryColor={secondaryColor}
          frame={frame}
          durationInFrames={durationInFrames}
          isVertical={isVertical}
        />
      </ThreeCanvas>
    </div>
  );
};

/**
 * 2. MagnatesMedia 4-Layer Volumetric Amber Light-Pillar Parallax 3D Stage
 * Deep desaturated teal-black atmosphere with incandescent glowing amber-gold pillars
 * staggered across Z-depth + drifting foreground/midground paper/ember shards + slow Z-push camera.
 */
const MagnatesParallaxSceneContent: React.FC<{
  frame: number;
  durationInFrames: number;
  isVertical: boolean;
}> = ({ frame, durationInFrames, isVertical }) => {
  const p = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const { pillarTex, shards } = useMemo(() => {
    const tex = createLightPillarTexture("#FFE5A3", "#FF9A3C");
    const list: Array<{
      x: number;
      y: number;
      z: number;
      rx: number;
      ry: number;
      rz: number;
      w: number;
      h: number;
      warm: boolean;
      speed: number;
    }> = [];
    let s = 4242;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 42; i++) {
      list.push({
        x: (rand() - 0.5) * 14,
        y: (rand() - 0.5) * 8.5,
        z: -5.5 + rand() * 10.5,
        rx: rand() * Math.PI,
        ry: rand() * Math.PI,
        rz: rand() * Math.PI,
        w: 0.16 + rand() * 0.28,
        h: 0.1 + rand() * 0.18,
        warm: rand() > 0.35,
        speed: 0.4 + rand() * 1.1,
      });
    }
    return { pillarTex: tex, shards: list };
  }, []);

  const pillars = isVertical
    ? [
        { x: -3.2, y: -0.9, z: -6.2, w: 1.55, h: 7.4, op: 0.88 },
        { x: -1.5, y: -1.6, z: -4.2, w: 1.15, h: 5.6, op: 0.94 },
        { x: 0.2, y: -0.5, z: -7.5, w: 1.85, h: 8.4, op: 0.72 },
        { x: 1.9, y: -1.3, z: -4.6, w: 1.35, h: 6.2, op: 0.96 },
        { x: 3.4, y: -0.8, z: -5.8, w: 1.65, h: 7.6, op: 0.82 },
      ]
    : [
        { x: -6.4, y: -1.1, z: -4.8, w: 1.75, h: 6.2, op: 0.88 },
        { x: -4.0, y: -1.8, z: -3.4, w: 1.3, h: 4.8, op: 0.94 },
        { x: -1.7, y: -0.6, z: -6.8, w: 2.1, h: 7.2, op: 0.7 },
        { x: 1.1, y: -1.5, z: -5.2, w: 1.45, h: 5.8, op: 0.84 },
        { x: 3.8, y: -0.9, z: -3.8, w: 1.55, h: 6.6, op: 0.96 },
        { x: 6.6, y: -0.3, z: -5.6, w: 2.0, h: 8.2, op: 0.92 },
      ];

  const camZ = (isVertical ? 8.6 : 7.8) - p * 1.15;
  const camX = -0.35 + p * 0.75;
  const camY = 0.15 + Math.sin(p * Math.PI) * 0.25;

  return (
    <>
      <color attach="background" args={["#081416"]} />
      <fog attach="fog" args={["#081416", 5.5, 18]} />
      <DeterministicCamera position={[camX, camY, camZ]} lookAt={[0, 0.2, -3]} />

      <ambientLight intensity={0.35} color="#244B52" />
      <pointLight position={[-3.5, 2.2, -2.5]} intensity={85} distance={22} color="#FFAA4C" />
      <pointLight position={[3.8, 1.8, -2.2]} intensity={95} distance={22} color="#FFD88A" />
      <pointLight position={[0, -2, 3]} intensity={24} distance={14} color="#1E4D54" />

      {/* Tall incandescent amber volumetric light pillars (fog=false so they glow vividly!) */}
      {pillars.map((pil, idx) => {
        const rise = Math.sin(p * Math.PI * 0.8 + idx * 0.7) * 0.24;
        return (
          <group key={idx} position={[pil.x, pil.y + rise, pil.z]}>
            {/* Crisp luminous monolith face */}
            <mesh>
              <planeGeometry args={[pil.w, pil.h]} />
              <meshBasicMaterial
                map={pillarTex ?? undefined}
                color="#FFE29E"
                transparent
                opacity={pil.op}
                fog={false}
              />
            </mesh>
            {/* Soft outer bloom halo */}
            <mesh position={[0, 0, -0.08]}>
              <planeGeometry args={[pil.w * 2.1, pil.h * 1.18]} />
              <meshBasicMaterial
                color="#FF8C24"
                transparent
                opacity={0.32}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                fog={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Floating 3D drifting paper/ember shards across foreground & midground Z-planes */}
      {shards.map((sh, i) => {
        const driftY = sh.y + ((frame * 0.018 * sh.speed + i * 0.3) % 7) - 3.5;
        const rotX = sh.rx + frame * 0.025 * sh.speed;
        const rotY = sh.ry + frame * 0.018 * sh.speed;
        return (
          <mesh key={i} position={[sh.x, driftY, sh.z]} rotation={[rotX, rotY, sh.rz]}>
            <planeGeometry args={[sh.w, sh.h]} />
            <meshBasicMaterial
              color={sh.warm ? "#FFE2A8" : "#C8D3D5"}
              transparent
              opacity={sh.z > 2 ? 0.55 : 0.72}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}

      <ParticleField3D count={150} spread={16} color="#FFD88A" frame={frame} seedOffset={23} size={0.15} opacity={0.48} />
    </>
  );
};

export const MagnatesParallaxBackdrop3D: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 44, near: 0.1, far: 100, position: [0, 0.15, isVertical ? 8.6 : 7.8] }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        <MagnatesParallaxSceneContent
          frame={frame}
          durationInFrames={durationInFrames}
          isVertical={isVertical}
        />
      </ThreeCanvas>
    </div>
  );
};

/**
 * 3. Real 3D Glass Data Towers + Glowing 3D Spline Tube Scene (for `motion-chart`)
 */
const DataTowersSceneContent: React.FC<{
  points: ChartTowerPoint[];
  accentColor: string;
  frame: number;
  fps: number;
  durationInFrames: number;
}> = ({ points, accentColor, frame, fps, durationInFrames }) => {
  const safePts =
    points.length >= 2
      ? points.slice(0, 6)
      : [
          { label: "Q1", value: 22 },
          { label: "Q2", value: 46 },
          { label: "Q3", value: 71 },
          { label: "Q4", value: 98 },
        ];
  const maxVal = Math.max(1, ...safePts.map((p) => Number(p.value) || 0));
  const spacing = safePts.length <= 4 ? 2.15 : 1.68;
  const startX = -((safePts.length - 1) * spacing) / 2;

  const towerData = safePts.map((p, idx) => {
    const targetH = 0.6 + (Math.max(0.08, Number(p.value) || 0) / maxVal) * 3.25;
    const grow = spring({
      frame: Math.max(0, frame - idx * 5),
      fps,
      config: { damping: 16, stiffness: 105 },
    });
    const h = Math.max(0.12, targetH * grow);
    return { x: startX + idx * spacing, h, targetH, grow, idx };
  });

  const { fullTubeGeo, beaconPos } = useMemo(() => {
    const curvePts = safePts.map((p, idx) => {
      const targetH = 0.6 + (Math.max(0.08, Number(p.value) || 0) / maxVal) * 3.25;
      return new THREE.Vector3(startX + idx * spacing, targetH + 0.52, 0.25);
    });
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const tube = new THREE.TubeGeometry(curve, 72, 0.056, 14, false);
    const progress = interpolate(frame, [6, Math.max(48, Math.min(84, durationInFrames - 18))], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.52, 0.0, 0.22, 0.96),
    });
    const pt = curve.getPointAt(Math.min(1, Math.max(0, progress)));
    return { fullTubeGeo: tube, beaconPos: [pt.x, pt.y, pt.z] as [number, number, number] };
  }, [safePts, maxVal, startX, spacing, frame, durationInFrames]);

  const camP = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camAngle = -0.44 + camP * 0.78;
  const camRadius = 12.6 - camP * 1.1;
  const camX = Math.sin(camAngle) * camRadius;
  const camZ = Math.cos(camAngle) * camRadius;
  const camY = 3.55 + Math.sin(camP * Math.PI) * 0.4;

  return (
    <>
      <color attach="background" args={["#040814"]} />
      <fog attach="fog" args={["#040814", 12, 32]} />
      <DeterministicCamera position={[camX, camY, camZ]} lookAt={[0, 1.85, 0]} />

      <ambientLight intensity={0.48} color="#94A3CE" />
      <directionalLight position={[6, 12, 8]} intensity={1.9} color="#FFFFFF" />
      <directionalLight position={[-6, 8, -7]} intensity={1.3} color="#6E6BF5" />
      <pointLight position={[-6, 6, 4]} intensity={52} distance={24} color="#4F46E5" />
      <pointLight position={[6, 5, 3]} intensity={58} distance={24} color={accentColor} />

      {/* Midnight navy dot-matrix spatial floor */}
      <DotMatrixPlane3D
        rows={26}
        cols={34}
        spacing={0.95}
        color="#748FFC"
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        size={0.105}
        opacity={0.68}
      />

      {/* Sleek obsidian-indigo glass towers with clean flush specular top edge */}
      {towerData.map((t) => {
        const isLast = t.idx === towerData.length - 1;
        return (
          <group key={t.idx} position={[t.x, 0, 0]}>
            <mesh position={[0, t.h / 2 + 0.06, 0]}>
              <boxGeometry args={[0.92, t.h, 0.92]} />
              <meshPhysicalMaterial
                color={isLast ? accentColor : "#13224A"}
                emissive={isLast ? accentColor : "#4F46E5"}
                emissiveIntensity={isLast ? 0.34 : 0.2}
                roughness={0.16}
                metalness={0.55}
                clearcoat={1}
                clearcoatRoughness={0.08}
              />
            </mesh>
            {/* Subtle front vertical specular edge */}
            <mesh position={[0, t.h / 2 + 0.06, 0.468]}>
              <boxGeometry args={[0.036, Math.max(0.08, t.h - 0.16), 0.015]} />
              <meshStandardMaterial
                color="#FFFFFF"
                emissive={isLast ? "#FFFFFF" : "#6E6BF5"}
                emissiveIntensity={1.6}
              />
            </mesh>
            {/* Flush luminous top edge */}
            <mesh position={[0, t.h + 0.08, 0]}>
              <boxGeometry args={[0.94, 0.045, 0.94]} />
              <meshStandardMaterial
                color="#FFFFFF"
                emissive={isLast ? accentColor : "#818CF8"}
                emissiveIntensity={1.7}
                roughness={0.1}
              />
            </mesh>
          </group>
        );
      })}

      {/* Glowing 3D Spline Tube arching across peaks */}
      <mesh geometry={fullTubeGeo}>
        <meshStandardMaterial
          color={accentColor}
          emissive={accentColor}
          emissiveIntensity={1.35}
          roughness={0.15}
          metalness={0.35}
          transparent
          opacity={0.94}
        />
      </mesh>

      {/* Moving Glowing 3D Orb Beacon */}
      <group position={beaconPos}>
        <mesh>
          <sphereGeometry args={[0.18, 24, 24]} />
          <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={2.3} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.36, 24, 24]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={1.4}
            transparent
            opacity={0.3}
          />
        </mesh>
        <pointLight intensity={20} distance={8} color={accentColor} />
      </group>

      <ParticleField3D count={150} spread={20} color="#94A3CE" frame={frame} seedOffset={2} size={0.14} opacity={0.55} />
    </>
  );
};

export const ThreeDDataTowersBackdrop: React.FC<{
  points?: ChartTowerPoint[];
  accentColor?: string;
}> = ({ points = [], accentColor = "#FFAA4C" }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 40, near: 0.1, far: 100, position: [-5, 3.6, 12.6] }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        <DataTowersSceneContent
          points={points}
          accentColor={accentColor}
          frame={frame}
          fps={fps}
          durationInFrames={durationInFrames}
        />
      </ThreeCanvas>
    </div>
  );
};

/**
 * 4. Real 3D Spinning Geodesic Globe + Curved 3D Arcs (LEMMiNO / Fern atlas style)
 */
const GlobeSceneContent: React.FC<{
  accentColor: string;
  frame: number;
  durationInFrames: number;
  nodeCount: number;
}> = ({ accentColor, frame, durationInFrames, nodeCount }) => {
  const radius = 2.65;
  const globeRotY = -0.6 + frame * 0.0085;
  const camP = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camZ = 10.6 - camP * 0.9;
  const camY = 1.45 - camP * 0.25;

  const { arcs, pins } = useMemo(() => {
    const baseLatLon: Array<[number, number]> = [
      [40.7, -74.0], // New York
      [51.5, -0.1], // London
      [35.7, 139.7], // Tokyo
      [25.2, 55.3], // Dubai
      [-23.5, -46.6], // Sao Paulo
    ];
    const latLonList = baseLatLon.slice(0, Math.max(3, Math.min(5, nodeCount || 4)));

    const toVec3 = (lat: number, lon: number, r: number) => {
      const phi = (90 - lat) * (Math.PI / 180);
      const theta = (lon + 180) * (Math.PI / 180);
      return new THREE.Vector3(
        -r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
    };

    const pList = latLonList.map(([lat, lon]) => toVec3(lat, lon, radius + 0.08));
    const aList = [];
    for (let i = 1; i < pList.length; i++) {
      const a = pList[i - 1];
      const b = pList[i];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const archH = Math.max(radius + 0.85, a.distanceTo(b) * 0.72 + radius * 0.45);
      mid.normalize().multiplyScalar(archH);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      aList.push({
        geo: new THREE.TubeGeometry(curve, 52, 0.042, 10, false),
        beacon: curve.getPointAt((frame * 0.02 + i * 0.31) % 1),
      });
    }
    return { arcs: aList, pins: pList };
  }, [nodeCount, frame]);

  return (
    <>
      <color attach="background" args={["#040814"]} />
      <fog attach="fog" args={["#040814", 10, 28]} />
      <DeterministicCamera position={[1.4, camY, camZ]} lookAt={[0.5, 0.05, 0]} />

      <ambientLight intensity={0.4} color="#60A5FA" />
      <directionalLight position={[7, 6, 8]} intensity={1.9} color="#FFFFFF" />
      <pointLight position={[-6, -2, 5]} intensity={52} distance={24} color="#38BDF8" />
      <pointLight position={[5, 4, -4]} intensity={42} distance={22} color={accentColor} />

      <group position={[0.9, 0.05, 0]} rotation={[0.18, globeRotY, 0.08]}>
        <mesh>
          <sphereGeometry args={[radius, 48, 48]} />
          <meshPhysicalMaterial
            color="#071528"
            roughness={0.32}
            metalness={0.85}
            clearcoat={0.9}
            clearcoatRoughness={0.2}
          />
        </mesh>

        <mesh>
          <icosahedronGeometry args={[radius + 0.04, 3]} />
          <meshBasicMaterial color="#38BDF8" wireframe transparent opacity={0.26} />
        </mesh>

        <mesh>
          <sphereGeometry args={[radius + 0.24, 36, 36]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#0EA5E9"
            emissiveIntensity={0.65}
            transparent
            opacity={0.1}
            side={THREE.BackSide}
          />
        </mesh>

        {pins.map((p, idx) => (
          <group key={idx} position={[p.x, p.y, p.z]}>
            <mesh>
              <sphereGeometry args={[0.11, 16, 16]} />
              <meshStandardMaterial
                color="#FFFFFF"
                emissive={idx === 0 ? accentColor : "#38BDF8"}
                emissiveIntensity={2.0}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.2, 16, 16]} />
              <meshStandardMaterial
                color={idx === 0 ? accentColor : "#38BDF8"}
                emissive={idx === 0 ? accentColor : "#38BDF8"}
                emissiveIntensity={1.2}
                transparent
                opacity={0.35}
              />
            </mesh>
          </group>
        ))}

        {arcs.map((a, idx) => (
          <React.Fragment key={idx}>
            <mesh geometry={a.geo}>
              <meshStandardMaterial
                color={accentColor}
                emissive={accentColor}
                emissiveIntensity={1.45}
                transparent
                opacity={0.9}
              />
            </mesh>
            <mesh position={[a.beacon.x, a.beacon.y, a.beacon.z]}>
              <sphereGeometry args={[0.095, 14, 14]} />
              <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={2.4} />
            </mesh>
          </React.Fragment>
        ))}
      </group>

      <mesh position={[0.9, 0.05, 0]} rotation={[Math.PI * 0.44, frame * 0.004, 0.2]}>
        <torusGeometry args={[3.55, 0.025, 16, 96]} />
        <meshStandardMaterial color="#38BDF8" emissive="#38BDF8" emissiveIntensity={0.85} metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0.9, 0.05, 0]} rotation={[Math.PI * 0.34, -frame * 0.005, -0.3]}>
        <torusGeometry args={[3.95, 0.018, 12, 96]} />
        <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.8} transparent opacity={0.65} />
      </mesh>

      <ParticleField3D count={220} spread={22} color="#E0F2FE" frame={frame} seedOffset={7} size={0.14} opacity={0.6} />
    </>
  );
};

export const ThreeDGlobeBackdrop: React.FC<{
  accentColor?: string;
  nodeCount?: number;
}> = ({ accentColor = "#FFAA4C", nodeCount = 4 }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 42, near: 0.1, far: 100, position: [1.4, 1.45, 10.6] }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        <GlobeSceneContent
          accentColor={accentColor}
          frame={frame}
          durationInFrames={durationInFrames}
          nodeCount={nodeCount}
        />
      </ThreeCanvas>
    </div>
  );
};

/**
 * Backward-compatible aliases (routed directly to the upgraded Iman Gadzhi & MagnatesMedia 3D stages).
 */
export const ThreeDStudioMonolithBackdrop: React.FC<{
  accentColor?: string;
  secondaryColor?: string;
  beatIndex?: number;
}> = ({ accentColor = "#6E6BF5", secondaryColor = "#38BDF8" }) => (
  <ImanStudioBackdrop3D accentColor={accentColor} secondaryColor={secondaryColor} />
);

export const ThreeDShortStudioBackdrop: React.FC<{
  mode: "animated-story" | "kinetic-minimal";
  accentColor?: string;
}> = ({ mode, accentColor = "#6E6BF5" }) =>
  mode === "kinetic-minimal" ? (
    <ImanStudioBackdrop3D accentColor={accentColor} secondaryColor="#818CF8" />
  ) : (
    <MagnatesParallaxBackdrop3D />
  );
