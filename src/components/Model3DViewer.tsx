import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Model3DElement, Model3DKind } from '../types/board';

interface Model3DViewerProps {
  element: Model3DElement;
  onUpdate: (patch: Partial<Model3DElement>) => void;
  interactive: boolean;
}

const MODEL_OPTIONS: { kind: Model3DKind; label: string }[] = [
  { kind: 'conic-sections', label: 'Conic Sections' },
  { kind: 'tetrahedron', label: 'Tetrahedron' },
  { kind: 'cube', label: 'Cube' },
  { kind: 'octahedron', label: 'Octahedron' },
  { kind: 'dodecahedron', label: 'Dodecahedron' },
  { kind: 'icosahedron', label: 'Icosahedron' },
  { kind: 'cylinder-cone-sphere', label: 'Volume Trio' },
  { kind: 'surface-wave', label: '3D Surface' },
];

export function Model3DViewer({ element, onUpdate, interactive }: Model3DViewerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [conicAngle, setConicAngle] = useState(element.conicAngle ?? 22);
  const [wireframe, setWireframe] = useState(Boolean(element.wireframe));
  const [modelKind, setModelKind] = useState<Model3DKind>(element.modelKind);

  const sceneStateRef = useRef<{
    planeMesh?: THREE.Mesh;
    subjectGroup?: THREE.Group;
    requestRender?: () => void;
    conicAngle: number;
    wireframe: boolean;
    modelKind: Model3DKind;
  }>({
    conicAngle,
    wireframe,
    modelKind,
  });

  useEffect(() => {
    setConicAngle(element.conicAngle ?? 22);
  }, [element.conicAngle]);

  useEffect(() => {
    setWireframe(Boolean(element.wireframe));
  }, [element.wireframe]);

  useEffect(() => {
    setModelKind(element.modelKind);
  }, [element.modelKind]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 200);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0F172A');
    scene.fog = new THREE.Fog('#0F172A', 10, 26);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(3.4, 2.5, 4.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-4, 2, -4);
    scene.add(rimLight);

    // Coordinate floor grid
    const grid = new THREE.GridHelper(8, 16, 0x334155, 0x1e293b);
    grid.position.y = -1.65;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.2;
    controls.maxDistance = 12;

    const subjectGroup = new THREE.Group();
    scene.add(subjectGroup);
    sceneStateRef.current.subjectGroup = subjectGroup;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    sceneStateRef.current.requestRender = requestRender;

    const disposeObjectTree = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const renderable = obj as THREE.Mesh | THREE.LineSegments;
        if (renderable.geometry) renderable.geometry.dispose();
        const mat = renderable.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    };

    const rebuildSubject = (kind: Model3DKind, wf: boolean, angleDeg: number) => {
      while (subjectGroup.children.length > 0) {
        const child = subjectGroup.children[0];
        subjectGroup.remove(child);
        disposeObjectTree(child);
      }
      sceneStateRef.current.planeMesh = undefined;

      const primaryMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.28,
        metalness: 0.15,
        wireframe: wf,
        transparent: kind === 'conic-sections',
        opacity: kind === 'conic-sections' ? 0.58 : 1,
        side: THREE.DoubleSide,
      });

      const edgeMat = new THREE.LineBasicMaterial({ color: 0xe0f2fe });

      const addSolidWithEdges = (geo: THREE.BufferGeometry, pos = [0, 0, 0], mat = primaryMat) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        subjectGroup.add(mesh);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
        edges.position.copy(mesh.position);
        subjectGroup.add(edges);
        return mesh;
      };

      if (kind === 'conic-sections') {
        // Upper and lower cones meeting at apex (0,0,0)
        const topConeGeo = new THREE.ConeGeometry(1.15, 1.55, 48, 1, true);
        const topCone = new THREE.Mesh(topConeGeo, primaryMat);
        topCone.position.y = 0.775;
        topCone.rotation.x = Math.PI;
        subjectGroup.add(topCone);

        const botConeGeo = new THREE.ConeGeometry(1.15, 1.55, 48, 1, true);
        const botCone = new THREE.Mesh(botConeGeo, primaryMat);
        botCone.position.y = -0.775;
        subjectGroup.add(botCone);

        // Central axis cylinder
        const axisGeo = new THREE.CylinderGeometry(0.02, 0.02, 3.3, 12);
        const axisMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5 });
        subjectGroup.add(new THREE.Mesh(axisGeo, axisMat));

        // Cutting plane
        const planeGeo = new THREE.PlaneGeometry(2.7, 2.7);
        const planeMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          roughness: 0.2,
          metalness: 0.1,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
        });
        const plane = new THREE.Mesh(planeGeo, planeMat);
        plane.position.y = 0.55;
        plane.rotation.x = Math.PI / 2 - THREE.MathUtils.degToRad(angleDeg);
        subjectGroup.add(plane);

        const planeEdges = new THREE.LineSegments(
          new THREE.EdgesGeometry(planeGeo),
          new THREE.LineBasicMaterial({ color: 0xfde68a }),
        );
        plane.add(planeEdges);
        sceneStateRef.current.planeMesh = plane;
      } else if (kind === 'tetrahedron') {
        addSolidWithEdges(new THREE.TetrahedronGeometry(1.35, 0));
      } else if (kind === 'cube') {
        addSolidWithEdges(new THREE.BoxGeometry(1.7, 1.7, 1.7));
      } else if (kind === 'octahedron') {
        addSolidWithEdges(new THREE.OctahedronGeometry(1.35, 0));
      } else if (kind === 'dodecahedron') {
        addSolidWithEdges(new THREE.DodecahedronGeometry(1.3, 0));
      } else if (kind === 'icosahedron') {
        addSolidWithEdges(new THREE.IcosahedronGeometry(1.3, 0));
      } else if (kind === 'cylinder-cone-sphere') {
        const mat1 = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.2, wireframe: wf });
        const mat2 = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.35, metalness: 0.15, wireframe: wf });
        const mat3 = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.3, wireframe: wf });
        addSolidWithEdges(new THREE.CylinderGeometry(0.62, 0.62, 1.3, 32), [-1.45, -0.1, 0], mat1);
        addSolidWithEdges(new THREE.ConeGeometry(0.62, 1.3, 32), [0, -0.1, 0], mat2);
        addSolidWithEdges(new THREE.SphereGeometry(0.65, 32, 24), [1.45, -0.1, 0], mat3);
      } else if (kind === 'surface-wave') {
        const seg = 36;
        const geo = new THREE.PlaneGeometry(3.2, 3.2, seg, seg);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          pos.setY(i, 0.55 * Math.sin(x * 1.9) * Math.cos(z * 1.9));
        }
        geo.computeVertexNormals();
        const surfMat = new THREE.MeshStandardMaterial({
          color: 0x0ea5e9,
          roughness: 0.3,
          metalness: 0.2,
          wireframe: wf,
          side: THREE.DoubleSide,
        });
        subjectGroup.add(new THREE.Mesh(geo, surfMat));
      }

      requestRender();
    };

    rebuildSubject(sceneStateRef.current.modelKind, sceneStateRef.current.wireframe, sceneStateRef.current.conicAngle);

    controls.addEventListener('change', requestRender);
    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Expose rebuild for prop changes
    (container as unknown as { __rebuild?: typeof rebuildSubject }).__rebuild = rebuildSubject;

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      disposeObjectTree(subjectGroup);
      scene.environment?.dispose();
      renderer.dispose();
    };
  }, []);

  // Sync conic angle, wireframe, or modelKind without tearing down WebGL
  useEffect(() => {
    sceneStateRef.current.conicAngle = conicAngle;
    sceneStateRef.current.wireframe = wireframe;
    sceneStateRef.current.modelKind = modelKind;

    const container = mountRef.current as unknown as {
      __rebuild?: (k: Model3DKind, wf: boolean, angle: number) => void;
    } | null;

    if (container?.__rebuild) {
      container.__rebuild(modelKind, wireframe, conicAngle);
    }
  }, [modelKind, wireframe, conicAngle]);

  const conicLabel =
    conicAngle < 8
      ? 'Circle'
      : conicAngle < 35
        ? 'Ellipse'
        : conicAngle < 43
          ? 'Parabola'
          : 'Hyperbola';

  return (
    <div className="w-full h-full flex flex-col rounded-xl overflow-hidden border border-slate-300 bg-slate-900">
      <div className="px-3 py-2 bg-slate-800 border-b border-slate-700 flex items-center justify-between gap-2 text-xs text-slate-100">
        <span className="font-semibold truncate">{element.title}</span>
        <div className="flex items-center gap-2 shrink-0">
          {modelKind === 'conic-sections' && (
            <span className="text-amber-300 font-mono-math">
              {conicLabel} ({conicAngle}°)
            </span>
          )}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              const next = !wireframe;
              setWireframe(next);
              onUpdate({ wireframe: next });
            }}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              wireframe ? 'bg-sky-600 text-white' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
            }`}
          >
            Wireframe
          </button>
        </div>
      </div>

      <div
        ref={mountRef}
        onPointerDown={(e) => {
          if (interactive) e.stopPropagation();
        }}
        className="flex-1 w-full min-h-[160px] relative cursor-grab active:cursor-grabbing"
      />

      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="px-3 py-2 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <select
          value={modelKind}
          onChange={(e) => {
            const next = e.target.value as Model3DKind;
            setModelKind(next);
            onUpdate({ modelKind: next });
          }}
          className="bg-slate-900 text-slate-100 border border-slate-600 rounded px-2 py-1 text-xs focus:outline-none focus:border-sky-500"
        >
          {MODEL_OPTIONS.map((opt) => (
            <option key={opt.kind} value={opt.kind}>
              {opt.label}
            </option>
          ))}
        </select>

        {modelKind === 'conic-sections' && (
          <label className="flex items-center gap-2 text-slate-200 flex-1 min-w-[140px]">
            <span className="whitespace-nowrap text-[11px]">Plane Tilt:</span>
            <input
              type="range"
              min={0}
              max={82}
              value={conicAngle}
              onChange={(e) => {
                const v = Number(e.target.value);
                setConicAngle(v);
                onUpdate({ conicAngle: v });
              }}
              className="w-full accent-amber-400"
            />
          </label>
        )}
      </div>
    </div>
  );
}
