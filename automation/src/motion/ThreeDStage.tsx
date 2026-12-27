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
 * Seeded 3D particle field floating organically in space using a soft radial bokeh texture
 * (no blocky square WebGL point sprites).
 */
const ParticleField3D: React.FC<{
  count?: number;
  spread?: number;
  color: string;
  frame: number;
  seedOffset?: number;
}> = ({ count = 220, spread = 18, color, frame, seedOffset = 1 }) => {
  const { positions, spriteMap } = useMemo(() => {
    const arr = new Float32Array(count * 3);
    let s = 1337 + seedOffset * 97;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rand() - 0.5) * spread * 1.4;
      arr[i * 3 + 1] = (rand() - 0.28) * spread * 0.85;
      arr[i * 3 + 2] = (rand() - 0.5) * spread;
    }

    let tex: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const size = 64;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.28, "rgba(255,255,255,0.85)");
        g.addColorStop(0.6, "rgba(255,255,255,0.22)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
        tex = new THREE.CanvasTexture(canvas);
      }
    }
    return { positions: arr, spriteMap: tex };
  }, [count, spread, seedOffset]);

  return (
    <points rotation={[0, frame * 0.0018, 0]}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        color={color}
        map={spriteMap ?? undefined}
        size={0.16}
        transparent
        opacity={0.78}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

/**
 * 1. Real 3D Data Towers + Glowing 3D Spline Tube Scene (for `motion-chart` & `motion-split-compare`)
 */
const DataTowersSceneContent: React.FC<{
  points: ChartTowerPoint[];
  accentColor: string;
  frame: number;
  fps: number;
  durationInFrames: number;
}> = ({ points, accentColor, frame, fps, durationInFrames }) => {
  const safePts = points.length >= 2 ? points.slice(0, 6) : [
    { label: "Q1", value: 22 },
    { label: "Q2", value: 46 },
    { label: "Q3", value: 71 },
    { label: "Q4", value: 98 },
  ];
  const maxVal = Math.max(1, ...safePts.map((p) => Number(p.value) || 0));
  const spacing = safePts.length <= 4 ? 2.15 : 1.65;
  const startX = -((safePts.length - 1) * spacing) / 2;

  const towerData = safePts.map((p, idx) => {
    const targetH = 0.6 + (Math.max(0.08, Number(p.value) || 0) / maxVal) * 3.3;
    const grow = spring({
      frame: Math.max(0, frame - idx * 6),
      fps,
      config: { damping: 16, stiffness: 95 },
    });
    const h = Math.max(0.12, targetH * grow);
    return { x: startX + idx * spacing, h, targetH, grow, idx };
  });

  const { fullTubeGeo, beaconPos } = useMemo(() => {
    const curvePts = safePts.map((p, idx) => {
      const targetH = 0.6 + (Math.max(0.08, Number(p.value) || 0) / maxVal) * 3.3;
      return new THREE.Vector3(startX + idx * spacing, targetH + 0.56, 0.25);
    });
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const tube = new THREE.TubeGeometry(curve, 72, 0.068, 14, false);
    const progress = interpolate(frame, [6, Math.max(48, Math.min(84, durationInFrames - 18))], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
    const pt = curve.getPointAt(Math.min(1, Math.max(0, progress)));
    return { fullTubeGeo: tube, beaconPos: [pt.x, pt.y, pt.z] as [number, number, number] };
  }, [safePts, maxVal, startX, spacing, frame, durationInFrames]);

  const camP = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const camAngle = -0.46 + camP * 0.84;
  const camRadius = 12.6 - camP * 1.1;
  const camX = Math.sin(camAngle) * camRadius;
  const camZ = Math.cos(camAngle) * camRadius;
  const camY = 3.6 + Math.sin(camP * Math.PI) * 0.45;

  return (
    <>
      <color attach="background" args={["#040812"]} />
      <fog attach="fog" args={["#040812", 12, 32]} />
      <DeterministicCamera position={[camX, camY, camZ]} lookAt={[0, 1.85, 0]} />

      {/* Dramatic Three-Point PBR Studio Lighting */}
      <ambientLight intensity={0.48} color="#93B4E2" />
      <directionalLight position={[6, 12, 8]} intensity={1.9} color="#FFFFFF" />
      <directionalLight position={[-6, 8, -7]} intensity={1.2} color="#60A5FA" />
      <pointLight position={[-6, 6, 4]} intensity={48} distance={24} color="#38BDF8" />
      <pointLight position={[6, 5, 3]} intensity={52} distance={24} color={accentColor} />
      <pointLight position={[0, 7, -5]} intensity={38} distance={20} color="#818CF8" />

      {/* Dark Reflective Obsidian Studio Floor + Subtle Architectural Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[48, 48]} />
        <meshStandardMaterial color="#060B17" roughness={0.28} metalness={0.82} />
      </mesh>
      <gridHelper args={[32, 32, "#1E3A5F", "#0D1A2D"]} position={[0, 0.02, 0]} />

      {/* Spring-Rising 3D Metallic/Glass Data Towers */}
      {towerData.map((t) => {
        const isLast = t.idx === towerData.length - 1;
        return (
          <group key={t.idx} position={[t.x, 0, 0]}>
            {/* Pedestal base */}
            <mesh position={[0, 0.06, 0]}>
              <boxGeometry args={[1.18, 0.12, 1.18]} />
              <meshStandardMaterial color="#132238" roughness={0.26} metalness={0.65} />
            </mesh>
            {/* Main glossy glass/anodized tower body */}
            <mesh position={[0, t.h / 2 + 0.12, 0]}>
              <boxGeometry args={[0.92, t.h, 0.92]} />
              <meshPhysicalMaterial
                color={isLast ? accentColor : "#1E3A5F"}
                emissive={isLast ? accentColor : "#0EA5E9"}
                emissiveIntensity={isLast ? 0.34 : 0.18}
                roughness={0.18}
                metalness={0.55}
                clearcoat={1}
                clearcoatRoughness={0.1}
              />
            </mesh>
            {/* Subtle vertical neon edge accent on front face */}
            <mesh position={[0, t.h / 2 + 0.12, 0.468]}>
              <boxGeometry args={[0.045, Math.max(0.08, t.h - 0.18), 0.02]} />
              <meshStandardMaterial
                color="#FFFFFF"
                emissive={isLast ? accentColor : "#38BDF8"}
                emissiveIntensity={1.55}
              />
            </mesh>
            {/* Flush glowing crown trim */}
            <mesh position={[0, t.h + 0.145, 0]}>
              <boxGeometry args={[0.96, 0.055, 0.96]} />
              <meshStandardMaterial
                color="#FFFFFF"
                emissive={isLast ? accentColor : "#38BDF8"}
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
          emissiveIntensity={1.3}
          roughness={0.15}
          metalness={0.4}
          transparent
          opacity={0.92}
        />
      </mesh>

      {/* Moving Glowing 3D Orb Beacon */}
      <group position={beaconPos}>
        <mesh>
          <sphereGeometry args={[0.2, 24, 24]} />
          <meshStandardMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={2.2} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.38, 24, 24]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={1.4}
            transparent
            opacity={0.32}
          />
        </mesh>
        <pointLight intensity={18} distance={8} color={accentColor} />
      </group>

      <ParticleField3D count={180} spread={20} color="#7DD3FC" frame={frame} seedOffset={2} />
    </>
  );
};

export const ThreeDDataTowersBackdrop: React.FC<{
  points?: ChartTowerPoint[];
  accentColor?: string;
}> = ({ points = [], accentColor = "#FACC15" }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 40, near: 0.1, far: 100, position: [-5, 4, 11] }}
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
 * 2. Real 3D Spinning Holographic Globe + Curved 3D Geodesic Arcs (`motion-map-network`)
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
      <color attach="background" args={["#03060E"]} />
      <fog attach="fog" args={["#03060E", 10, 26]} />
      <DeterministicCamera position={[1.4, camY, camZ]} lookAt={[0.5, 0.05, 0]} />

      <ambientLight intensity={0.4} color="#60A5FA" />
      <directionalLight position={[7, 6, 8]} intensity={1.9} color="#FFFFFF" />
      <pointLight position={[-6, -2, 5]} intensity={52} distance={24} color="#22D3EE" />
      <pointLight position={[5, 4, -4]} intensity={42} distance={22} color={accentColor} />

      <group position={[0.9, 0.05, 0]} rotation={[0.18, globeRotY, 0.08]}>
        {/* Glossy Dark Metallic Core Globe */}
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

        {/* Glowing Wireframe Geodesic Shell */}
        <mesh>
          <icosahedronGeometry args={[radius + 0.04, 3]} />
          <meshBasicMaterial color="#38BDF8" wireframe transparent opacity={0.26} />
        </mesh>

        {/* Atmospheric Rim Glow Shell */}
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

        {/* Surface Glowing Pins */}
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

        {/* 3D Curved Network Arcs & Travelling Signal Beacons */}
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

      {/* Orbiting Metallic Equatorial Telemetry Rings */}
      <mesh position={[0.9, 0.05, 0]} rotation={[Math.PI * 0.44, frame * 0.004, 0.2]}>
        <torusGeometry args={[3.55, 0.025, 16, 96]} />
        <meshStandardMaterial color="#38BDF8" emissive="#38BDF8" emissiveIntensity={0.85} metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0.9, 0.05, 0]} rotation={[Math.PI * 0.34, -frame * 0.005, -0.3]}>
        <torusGeometry args={[3.95, 0.018, 12, 96]} />
        <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.8} transparent opacity={0.65} />
      </mesh>

      <ParticleField3D count={260} spread={22} color="#E0F2FE" frame={frame} seedOffset={7} />
    </>
  );
};

