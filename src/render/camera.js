// Column-major 4x4 matrices.

const multiply = (a, b) => {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
};

const perspective = (fovY, aspect, near, far) => {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  // prettier-ignore
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
};

const scaling = (x, y, z) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);

const translation = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);

const rotationX = (a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
};

const rotationY = (a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};

export const IDENTITY = translation(0, 0, 0);

// Narrow lens, so deep reliefs don't balloon toward the camera.
const FOV = (18 * Math.PI) / 180;
// Untilted at depth 0, the image plane exactly fills the view, like the flat render.
const DISTANCE = 1 / Math.tan(FOV / 2);

let cached = null;

// The image plane (-1..1) widened to `aspect`, tilted around its centre.
export function reliefCamera(pitch, yaw, aspect) {
  if (cached?.pitch !== pitch || cached.yaw !== yaw || cached.aspect !== aspect) {
    const model = multiply(rotationX(pitch), multiply(rotationY(yaw), scaling(aspect, 1, 1)));
    const matrix = multiply(
      perspective(FOV, aspect, 0.1, 20),
      multiply(translation(0, 0, -DISTANCE), model),
    );
    cached = { pitch, yaw, aspect, matrix };
  }
  return cached.matrix;
}
