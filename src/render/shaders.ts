export const MAX_PROTECTION_NODES = 192;
export const MAX_BRIDGES = 28;

export const protectionGlsl = /* glsl */ `
  precision highp float;
  uniform float uRollingR;
  uniform int uNodeCount;
  uniform vec4 uNodes[${MAX_PROTECTION_NODES}];
  uniform int uBridgeCount;
  uniform vec4 uBridgeA[${MAX_BRIDGES}]; // ax,az,bx,bz
  uniform vec4 uBridgeB[${MAX_BRIDGES}]; // cx,cz,cy,R

  float nodeEnvelopeH(vec2 q, vec3 n) {
    float R = uRollingR;
    float h = clamp(n.z, 0.0, R);
    float A = sqrt(max(0.0, h * (2.0 * R - h)));
    float rho = distance(q, n.xy);
    if (rho > A + 0.002) return 0.0;
    float u = clamp(A - rho, 0.0, A);
    return R - sqrt(max(0.0, R * R - u * u));
  }

  float bridgeEnvelopeH(vec2 q, int i) {
    vec4 a = uBridgeA[i];
    vec4 b = uBridgeB[i];
    vec2 av = a.xy;
    vec2 bv = a.zw;
    vec2 d = bv - av;
    float len = length(d);
    if (len < 0.001) return -1000.0;
    vec2 dir = d / len;
    float t = clamp(dot(q - av, dir), 0.0, len);
    vec2 foot = av + dir * t;
    float axial = abs(t - len * 0.5);
    float halfD = len * 0.5;
    if (axial > halfD + 0.01) return -1000.0;
    float width = max(2.0, halfD * 0.42);
    float perp = distance(q, foot);
    if (perp > width) return -1000.0;
    float axisH = b.z - sqrt(max(0.0, b.w * b.w - axial * axial));
    // Endpoint elevation is the sphere height at axial=halfD.
    float endH = b.z - sqrt(max(0.0, b.w * b.w - halfD * halfD));
    float fall = 1.0 - pow(perp / width, 2.0);
    return axisH - (endH - axisH) * (1.0 - fall) * 0.35;
  }

  float protectionHeight(vec2 q) {
    float best = 0.0;
    for (int i = 0; i < ${MAX_PROTECTION_NODES}; i++) {
      if (i >= uNodeCount) break;
      vec4 nd = uNodes[i];
      best = max(best, nodeEnvelopeH(q, nd.xyz));
    }
    for (int i = 0; i < ${MAX_BRIDGES}; i++) {
      if (i >= uBridgeCount) break;
      best = max(best, bridgeEnvelopeH(q, i));
    }
    return best;
  }

  float envelopeField(vec3 p) {
    return p.y - protectionHeight(p.xz);
  }
`;

export const meshVertexShader = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in float aEquipmentId;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
flat out float vEquipmentId;
void main() {
  vWorld = aPosition;
  vNormal = aNormal;
  vColor = aColor;
  vEquipmentId = aEquipmentId;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}
`;

export const meshFragmentShader = /* glsl */ `#version 300 es
${protectionGlsl}
uniform bool uExposureOverlay;
uniform float uSelectedEquipment;
uniform float uTime;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
flat in float vEquipmentId;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(-0.45, 0.86, 0.32));
  float diff = max(dot(n, lightDir), 0.0);
  float hemi = 0.35 + 0.25 * n.y;
  vec3 base = vColor * (0.34 + 0.58 * diff + hemi * 0.25);
  float h = protectionHeight(vWorld.xz);
  bool exposed = uExposureOverlay && vWorld.y > h + 0.06;
  if (exposed) {
    float stripe = 0.5 + 0.5 * sin((vWorld.x * 2.1 + vWorld.y * 3.4 + vWorld.z * 1.7) - uTime * 2.2);
    base = mix(vec3(0.55, 0.02, 0.02), vec3(1.0, 0.12 + 0.12 * stripe, 0.05), 0.45 + 0.35 * stripe);
  }
  if (abs(vEquipmentId - uSelectedEquipment) < 0.5) {
    base = mix(base, vec3(0.1, 0.85, 1.0), 0.38);
  }
  outColor = vec4(clamp(base, 0.0, 1.0), 1.0);
}
`;

export const lineVertexShader = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aColor;
uniform mat4 uViewProj;
out vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}
`;

export const lineFragmentShader = /* glsl */ `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 outColor;
void main() { outColor = vec4(vColor, 1.0); }
`;

