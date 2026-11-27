'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Interactive NOXES topographic terrain & orbital trajectory canvas.
 * Follows the approved Echo Terrain + Worlds in Motion visual grammar
 * (Deep Ink void, Chalk wireframe ridges, Vermilion trajectory & peaks).
 */
export default function HeroTerrainCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 3.3, 7.6);
    camera.lookAt(0, 0.15, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // 1. Procedural Echo Terrain Wireframe Mesh
    const segments = 56;
    const terrainGeo = new THREE.PlaneGeometry(8.6, 6.2, segments, segments);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const baseY = new Float32Array(posAttr.count);
    const colors = new Float32Array(posAttr.count * 3);

    const chalk = new THREE.Color('#E2DCCE');
    const slate = new THREE.Color('#414548');
    const vermilion = new THREE.Color('#E83708');
    const tmpColor = new THREE.Color();

    const sampleHeight = (x: number, z: number, t: number) => {
      const ridgeA = Math.sin(x * 0.85 + t * 0.45) * Math.cos(z * 0.9 - t * 0.3) * 0.65;
      const ridgeB = Math.sin(x * 1.75 - z * 1.2 + t * 0.6) * 0.28;
      const falloff = Math.exp(-(x * x * 0.08 + z * z * 0.12));
      return (ridgeA + ridgeB + 0.45) * falloff;
    };

    const updateTerrain = (time: number) => {
      for (let i = 0; i < posAttr.count; i += 1) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        const y = sampleHeight(x, z, time);
        baseY[i] = y;
        posAttr.setY(i, y - 0.55);

        const norm = THREE.MathUtils.clamp((y + 0.2) / 1.15, 0, 1);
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
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    };

    updateTerrain(0);

    const terrainMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      wireframe: true,
      transparent: true,
      opacity: 0.52,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    worldGroup.add(terrainMesh);

    // 2. Orbital Trajectory Rings (inspired by 01_Website_Hero.png)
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

    const outerRing = createRing(3.65, '#B6B0A4', 0.24, 0.34, -0.18);
    const signalArc = createRing(3.15, '#E83708', 0.78, -0.22, 0.26);
    const innerRing = createRing(2.45, '#68665F', 0.3, 0.52, 0.14);
    worldGroup.add(outerRing.line, signalArc.line, innerRing.line);

    // 3. Sparse Signal Nodes above terrain
    const nodeCount = 120;
    const nodePositions = new Float32Array(nodeCount * 3);
    const nodeColors = new Float32Array(nodeCount * 3);
    for (let i = 0; i < nodeCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 1.2 + Math.random() * 3.1;
      nodePositions[i * 3] = Math.cos(angle) * dist;
      nodePositions[i * 3 + 1] = (Math.random() - 0.2) * 2.2;
      nodePositions[i * 3 + 2] = Math.sin(angle) * dist;

      const isSignal = i % 5 === 0;
      const c = isSignal ? vermilion : chalk;
      nodeColors[i * 3] = c.r;
      nodeColors[i * 3 + 1] = c.g;
      nodeColors[i * 3 + 2] = c.b;
    }
    const nodesGeo = new THREE.BufferGeometry();
    nodesGeo.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3));
    nodesGeo.setAttribute('color', new THREE.BufferAttribute(nodeColors, 3));
    const nodesMat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const nodes = new THREE.Points(nodesGeo, nodesMat);
    worldGroup.add(nodes);

    // Pointer-damped parallax
    const pointer = { targetX: 0, targetY: 0, currentX: 0, currentY: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    const onPointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    };
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);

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

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderFrame = (now: number) => {
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!reduceMotion) {
        elapsed += delta;
        updateTerrain(elapsed);
        outerRing.line.rotation.y += delta * 0.14;
        signalArc.line.rotation.y -= delta * 0.24;
        innerRing.line.rotation.y += delta * 0.18;
        nodes.rotation.y += delta * 0.06;
      }

      const damp = 1 - Math.exp(-5 * delta);
      pointer.currentX += (pointer.targetX - pointer.currentX) * damp;
      pointer.currentY += (pointer.targetY - pointer.currentY) * damp;

      worldGroup.rotation.y = pointer.currentX * 0.22;
      worldGroup.rotation.x = pointer.currentY * 0.1;

      renderer.render(scene, camera);

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    if (reduceMotion) {
      renderer.render(scene, camera);
    } else {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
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

  return <div ref={containerRef} className="h-full w-full" aria-hidden="true" />;
}
