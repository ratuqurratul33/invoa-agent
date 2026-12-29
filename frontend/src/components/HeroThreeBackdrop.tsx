import { useEffect, useRef } from "react";
import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Procedural fluted-glass GLSL shader following CloudAI-X/threejs-skills:
// single fullscreen quad (1 draw call), smooth cylindrical rib normals,
// deep indigo -> royal cobalt refraction, subtle mouse-reactive sheen.
const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uMouse;

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);

    // Fluted glass ribs (~52px visual width regardless of screen size)
    float ribCount = max(14.0, floor(uResolution.x / 52.0));
    float ribPhase = fract(uv.x * ribCount);
    // Cylindrical normal X component (-1..1 across each glass flute)
    float nx = (ribPhase - 0.5) * 2.0;
    float curve = sqrt(max(0.0, 1.0 - nx * nx));

    // Subtle refraction warp of the background gradient
    vec2 warpedUv = uv;
    warpedUv.x += nx * 0.018;
    warpedUv.y += sin(uv.x * 3.14159 * ribCount + uTime * 0.25) * 0.004;

    // Deep midnight indigo top -> electric royal cobalt bottom
    vec3 colTop = vec3(0.016, 0.035, 0.200);      // #040933
    vec3 colMid = vec3(0.035, 0.075, 0.408);      // #091368
    vec3 colBot = vec3(0.086, 0.200, 0.835);      // #1633D5

    float vGrad = smoothstep(0.0, 0.62, 1.0 - warpedUv.y);
    vec3 base = mix(colTop, colMid, smoothstep(0.0, 0.58, 1.0 - warpedUv.y));
    base = mix(base, colBot, smoothstep(0.42, 1.0, 1.0 - warpedUv.y));

    // Central luminous bloom behind hero copy & cards
    vec2 center = vec2(0.5 + (uMouse.x - 0.5) * 0.14, 0.42 + (uMouse.y - 0.5) * 0.08);
    vec2 d = (warpedUv - center) * vec2(aspect * 0.62, 1.15);
    float bloom = exp(-dot(d, d) * 3.2);
    base += vec3(0.14, 0.26, 0.92) * bloom * 0.55;

    // Second soft cyan glow sweeping slowly along the bottom arch
    vec2 waveCenter = vec2(0.5 + sin(uTime * 0.22) * 0.18, 0.12);
    vec2 wd = (warpedUv - waveCenter) * vec2(aspect * 0.55, 1.4);
    float lowerGlow = exp(-dot(wd, wd) * 2.6);
    base += vec3(0.10, 0.34, 0.98) * lowerGlow * 0.42;

    // Specular edge sheen & dark groove between fluted glass columns
    float lightDir = sin((uv.x - uMouse.x) * 3.14159) * 0.35 + 0.25;
    float spec = pow(max(0.0, 1.0 - abs(nx - lightDir)), 5.0);
    float rim = smoothstep(0.92, 0.62, abs(nx));
    float groove = smoothstep(0.76, 1.0, abs(nx));

    vec3 col = base * (0.86 + curve * 0.22);
    col += vec3(0.46, 0.66, 1.0) * spec * 0.18;
    col += vec3(0.28, 0.44, 0.98) * (1.0 - rim) * 0.06;
    col *= 1.0 - groove * 0.32;

    // Gentle vignette to anchor the edges
    float vig = 1.0 - smoothstep(0.55, 1.25, length((uv - 0.5) * vec2(1.15, 0.9)));
    col *= 0.84 + vig * 0.16;

    // Tiny subtle sparkling particles drifting softly inside the hero
    float gridX = floor(uv.x * 26.0);
    float gridY = floor(uv.y * 14.0);
    float seed = fract(sin(dot(vec2(gridX, gridY), vec2(12.9898, 78.233))) * 43758.5453);
    if (seed > 0.965) {
      vec2 cellUv = fract(vec2(uv.x * 26.0, uv.y * 14.0)) - 0.5;
      float pulse = 0.5 + 0.5 * sin(uTime * (1.2 + seed * 1.4) + seed * 40.0);
      float dotMask = smoothstep(0.09, 0.0, length(cellUv));
      col += vec3(0.55, 0.78, 1.0) * dotMask * pulse * 0.35;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function HeroThreeBackdrop() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      // Graceful fallback to CSS .invoa-fluted-hero when WebGL is unavailable
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const uniforms = {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(container.clientWidth, container.clientHeight) },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
    };

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      depthWrite: false,
      depthTest: false,
    });

    const quad = new THREE.Mesh(geometry, material);
    scene.add(quad);

    const targetMouse = new THREE.Vector2(0.5, 0.5);
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetMouse.set(
        THREE.MathUtils.clamp((e.clientX - rect.left) / rect.width, 0, 1),
        THREE.MathUtils.clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1),
      );
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h);
      uniforms.uResolution.value.set(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;

    const renderFrame = () => {
      if (!prefersReduced) {
        uniforms.uTime.value = clock.getElapsedTime();
      }
      uniforms.uMouse.value.lerp(targetMouse, 0.05);
      renderer.render(scene, camera);
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    renderFrame();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      resizeObserver.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    />
  );
}
