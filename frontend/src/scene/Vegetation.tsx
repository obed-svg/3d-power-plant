import { Instance, Instances } from "@react-three/drei";
import { useMemo } from "react";

import { fixedEquipmentOrigin } from "./layoutMath";
import type { SceneBounds } from "./ControlsSwitcher";

/**
 * Vegetación de ambiente: matas de pasto por todo el predio y árboles en los
 * alrededores del proyecto (nunca dentro del arreglo ni sobre el clúster de
 * equipos). Todo instanciado (3 draw calls para árboles + 1 para matas) y
 * con RNG determinista: la misma "finca" en cada carga.
 */

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface VegetationProps {
  bounds: SceneBounds;
  rows: number;
  cols: number;
}

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  shade: string;
}

interface TuftSpec {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  shade: string;
}

const TREE_GREENS = ["#2f6b3a", "#3a7a44", "#356e3e", "#447d4a"];
const TUFT_GREENS = ["#4c8a55", "#569659", "#48804f", "#5da061"];

export function Vegetation({ bounds, rows, cols }: VegetationProps) {
  const { trees, tufts } = useMemo(() => {
    const rand = mulberry32(20260711);
    // Los árboles guardan un anillo despejado amplio alrededor del proyecto.
    const treeClearX = bounds.halfX + 45;
    const treeClearZ = bounds.halfZ + 45;
    const cluster = fixedEquipmentOrigin(rows, cols);
    const outer = Math.max(treeClearX, treeClearZ) + 90;

    const treeList: TreeSpec[] = [];
    let guard = 0;
    while (treeList.length < 70 && guard++ < 1200) {
      const x = (rand() * 2 - 1) * outer;
      const z = (rand() * 2 - 1) * outer;
      const insideClearing = Math.abs(x) < treeClearX && Math.abs(z) < treeClearZ;
      const nearCluster = Math.hypot(x - cluster.x - 5, z - cluster.z) < 26;
      const tooFar = Math.hypot(x, z) > outer;
      if (insideClearing || nearCluster || tooFar) {
        continue;
      }
      treeList.push({
        x,
        z,
        scale: 0.8 + rand() * 1.5,
        rotation: rand() * Math.PI * 2,
        shade: TREE_GREENS[Math.floor(rand() * TREE_GREENS.length)],
      });
    }

    const tuftList: TuftSpec[] = [];
    for (let i = 0; i < 1400; i++) {
      const x = (rand() * 2 - 1) * (outer * 0.9);
      const z = (rand() * 2 - 1) * (outer * 0.9);
      tuftList.push({
        x,
        z,
        scale: 0.6 + rand() * 1.2,
        rotation: rand() * Math.PI,
        shade: TUFT_GREENS[Math.floor(rand() * TUFT_GREENS.length)],
      });
    }

    return { trees: treeList, tufts: tuftList };
  }, [bounds, rows, cols]);

  return (
    <group>
      {/* Troncos */}
      <Instances castShadow limit={trees.length}>
        <cylinderGeometry args={[0.22, 0.34, 2.4, 6]} />
        <meshStandardMaterial color="#6d4c33" roughness={0.9} />
        {trees.map((tree, index) => (
          <Instance
            key={`trunk-${index}`}
            position={[tree.x, 1.2 * tree.scale, tree.z]}
            scale={tree.scale}
            rotation={[0, tree.rotation, 0]}
          />
        ))}
      </Instances>
      {/* Copa baja */}
      <Instances castShadow limit={trees.length}>
        <coneGeometry args={[2.3, 3.2, 7]} />
        <meshStandardMaterial roughness={0.85} />
        {trees.map((tree, index) => (
          <Instance
            key={`f1-${index}`}
            position={[tree.x, (2.4 + 1.3) * tree.scale, tree.z]}
            scale={tree.scale}
            rotation={[0, tree.rotation, 0]}
            color={tree.shade}
          />
        ))}
      </Instances>
      {/* Copa alta */}
      <Instances castShadow limit={trees.length}>
        <coneGeometry args={[1.6, 2.4, 7]} />
        <meshStandardMaterial roughness={0.85} />
        {trees.map((tree, index) => (
          <Instance
            key={`f2-${index}`}
            position={[tree.x, (2.4 + 3.1) * tree.scale, tree.z]}
            scale={tree.scale}
            rotation={[0, tree.rotation + 0.5, 0]}
            color={tree.shade}
          />
        ))}
      </Instances>
      {/* Matas de pasto */}
      <Instances limit={tufts.length}>
        <coneGeometry args={[0.16, 0.5, 5]} />
        <meshStandardMaterial roughness={1} />
        {tufts.map((tuft, index) => (
          <Instance
            key={`tuft-${index}`}
            position={[tuft.x, 0.22 * tuft.scale, tuft.z]}
            scale={tuft.scale}
            rotation={[0, tuft.rotation, 0]}
            color={tuft.shade}
          />
        ))}
      </Instances>
    </group>
  );
}