export const ThreeDGlobeBackdrop: React.FC<{
  accentColor?: string;
  nodeCount?: number;
}> = ({ accentColor = "#FACC15", nodeCount = 4 }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 42, near: 0.1, far: 100, position: [1.4, 1.65, 9] }}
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
 * 3. Modern Apple-Keynote / Blender-Style 3D Studio Monolith Backdrop
 * Used behind 3D collage cards, press clippings, split comparisons, and explainer flows.
 */
const MonolithSceneContent: React.FC<{
  accentColor: string;
  secondaryColor: string;
  frame: number;
  durationInFrames: number;
  beatIndex: number;
}> = ({ accentColor, secondaryColor, frame, durationInFrames, beatIndex }) => {
  const p = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rotY = beatIndex * 0.8 + frame * 0.011;
  const rotX = Math.sin(frame * 0.012 + beatIndex) * 0.25;
  const camZ = 9.8 - p * 1.1;

  return (
    <>
      <color attach="background" args={["#05070E"]} />
      <fog attach="fog" args={["#05070E", 9, 26]} />
      <DeterministicCamera position={[Math.sin(p * Math.PI) * 1.1, 1.4, camZ]} lookAt={[0, 0.2, 0]} />

      <ambientLight intensity={0.48} color="#94A3B8" />
      <directionalLight position={[6, 9, 8]} intensity={2.1} color="#FFFFFF" />
      <directionalLight position={[-6, 6, -6]} intensity={1.8} color="#E0F2FE" />
      <pointLight position={[-6, 4, 5]} intensity={65} distance={26} color={secondaryColor} />
      <pointLight position={[6, -1, 4]} intensity={68} distance={26} color={accentColor} />

      {/* Central Sculptural 3D Glass & Chrome Torus Knot */}
      <group position={[beatIndex % 2 === 0 ? 3.1 : -3.1, 0.4, -2.2]} rotation={[rotX, rotY, frame * 0.006]}>
        <mesh>
          <torusKnotGeometry args={[1.55, 0.34, 140, 28]} />
          <meshPhysicalMaterial
            color="#172033"
            emissive={accentColor}
            emissiveIntensity={0.34}
            roughness={0.16}
            metalness={0.55}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </mesh>
        {/* Inner glowing wireframe shell */}
        <mesh scale={1.06}>
          <torusKnotGeometry args={[1.55, 0.36, 64, 12]} />
          <meshBasicMaterial color={accentColor} wireframe transparent opacity={0.18} />
        </mesh>
      </group>

      {/* Secondary floating chrome halo rings */}
      <mesh position={[beatIndex % 2 === 0 ? -3.4 : 3.4, 1.2, -3.5]} rotation={[0.9 + frame * 0.008, frame * 0.01, 0.4]}>
        <torusGeometry args={[1.4, 0.06, 20, 72]} />
        <meshStandardMaterial color={secondaryColor} emissive={secondaryColor} emissiveIntensity={0.9} metalness={0.95} roughness={0.12} />
      </mesh>
      <mesh position={[0, -1.8, -1.2]} rotation={[-Math.PI / 2, 0, frame * 0.005]}>
        <torusGeometry args={[4.2, 0.03, 16, 96]} />
        <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.7} transparent opacity={0.45} />
      </mesh>

      {/* Reflective obsidian floor plane + subtle grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.6, 0]}>
        <planeGeometry args={[44, 44]} />
        <meshStandardMaterial color="#050811" roughness={0.24} metalness={0.86} />
      </mesh>
      <gridHelper args={[32, 32, "#1E293B", "#0C1423"]} position={[0, -2.58, 0]} />

      <ParticleField3D count={180} spread={18} color={secondaryColor} frame={frame} seedOffset={beatIndex + 3} />
    </>
  );
};

export const ThreeDStudioMonolithBackdrop: React.FC<{
  accentColor?: string;
  secondaryColor?: string;
  beatIndex?: number;
}> = ({ accentColor = "#FACC15", secondaryColor = "#38BDF8", beatIndex = 0 }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 42, near: 0.1, far: 100, position: [0, 1.4, 9.8] }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        <MonolithSceneContent
          accentColor={accentColor}
          secondaryColor={secondaryColor}
          frame={frame}
          durationInFrames={durationInFrames}
          beatIndex={beatIndex}
        />
      </ThreeCanvas>
    </div>
  );
};

/**
 * 4. Vertical & Landscape 3D Hero Sculpture Backdrop for Shorts / Motivation / Wisdom
 * Gives `animated-story` and `kinetic-minimal` Shorts genuine Blender/Cinema4D PBR 3D depth.
 */
const ShortStudioSceneContent: React.FC<{
  mode: "animated-story" | "kinetic-minimal";
  accentColor: string;
  frame: number;
  durationInFrames: number;
  isVertical: boolean;
}> = ({ mode, accentColor, frame, durationInFrames, isVertical }) => {
  const rotY = frame * 0.014;
  const rotX = Math.sin(frame * 0.012) * 0.28;
  const p = interpolate(frame, [0, Math.max(60, durationInFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const isMinimal = mode === "kinetic-minimal";
  const heroY = isVertical ? 1.5 : 0.2;
  const heroX = isVertical ? 0 : 2.2;
  const primaryGlow = isMinimal ? "#F59E0B" : accentColor;
  const secondaryGlow = isMinimal ? "#FDE68A" : "#38BDF8";

  return (
    <>
      <color attach="background" args={[isMinimal ? "#070609" : "#040814"]} />
      <fog attach="fog" args={[isMinimal ? "#070609" : "#040814", 8, 25]} />
      <DeterministicCamera
        position={[Math.sin(p * Math.PI * 1.4) * 1.0, isVertical ? 0.45 : 0.8, isVertical ? 12.8 : 9.2]}
        lookAt={[0, isVertical ? 0.55 : 0.1, 0]}
      />

      <ambientLight intensity={0.55} color="#CBD5E1" />
      <directionalLight position={[5, 8, 8]} intensity={2.2} color="#FFFFFF" />
      <directionalLight position={[-6, 7, -6]} intensity={2.0} color="#E0F2FE" />
      <pointLight position={[-5, 5, 5]} intensity={78} distance={28} color={primaryGlow} />
      <pointLight position={[5, -2, 5]} intensity={68} distance={26} color={secondaryGlow} />
      <pointLight position={[0, 4, -5]} intensity={55} distance={22} color="#FFFFFF" />

      {/* Center hero 3D sculpture */}
      <group
        position={[heroX, heroY, -1.6]}
        rotation={[rotX, rotY, frame * 0.006]}
        scale={isVertical ? 0.7 : 0.92}
      >
        {isMinimal ? (
          <>
            {/* Dual interlocking chrome & gold rings + floating faceted crystal core */}
            <mesh rotation={[0.5, 0.2, 0]}>
              <torusGeometry args={[2.15, 0.095, 28, 128]} />
              <meshPhysicalMaterial
                color="#FEF08A"
                emissive="#F59E0B"
                emissiveIntensity={0.62}
                metalness={0.58}
                roughness={0.16}
                clearcoat={1}
              />
            </mesh>
            <mesh rotation={[-0.7, 0.9, 0.3]}>
              <torusGeometry args={[1.65, 0.065, 24, 128]} />
              <meshPhysicalMaterial
                color="#F8FAFC"
                emissive="#38BDF8"
                emissiveIntensity={0.35}
                metalness={0.62}
                roughness={0.14}
                clearcoat={1}
              />
            </mesh>
            <mesh>
              <octahedronGeometry args={[0.88, 0]} />
              <meshPhysicalMaterial
                color="#1E293B"
                emissive="#F59E0B"
                emissiveIntensity={0.55}
                metalness={0.55}
                roughness={0.12}
                clearcoat={1}
              />
            </mesh>
          </>
        ) : (
          <>
            {/* Sculptural glowing obsidian-chrome TorusKnot + outer halo ring */}
            <mesh>
              <torusKnotGeometry args={[1.5, 0.32, 160, 32]} />
              <meshPhysicalMaterial
                color="#172033"
                emissive={primaryGlow}
                emissiveIntensity={0.44}
                metalness={0.52}
                roughness={0.16}
                clearcoat={1}
                clearcoatRoughness={0.07}
              />
            </mesh>
            <mesh scale={1.08}>
              <torusKnotGeometry args={[1.5, 0.32, 72, 12]} />
              <meshBasicMaterial color={secondaryGlow} wireframe transparent opacity={0.26} />
            </mesh>
            <mesh rotation={[Math.PI * 0.42, 0, frame * 0.008]}>
              <torusGeometry args={[2.55, 0.036, 18, 120]} />
              <meshStandardMaterial color="#FEF08A" emissive={primaryGlow} emissiveIntensity={1.55} />
            </mesh>
          </>
        )}
      </group>

      {/* Reflective dark ground grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.4, 0]}>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#05070E" roughness={0.25} metalness={0.85} />
      </mesh>
      <gridHelper args={[28, 28, isMinimal ? "#4B3A1E" : "#1E3A5F", "#0D1524"]} position={[0, -3.38, 0]} />

      <ParticleField3D count={220} spread={18} color={secondaryGlow} frame={frame} seedOffset={11} />
    </>
  );
};

export const ThreeDShortStudioBackdrop: React.FC<{
  mode: "animated-story" | "kinetic-minimal";
  accentColor?: string;
}> = ({ mode, accentColor = "#FACC15" }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const isVertical = height > width;
  return (
    <div style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ fov: 44, near: 0.1, far: 100, position: [0, 0.6, isVertical ? 10.2 : 8.6] }}
        gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      >
        <ShortStudioSceneContent
          mode={mode}
          accentColor={accentColor}
          frame={frame}
          durationInFrames={durationInFrames}
          isVertical={isVertical}
        />
      </ThreeCanvas>
    </div>
  );
};
