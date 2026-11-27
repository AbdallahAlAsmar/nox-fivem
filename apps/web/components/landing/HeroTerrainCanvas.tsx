'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Interactive 3D wireframe terrain & orbital trajectory canvas.
 * Drag to orbit, hover for subtle parallax, scroll stays unlocked for page navigation.
 */
export default function HeroTerrainCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(0, 3.2, 7.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x0b0c0e, 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.minPolarAngle = 0.45;
    controls.maxPolarAngle = Math.PI / 2 - 0.12;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 0.7;
    controls.target.set(0, -0.1, 0);
    controls.update();

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // 1. Wireframe topographic terrain
    const segments = 48;
    const terrainGeo = new THREE.PlaneGeometry(8.2, 5.8, segments, segments);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const colorAttr = new THREE.BufferAttribute(colors, 3);
    terrainGeo.setAttribute('color', colorAttr);

    const chalk = new THREE.Color('#EAE6DC');
    const slate = new THREE.Color('#2E3238');
    const vermilion = new THREE.Color('#E83708');
    const tmpColor = new THREE.Color();

    const sampleHeight = (x: number, z: number, t: number) => {
      const ridgeA = Math.sin(x * 0.9 + t * 0.5) * Math.cos(z * 0.95 - t * 0.35) * 0.7;
      const ridgeB = Math.sin(x * 1.7 - z * 1.15 + t * 0.65) * 0.3;
      const falloff = Math.exp(-(x * x * 0.085 + z * z * 0.12));
      return (ridgeA + ridgeB + 0.48) * falloff;
    };

    const updateTerrain = (time: number) => {
      for (let i = 0; i < posAttr.count; i += 1) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        const y = sampleHeight(x, z, time);
        posAttr.setY(i, y - 0.5);

        const norm = THREE.MathUtils.clamp((y + 0.15) / 1.15, 0, 1);
        if (norm > 0.72) {
          tmpColor.copy(chalk).lerp(vermilion, (norm - 0.72) / 0.28);
        } else {
          tmpColor.copy(slate).lerp(chalk, norm / 0.72);
        }
        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;
      }
      posAttr.needsUpdate = true;
      colorAttr.needsUpdate = true;
    };

    updateTerrain(0);

    const terrainMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    worldGroup.add(terrainMesh);

    // 2. Orbital trajectory rings
    const createRing = (radius: number, colorHex: string, opacity: number, tiltX: number, tiltZ: number) => {
      const points: THREE.Vector3[] = [];
      const steps = 128;
      for (let i = 0; i <= steps; i += 1) {
        const theta = (i / steps) * Math.PI * 2;
        points.push(new THREE.Vector3(Math.cos(theta) * radius, 0, Math.sin(theta) * radius));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity });
      const line = new THREE.Line(geo, mat);
      line.rotation.set(tiltX, 0, tiltZ);
      return { line, geo, mat };
    };

    const outerRing = createRing(3.45, '#525760', 0.45, 0.34, -0.18);
    const signalArc = createRing(2.95, '#E83708', 0.85, -0.22, 0.26);
    const innerRing = createRing(2.3, '#3B3F46', 0.4, 0.52, 0.14);
    worldGroup.add(outerRing.line, signalArc.line, innerRing.line);

    // 3. Sparse signal nodes
    const nodeCount = 110;
    const nodePositions = new Float32Array(nodeCount * 3);
    const nodeColors = new Float32Array(nodeCount * 3);
    for (let i = 0; i < nodeCount; i += 1) {
      const angle = (i / nodeCount) * Math.PI * 2 * 3.7;
      const dist = 1.0 + ((i * 17) % 100) / 38;
      nodePositions[i * 3] = Math.cos(angle) * dist;
      nodePositions[i * 3 + 1] = (((i * 29) % 100) / 100 - 0.2) * 1.9;
      nodePositions[i * 3 + 2] = Math.sin(angle) * dist;

      const c = i % 5 === 0 ? vermilion : chalk;
      nodeColors[i * 3] = c.r;
      nodeColors[i * 3 + 1] = c.g;
      nodeColors[i * 3 + 2] = c.b;
    }
    const nodesGeo = new THREE.BufferGeometry();
    nodesGeo.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3));
    nodesGeo.setAttribute('color', new THREE.BufferAttribute(nodeColors, 3));
    const nodesMat = new THREE.PointsMaterial({
      size: 0.06,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const nodes = new THREE.Points(nodesGeo, nodesMat);
    worldGroup.add(nodes);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderFrame = (now: number) => {
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!reduceMotion) {
        elapsed += delta;
        updateTerrain(elapsed);
        outerRing.line.rotation.y += delta * 0.16;
        signalArc.line.rotation.y -= delta * 0.25;
        innerRing.line.rotation.y += delta * 0.2;
        nodes.rotation.y += delta * 0.08;
      }

      controls.update();
      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      outerRing.geo.dispose();
      outerRing.mat.dispose();
      signalArc.geo.dispose();
      signalArc.mat.dispose();
      innerRing.geo.dispose();
      innerRing.mat.dispose();
      nodesGeo.dispose();
      nodesMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0B0C0E] text-xs text-[#68665F]">
        3D preview unavailable in this browser
      </div>
    );
  }

  return <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />;
}