export const pointVertexShader = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aColor;
uniform mat4 uViewProj;
uniform float uPointSize;
out vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
  gl_PointSize = uPointSize;
}
`;

export const pointFragmentShader = /* glsl */ `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.18, r);
  outColor = vec4(vColor, a);
}
`;

export const solidVertexShader = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNormal;
void main() {
  vWorld = aPosition;
  vNormal = aNormal;
  gl_Position = uViewProj * vec4(aPosition, 1.0);
}
`;

export const solidFragmentShader = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
uniform vec3 uSolidColor;
uniform float uOpacity;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float d = max(dot(n, normalize(vec3(-0.4, 0.9, 0.35))), 0.0);
  vec3 col = uSolidColor * (0.38 + 0.62 * d);
  outColor = vec4(col, uOpacity);
}
`;

export const fullscreenVertexShader = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const envelopeFragmentShader = /* glsl */ `#version 300 es
${protectionGlsl}
uniform sampler2D uSceneColor;
uniform sampler2D uSceneDepth;
uniform mat4 uInvViewProj;
uniform vec3 uEye;
uniform vec2 uResolution;
uniform float uEnabled;
uniform float uTime;
in vec2 vUv;
out vec4 outColor;

vec3 worldFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 w = uInvViewProj * clip;
  return w.xyz / w.w;
}

float findEnvelope(vec3 ro, vec3 rd, float maxT) {
  float t = 0.2;
  float prev = envelopeField(ro + rd * t);
  float prevT = t;
  // Adaptive but bounded march; eight bisections keep centimetre-class roots.
  for (int i = 0; i < 48; i++) {
    if (t >= maxT) return -1.0;
    float stepLen = clamp(1.45 + t * 0.06, 1.45, 8.0);
    t += stepLen;
    if (t > maxT) t = maxT;
    vec3 p = ro + rd * t;
    float f = envelopeField(p);
    if (f <= 0.0 && prev > 0.0) {
      float lo = prevT, hi = t;
      for (int b = 0; b < 8; b++) {
        float mid = (lo + hi) * 0.5;
        if (envelopeField(ro + rd * mid) > 0.0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) * 0.5;
    }
    prev = f;
    prevT = t;
  }
  return -1.0;
}

void main() {
  vec4 scene = texture(uSceneColor, vUv);
  float depth = texture(uSceneDepth, vUv).r;
  vec3 world = worldFromDepth(vUv, depth);
  float sceneT = length(world - uEye);
  if (depth >= 0.999999) sceneT = 1.0e5;
  vec3 rd = normalize(world - uEye);
  if (uEnabled < 0.5) { outColor = scene; return; }

  float hitT = findEnvelope(uEye, rd, min(sceneT - 0.08, 650.0));
  if (hitT < 0.0) { outColor = scene; return; }

  vec3 p = uEye + rd * hitT;
  float e = 0.35;
  float hx = envelopeField(p + vec3(e, 0.0, 0.0)) - envelopeField(p - vec3(e, 0.0, 0.0));
  float hy = envelopeField(p + vec3(0.0, e, 0.0)) - envelopeField(p - vec3(0.0, e, 0.0));
  float hz = envelopeField(p + vec3(0.0, 0.0, e)) - envelopeField(p - vec3(0.0, 0.0, e));
  vec3 n = normalize(vec3(hx, hy, hz));
  float ndv = max(dot(n, -rd), 0.0);
  float diffuse = 0.55 + 0.45 * max(dot(n, normalize(vec3(-0.45, 0.86, 0.32))), 0.0);
  float fresnel = pow(1.0 - ndv, 2.2);
  if (protectionHeight(p.xz) < 0.18) { outColor = scene; return; }
  vec3 envCol = mix(vec3(0.04, 0.42, 0.95), vec3(0.35, 0.95, 1.0), fresnel) * diffuse;
  float grid = max(
    smoothstep(0.06, 0.0, abs(fract(length(p.xz) * 0.12) - 0.5) - 0.48),
    smoothstep(0.04, 0.0, abs(fract(p.y * 0.18) - 0.5) - 0.48) * 0.35
  );
  envCol += grid * 0.18;
  float alpha = 0.13 + 0.38 * fresnel;
  // Composite over the opaque scene. Depth test was implicit in sceneT.
  outColor = vec4(mix(scene.rgb, envCol, alpha), 1.0);
}
`;
