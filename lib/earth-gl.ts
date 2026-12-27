/** Draws the planet on one full-screen quad. No 3D library: a sphere is just maths per pixel. */
const VERT = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

/** Weather, painted once into a map at start-up. Doing this per frame is far too slow. */
const CLOUDS = `#version 300 es
precision highp float;
uniform vec2 size; out vec4 o;
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.07 + 3.1; a *= .5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / size;
  float lon = (uv.x - .5) * 6.2831853, lat = (.5 - uv.y) * 3.14159265;
  vec3 q = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)) * vec3(2.6, 4.2, 2.6);
  float warp = fbm(q * 1.3 + 4.);
  o = vec4(vec3(smoothstep(.5, .8, fbm(q * 1.7 + warp * 1.9)) * .8), 1.);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 c; uniform float R, lat, lon, glow, ready; uniform vec3 sun; // sun in view space
uniform sampler2D day, night, relief, weather;
out vec4 o;
const float PI = 3.14159265;

vec3 toEarth(vec3 v){ float s = sin(lat), k = cos(lat); float y = v.y * k + v.z * s, z = -v.y * s + v.z * k;
  float sl = sin(lon), cl = cos(lon); return vec3(v.x * cl + z * sl, y, -v.x * sl + z * cl); }

void main(){
  vec2 p = (gl_FragCoord.xy - c) / R;
  float r = length(p), px = 1. / R;
  vec3 air = vec3(.27, .55, 1.);
  vec2 dir = p / max(r, 1e-4);

  // Air glowing just outside the edge, brightest where the sun reaches it.
  float side = dot(vec3(dir, 0.), sun);
  float lit = smoothstep(-.35, .55, side);
  float h = max(r - 1., 0.);
  vec3 halo = air * (exp(-h * 46.) * .85 + exp(-h * 11.) * .22) * (lit * 1.1 + .035);
  // Sunrise: when the sun is behind the planet it flares along the edge.
  vec2 sd = normalize(sun.xy + 1e-4);
  float behind = smoothstep(-.75, -.12, sun.z) * smoothstep(.42, -.05, sun.z);
  float d = length(p - sd);
  vec3 flare = (vec3(1., .72, .4) * exp(-d * 5.5) * .85 + vec3(1., .93, .8) * exp(-d * 26.) * 1.5) * behind;
  halo += vec3(1., .5, .2) * exp(-h * 60.) * behind * smoothstep(.75, 1., dot(dir, sd)) * .9;

  vec4 space = vec4(halo + flare, 0.);
  if (r > 1. + px * 1.5) { o = space * glow; return; }

  float z = sqrt(max(1. - r * r, 0.));
  vec3 n = vec3(p, z), e = toEarth(n);
  vec2 uv = vec2(atan(e.x, e.z) / (2. * PI) + .5, .5 - asin(clamp(e.y, -1., 1.)) / PI);
  float lod = max(0., log2(float(textureSize(day, 0).x) / (2. * PI * R)) - .35);
  vec3 dayC = pow(textureLod(day, uv, lod).rgb, vec3(2.2));
  vec3 lamps = pow(textureLod(night, uv, lod).rgb, vec3(2.2));
  vec2 t = 1.5 / vec2(textureSize(relief, 0));
  float rl = max(0., lod - 1.);
  float ground = textureLod(relief, uv, rl).r, water = textureLod(relief, uv, rl).g;
  float ex = textureLod(relief, uv + vec2(t.x, 0), rl).r - ground, ny = textureLod(relief, uv - vec2(0, t.y), rl).r - ground;
  vec3 bumped = normalize(n - vec3(ex, ny, 0.) * 2.2 * (1. - water));

  float s = dot(n, sun), light = max(dot(bumped, sun), 0.);
  float dayMix = smoothstep(-.1, .16, s);

  float cloud = textureLod(weather, uv, rl).r;
  float shade = textureLod(weather, uv - sun.xy * .003, rl + 1.).r; // soft shadow on the ground

  vec3 col = dayC * 1.55 * light * (1. - shade * .45);
  vec3 hv = normalize(sun + vec3(0, 0, 1));
  col += water * vec3(1., .88, .7) * (pow(max(dot(n, hv), 0.), 90.) * .75 + pow(max(dot(n, hv), 0.), 14.) * .09) * dayMix;
  col = mix(col, vec3(.95, .97, 1.) * (light * .95 + .02), cloud * dayMix * .85);
  // City lights, warm, fading as morning arrives.
  float dark = 1. - smoothstep(-.16, .06, s);
  // The night photo has a blue cast on land; only its red channel is real light.
  float lamp = max(lamps.r - lamps.b * .35 - .01, 0.);
  vec3 lampC = vec3(1., .72, .4) * lamp * 7. + vec3(1., .95, .85) * lamp * lamp * 9.;
  col += (lampC * (1. - cloud * .45) + dayC * vec3(.016, .028, .06) + vec3(.002, .005, .013) + cloud * vec3(.004, .006, .011)) * dark;
  // Low sun reddens the ground at dawn and dusk.
  col += dayC * vec3(1.6, .55, .18) * exp(-pow((s - .05) / .085, 2.)) * .75;

  float rim = pow(1. - z, 3.2);
  col += air * rim * (smoothstep(-.25, .5, s) * 1.15 + .03) + air * dayMix * .025;
  col += flare * .5;
  col = 1. - exp(-col * 1.55);          // filmic shoulder
  col = pow(col, vec3(1. / 2.2)) * ready;

  float edge = smoothstep(1. + px, 1. - px, r);
  o = mix(space, vec4(col, 1.), edge) * vec4(vec3(glow), 1.);
}`;

