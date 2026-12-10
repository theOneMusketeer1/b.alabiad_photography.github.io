import * as THREE from "three"
import type { HeightField } from "./heightmap"

const terrainVert = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vNormalW;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const terrainFrag = /* glsl */ `
precision highp float;

uniform sampler2D grassMap;
uniform sampler2D grassNor;
uniform sampler2D rockMap;
uniform sampler2D rockNor;
uniform sampler2D sandMap;
uniform sampler2D sandNor;
uniform sampler2D snowMap;
uniform float waterLevel;
uniform float maxHeight;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 ambientColor;
uniform float texScale;
uniform float exposure;

varying vec3 vWorldPos;
varying vec3 vNormalW;

vec3 perturbNormal(sampler2D map, vec2 uv, vec3 normalW) {
  vec3 mapN = texture2D(map, uv).xyz * 2.0 - 1.0;
  mapN.xy *= 0.65;
  vec3 dp1 = dFdx(vWorldPos);
  vec3 dp2 = dFdy(vWorldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, normalW);
  vec3 dp1perp = cross(normalW, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float inv = inversesqrt(max(dot(T, T), dot(B, B)));
  return normalize(normalW + (T * mapN.x + B * mapN.y) * inv * 0.35 + mapN.z * normalW * 0.0);
}

void main() {
  float h = vWorldPos.y;
  float slope = 1.0 - clamp(dot(normalize(vNormalW), vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
  vec2 uv = vWorldPos.xz * texScale;
  vec2 uv2 = vWorldPos.xz * texScale * 0.37;

  vec3 grass = mix(texture2D(grassMap, uv).rgb, texture2D(grassMap, uv2).rgb, 0.35);
  vec3 rock = mix(texture2D(rockMap, uv * 0.8).rgb, texture2D(rockMap, uv2).rgb, 0.3);
  vec3 sand = texture2D(sandMap, uv * 1.15).rgb;
  vec3 snow = texture2D(snowMap, uv * 0.65).rgb;

  // Prefer grass on most walkable land; rock only on cliffs
  float sandW = smoothstep(waterLevel + 3.8, waterLevel + 0.4, h);
  sandW *= smoothstep(waterLevel - 0.4, waterLevel + 1.2, h);
  float rockW = smoothstep(0.45, 0.78, slope);
  float snowW = smoothstep(maxHeight * 0.58, maxHeight * 0.78, h) * (1.0 - slope * 0.8);
  float grassW = clamp(1.0 - sandW * 0.95, 0.05, 1.0);
  grassW *= (1.0 - rockW * 0.85);

  float sum = grassW + rockW + sandW + snowW + 1e-4;
  grassW /= sum; rockW /= sum; sandW /= sum; snowW /= sum;

  // Push grassy regions toward living green (source map is forest floor / soil-heavy)
  grass *= vec3(0.72, 1.15, 0.62);
  sand *= vec3(1.08, 1.02, 0.9);
  vec3 albedo = grass * grassW + rock * rockW + sand * sandW + snow * snowW;
  albedo = pow(max(albedo, 0.0), vec3(0.9)) * 1.08;

  vec3 nrm = normalize(vNormalW);
  nrm = normalize(
    perturbNormal(grassNor, uv, nrm) * grassW +
    perturbNormal(rockNor, uv * 0.8, nrm) * rockW +
    perturbNormal(sandNor, uv * 1.15, nrm) * sandW +
    nrm * snowW
  );

  float ndl = max(dot(nrm, normalize(sunDir)), 0.0);
  float wrap = ndl * 0.85 + 0.15;
  float hemi = nrm.y * 0.5 + 0.5;
  vec3 skyFill = ambientColor * (0.55 + hemi * 0.65);
  vec3 lit = albedo * (skyFill + sunColor * wrap * 1.35);

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 halfV = normalize(normalize(sunDir) + viewDir);
  float spec = pow(max(dot(nrm, halfV), 0.0), 64.0);
  lit += sunColor * spec * (0.08 + sandW * 0.25 + snowW * 0.35);

  float foam = smoothstep(waterLevel + 0.55, waterLevel, h) * smoothstep(waterLevel - 0.35, waterLevel + 0.1, h);
  lit += vec3(0.35, 0.4, 0.42) * foam * 0.65;

  lit *= exposure;
  lit = lit / (lit + vec3(1.0)); // simple Reinhard so highlights stay soft
  lit = pow(lit, vec3(1.0 / 1.8));

  gl_FragColor = vec4(lit, 1.0);
}
`

export function createTerrainMesh(
  field: HeightField,
  textures: {
    grass: THREE.Texture
    grassNor: THREE.Texture
    rock: THREE.Texture
    rockNor: THREE.Texture
    sand: THREE.Texture
    sandNor: THREE.Texture
    snow: THREE.Texture
  },
) {
  const { size, worldSize, heights, waterLevel, maxHeight } = field
  const geo = new THREE.PlaneGeometry(worldSize, worldSize, size - 1, size - 1)
  geo.rotateX(-Math.PI / 2)

  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const ix = i % size
    const iz = Math.floor(i / size)
    pos.setY(i, heights[iz * size + ix])
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()

  const mat = new THREE.ShaderMaterial({
    vertexShader: terrainVert,
    fragmentShader: terrainFrag,
    uniforms: {
      grassMap: { value: textures.grass },
      grassNor: { value: textures.grassNor },
      rockMap: { value: textures.rock },
      rockNor: { value: textures.rockNor },
      sandMap: { value: textures.sand },
      sandNor: { value: textures.sandNor },
      snowMap: { value: textures.snow },
      waterLevel: { value: waterLevel },
      maxHeight: { value: maxHeight },
      sunDir: { value: new THREE.Vector3(0.35, 0.85, 0.2).normalize() },
      sunColor: { value: new THREE.Color(1.05, 0.98, 0.88) },
      ambientColor: { value: new THREE.Color(0.45, 0.55, 0.68) },
      texScale: { value: 0.07 },
      exposure: { value: 1.35 },
    },
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.name = "terrain"
  return { mesh, material: mat }
}
