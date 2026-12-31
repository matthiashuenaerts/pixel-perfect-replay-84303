import { Suspense, useMemo, useState } from "react";
import { Canvas, useLoader } from "@react-three/fiber";
import { Bounds, Center, OrbitControls } from "@react-three/drei";
import { Box3, MeshPhysicalMaterial, Vector3 } from "three";
import { ColladaLoader } from "three/examples/jsm/loaders/ColladaLoader.js";
import { tr } from "@/lib/i18n";

function HingeModel({ url, finish }: { url: string; finish: "onyx" | "nickel" }) {
  const dae: any = useLoader(ColladaLoader as any, url);
  const obj = useMemo(() => {
    const root = dae?.scene?.clone(true);
    if (!root) return null;
    root.rotation.x = -Math.PI / 2;
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    const center = new Vector3(); box.getCenter(center);
    root.position.sub(center);
    const size = new Vector3(); box.getSize(size);
    const max = Math.max(size.x, size.y, size.z) || 1;
    root.scale.setScalar(0.09 / max);
    root.updateMatrixWorld(true);
    const box2 = new Box3().setFromObject(root);
    const c2 = new Vector3(); box2.getCenter(c2);
    root.position.sub(c2);
    root.traverse((n: any) => {
      if (n.isMesh) {
        n.castShadow = true; n.receiveShadow = true;
        const src = Array.isArray(n.material) ? n.material[0] : n.material;
        const mat = (src?.clone?.() ?? new MeshPhysicalMaterial());
        if (mat.color) mat.color.set(finish === "nickel" ? "#c9ced3" : "#2a2d31");
        mat.metalness = finish === "nickel" ? 0.82 : 0.35;
        mat.roughness = finish === "nickel" ? 0.24 : 0.38;
        mat.needsUpdate = true;
        n.material = mat;
      }
    });
    return root;
  }, [dae, finish]);
  if (!obj) return null;
  return <primitive object={obj} />;
}

function Fallback({ finish }: { finish: "onyx" | "nickel" }) {
  const color = finish === "nickel" ? "#c9ced3" : "#2a2d31";
  return <mesh><boxGeometry args={[0.05,0.05,0.05]} /><meshPhysicalMaterial color={color} metalness={finish === "nickel" ? 0.85 : 0.45} roughness={0.3} /></mesh>;
}

export function HingePreview({ finish = "onyx", model = "71B3550" }: { finish?: "onyx" | "nickel"; model?: "71B3550" | "71B7550" }) {
  const [showPanels, setShowPanels] = useState(true);
  const [openDeg, setOpenDeg] = useState(35);
  const url = model === "71B7550" ? "/hinges/71B7550.dae" : "/hinges/71B3550.dae";
  const open = (openDeg * Math.PI) / 180;
  const sideX = -0.045;
  const doorThickness = 0.018;
  const doorW = 0.18;
  const pivotX = sideX + 0.009 + 0.002;
  const pivotZ = 0.035;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={showPanels} onChange={(e)=>setShowPanels(e.target.checked)} />
          {tr("Show door & cabinet panel")}
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground min-w-[180px]">
          <span>{tr("Open/close")}</span>
          <input type="range" min={0} max={110} value={openDeg} onChange={(e)=>setOpenDeg(Number(e.target.value))} className="w-28" />
          <span className="w-8 text-right font-mono">{openDeg}°</span>
        </label>
      </div>
      <div className="h-64 w-full overflow-hidden rounded-lg border border-border bg-gradient-to-b from-muted/10 to-muted/30">
        <Canvas camera={{ position: [0.22, 0.14, 0.22], fov: 32 }} shadows>
          <ambientLight intensity={0.9} />
          <directionalLight position={[2,3,2]} intensity={1.6} castShadow />
          <directionalLight position={[-2,1,-1]} intensity={0.7} />
          <directionalLight position={[0,2,-2]} intensity={0.4} />
          <Suspense fallback={<Fallback finish={finish} />}>
            <Bounds fit clip observe margin={1.2}>
              <group>
                {showPanels && (
                  <>
                    <mesh position={[sideX, 0, 0]} castShadow receiveShadow>
                      <boxGeometry args={[0.018, 0.28, 0.30]} />
                      <meshPhysicalMaterial color="#d9d3c8" roughness={0.75} metalness={0.02} />
                    </mesh>
                    <mesh position={[sideX + 0.08, 0.131, 0]} castShadow receiveShadow>
                      <boxGeometry args={[0.16, 0.018, 0.30]} />
                      <meshPhysicalMaterial color="#d9d3c8" roughness={0.78} metalness={0.02} />
                    </mesh>
                  </>
                )}
                <group position={[pivotX, 0, pivotZ]} rotation={[0, -open, 0]}>
                  {showPanels && (
                    <mesh position={[doorW / 2, 0, doorThickness / 2]} castShadow receiveShadow>
                      <boxGeometry args={[doorW, 0.28, doorThickness]} />
                      <meshPhysicalMaterial color="#ece7de" roughness={0.62} metalness={0.03} />
                    </mesh>
                  )}
                  <group position={[0.012, 0, -0.002]} rotation={[0, Math.PI, 0]}>
                    <HingeModel url={url} finish={finish} />
                  </group>
                </group>
                {showPanels && (
                  <mesh position={[sideX + 0.011, 0, pivotZ - 0.02]} castShadow receiveShadow>
                    <boxGeometry args={[0.004, 0.06, 0.04]} />
                    <meshPhysicalMaterial color={finish === "nickel" ? "#c9ced3" : "#2a2d31"} metalness={finish === "nickel" ? 0.8 : 0.45} roughness={0.3} />
                  </mesh>
                )}
              </group>
            </Bounds>
          </Suspense>
          <OrbitControls makeDefault enablePan enableZoom minDistance={0.08} maxDistance={2} />
        </Canvas>
      </div>
      <p className="text-[11px] text-muted-foreground">{tr("Simulation: door rotates around hinge pivot (0–110°). Panels are a simple mounting context.")}</p>
    </div>
  );
}