export type Frame = { x: number; y: number; r: number; lat: number; lon: number; glow: number; sun: [number, number, number] };

export function createEarth(canvas: HTMLCanvasElement, small: boolean, onReady: () => void) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const build = (frag: string) => {
    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
  };
  const prog = build(FRAG), sky = build(CLOUDS);
  if (!prog || !sky) return null;
  gl.bindVertexArray(gl.createVertexArray());

  // Paint the weather map.
  const [cw, ch] = small ? [1024, 512] : [2048, 1024];
  gl.activeTexture(gl.TEXTURE3);
  const map = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
  gl.viewport(0, 0, cw, ch);
  gl.useProgram(sky);
  gl.uniform2f(gl.getUniformLocation(sky, "size"), cw, ch);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(target);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.useProgram(prog);
  gl.uniform1i(gl.getUniformLocation(prog, "weather"), 3);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const loc = { c: u("c"), R: u("R"), lat: u("lat"), lon: u("lon"), glow: u("glow"), sun: u("sun"), ready: u("ready") };

  let alive = true, loaded = 0, ready = 0;
  const s = small ? "-s" : "";
  [["day", `/earth/day${s}.webp`], ["night", `/earth/night${s}.webp`], ["relief", "/earth/relief.webp"]].forEach(([name, url], i) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.uniform1i(u(name), i);
    const img = new Image();
    img.src = url;
    img.decode().then(() => {
      if (!alive) return;
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (++loaded === 3) { ready = 1; onReady(); }
    }).catch(() => {});
  });

  const rad = Math.PI / 180;
  return {
    draw(f: Frame, scale: number) {
      const h = canvas.height;
      gl.viewport(0, 0, canvas.width, h);
      gl.uniform2f(loc.c, f.x * scale, h - f.y * scale);
      gl.uniform1f(loc.R, f.r * scale);
      gl.uniform1f(loc.lat, f.lat * rad); gl.uniform1f(loc.lon, ((f.lon % 360) + 360) % 360 * rad);
      gl.uniform1f(loc.glow, f.glow); gl.uniform1f(loc.ready, ready);
      gl.uniform3f(loc.sun, ...f.sun);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    stop() { alive = false; },
  };
}
