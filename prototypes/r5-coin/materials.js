import { Color, ShaderMaterial } from './vendor/three.module.min.js';

const vertexShader = `
  varying vec2 texcoord;
  varying vec3 localPosition;
  varying vec3 worldPosition;
  varying vec3 worldNormal;

  void main() {
    texcoord = uv;
    localPosition = position;
    worldPosition = (modelMatrix * vec4(position, 1.)).xyz;
    worldNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPosition, 1.);
  }
`;

const brassFragment = `
  uniform vec3 brass;
  uniform sampler2D faceMap;
  uniform sampler2D reverseMap;
  uniform float hasMap;
  uniform float isWall;
  varying vec2 texcoord;
  varying vec3 localPosition;
  varying vec3 worldPosition;
  varying vec3 worldNormal;

  void main() {
    vec3 n = normalize(worldNormal);
    vec3 v = normalize(cameraPosition - worldPosition);
    vec3 l = normalize(vec3(-.48, .56, .68));
    vec3 r = reflect(-v, n);
    float broad = pow(max(dot(r, l), 0.), 6.);
    float softbox = pow(max(dot(r, normalize(vec3(.64, -.42, .65))), 0.), 11.);
    float grazing = pow(1. - clamp(dot(n, v), 0., 1.), 4.);
    float light = .81 + .19 * max(dot(n, l), 0.);
    vec3 diffuse = brass;
    if (isWall > .5) {
      vec2 p = localPosition.xy;
      float radius = length(p);
      float bore = 1. - step(.5, radius);
      diffuse *= mix(1., .66, bore);
      if (hasMap > .5) {
        // Borrow color from each adjoining texture edge across the bevel.
        // Fade to brass on the vertical wall to avoid stretching photographed details.
        vec2 mouth = p * (.227 / max(abs(p.x), abs(p.y)));
        vec2 rim = p * (.982 / radius);
        vec2 samplePoint = mix(rim, mouth, bore) * .5;
        vec3 front = texture2D(faceMap, .5 + samplePoint).rgb;
        vec3 back = texture2D(reverseMap, .5 + samplePoint * vec2(-1., 1.)).rgb;
        float z = localPosition.z;
        vec3 tint = mix(back, front, smoothstep(-.032, .032, z));
        float nearFace = smoothstep(.016, .038, abs(z));
        diffuse = mix(diffuse * .4 + tint * .6, tint, nearFace);
        light = mix(light, .94 + .06 * max(dot(n, l), 0.), nearFace);
      }
    } else if (hasMap > .5) {
      // Keep the original baked relief legible and add only restrained reflections.
      diffuse = texture2D(faceMap, texcoord).rgb;
      light = .94 + .06 * max(dot(n, l), 0.);
    }
    float reflection = (broad * .095 + softbox * .035 + grazing * .023) * mix(1., .45, hasMap);
    if (isWall > .5) reflection *= 1.45;
    gl_FragColor = vec4(diffuse * light + reflection * vec3(1., .73, .38), 1.);
    #include <colorspace_fragment>
  }
`;

export function brassMaterial(isWall = false) {
  return new ShaderMaterial({
    uniforms: {
      brass: { value: new Color(isWall ? '#a98148' : '#aa8550') },
      faceMap: { value: null },
      reverseMap: { value: null },
      hasMap: { value: 0 },
      isWall: { value: Number(isWall) },
    },
    vertexShader,
    fragmentShader: brassFragment,
  });
}

export function contactMaterial() {
  return new ShaderMaterial({
    vertexShader,
    transparent: true,
    depthWrite: false,
    uniforms: { strength: { value: 1 } },
    fragmentShader: `
      varying vec3 localPosition;
      uniform float strength;
      void main() {
        vec2 p = localPosition.xy;
        float contact = 1. - smoothstep(.96, 1.12, length(p));
        float hole = smoothstep(.11, .23, max(abs(p.x), abs(p.y)));
        float penumbra = 1. - smoothstep(.83, 1.31, length(p + vec2(-.07, .08)));
        gl_FragColor = vec4(.011, .006, .004, (contact * .56 + penumbra * .25) * hole * strength);
        #include <colorspace_fragment>
      }
    `,
  });
}
