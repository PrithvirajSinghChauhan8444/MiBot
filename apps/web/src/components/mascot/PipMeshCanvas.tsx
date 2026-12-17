import React, { useEffect, useRef, useState } from 'react';
import {
  buildSkinnedMesh,
  deformMesh,
  evaluatePoses,
  type MascotAnimState,
} from './meshRig';

interface PipMeshCanvasProps {
  src?: string;
  state?: MascotAnimState;
  interactive?: boolean;
  showBones?: boolean;
  className?: string;
  alt?: string;
  onClick?: () => void;
}

const VERT_SHADER = `
  attribute vec2 a_pos;
  attribute vec2 a_uv;
  varying vec2 v_uv;
  void main() {
    v_uv = a_uv;
    gl_Position = vec4(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0, 0.0, 1.0);
  }
`;

const FRAG_SHADER = `
  precision mediump float;
  uniform sampler2D u_tex;
  varying vec2 v_uv;
  void main() {
    gl_FragColor = texture2D(u_tex, v_uv);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const PipMeshCanvas: React.FC<PipMeshCanvasProps> = ({
  src = '/mascots/pip-base.png',
  state = 'idle',
  interactive = true,
  showBones = false,
  className = 'h-36 w-36',
  alt = 'Pip mascot',
  onClick,
}) => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<MascotAnimState>(state);
  const showBonesRef = useRef<boolean>(showBones);
  const lookTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookSmoothRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [fallback, setFallback] = useState(false);

  stateRef.current = state;
  showBonesRef.current = showBones;

  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true });
    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      setFallback(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(program);

    const mesh = buildSkinnedMesh(36, 36);
    const deformedPos = new Float32Array(mesh.restPos.length);

    const posBuf = gl.createBuffer();
    const uvBuf = gl.createBuffer();
    const idxBuf = gl.createBuffer();

    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
    const aUv = gl.getAttribLocation(program, 'a_uv');
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(program, 'a_pos');
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.restPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let disposed = false;
    let rafId = 0;
    let textureReady = false;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      textureReady = true;
    };
    img.onerror = () => {
      if (!disposed) setFallback(true);
    };
    img.src = src;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const startMs = performance.now();

    const renderFrame = (nowMs: number) => {
      if (disposed) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      if (textureReady) {
        const t = reducedMotion ? 0 : (nowMs - startMs) / 1000;
        lookSmoothRef.current.x += (lookTargetRef.current.x - lookSmoothRef.current.x) * 0.12;
        lookSmoothRef.current.y += (lookTargetRef.current.y - lookSmoothRef.current.y) * 0.12;

        const poses = evaluatePoses(
          t,
          stateRef.current,
          lookSmoothRef.current.x,
          lookSmoothRef.current.y
        );
        const boneSegs = deformMesh(mesh, poses, deformedPos);

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, deformedPos);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);

        const overlay = overlayCanvasRef.current;
        if (overlay) {
          if (overlay.width !== targetW || overlay.height !== targetH) {
            overlay.width = targetW;
            overlay.height = targetH;
          }
          const ctx = overlay.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            if (showBonesRef.current) {
              ctx.lineCap = 'round';
              for (const seg of boneSegs) {
                const x1 = seg.ax * overlay.width;
                const y1 = seg.ay * overlay.height;
                const x2 = seg.bx * overlay.width;
                const y2 = seg.by * overlay.height;
                ctx.strokeStyle = 'rgba(79, 70, 229, 0.85)';
                ctx.lineWidth = Math.max(2, dpr * 2);
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();

                ctx.fillStyle = '#F59E0B';
                ctx.beginPath();
                ctx.arc(x1, y1, Math.max(3, dpr * 2.8), 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      gl.deleteTexture(tex);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(uvBuf);
      gl.deleteBuffer(idxBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [src]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    lookTargetRef.current = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
  };

  const handlePointerLeave = () => {
    lookTargetRef.current = { x: 0, y: 0 };
  };

  if (fallback) {
    return <img src={src} alt={alt} className={`object-contain ${className}`} />;
  }

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') onClick();
            }
          : undefined
      }
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label={alt}
      className={`relative select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <canvas ref={glCanvasRef} className="h-full w-full block" />
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full block"
      />
    </div>
  );
};
