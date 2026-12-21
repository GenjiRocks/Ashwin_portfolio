// Each point keeps the same coordinates along and across the changing surface.
// WebGL computes its position directly from its vertex ID, without per-frame uploads.
(() => {
  const canvas = document.getElementById("particle-field");
  const toggle = document.querySelector(".motion-toggle");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const portrait = document.querySelector(".hero-visual");
  const chapters = document.querySelectorAll("main > .section");
  const vertex = `#version 300 es
    uniform vec2 screen, pointer;
    uniform vec3 orbit, pulse;
    uniform vec4 stage;
    uniform float time, density, pixelRatio, scroll, dark;
    out vec4 tint;

    float random(float n) {
      vec3 p = fract(vec3(n) * vec3(.1031, .1030, .0973));
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    void main() {
      float id = float(gl_VertexID);
      float u = random(id + 1.);
      float v = random(id + 127.);
      float w = random(id + 397.);
      float dust = step(.78, w);
      float strand = floor(v * 22.) / 22.;
      float a = u * 6.283185;
      float t = time * .42 + scroll * 2.4;
      float phase = strand * 6.283185;
      float spread = (random(id + 17.) - .5) * mix(.018, .67, dust);
      float size = min(screen.x, screen.y);
      float depth = sin(phase + 3. * a - t);
      float light = .5 + .5 * cos(phase + 2. * a + t);

      // Twisted ribbons around the portrait.
      float theta = a + t * .45;
      float radius = .49 + .092 * sin(phase + 3. * a - t)
                    + .042 * cos(5. * a + t) + spread;
      vec2 p = orbit.xy + orbit.z * radius * vec2(cos(theta), sin(theta));
      // Keep the dense part of the vortex clear of the biography.
      float strength = 1. - smoothstep(.54, .76, abs(radius));

      // Unwind into a vertical helix alongside the career timeline.
      float twist = a * 1.65 - t * 1.4 + floor(v * 2.) * 3.14159 + fract(v * 2.) * .9;
      vec2 helix = vec2(screen.x * .19 + (.19 + spread) * size * cos(twist),
                        screen.y * (u * 1.3 - .15) + size * .08 * sin(twist));
      p = mix(p, helix, stage.x);
      strength = mix(strength, .12 + .72 * smoothstep(.46, .82, u), stage.x);

      // A travelling wave, a torus knot, then a wide spiral at contact.
      float wave = sin(a * 1.45 + t + 1.8 * strand) * .18 + .08 * cos(a * 2. + phase - t);
      p = mix(p, vec2(screen.x * (u * 1.28 - .14), screen.y * .54 + size * (wave + spread)), stage.y);
      strength = mix(strength, .85, stage.y);
      float knot = .39 + .14 * cos(a * 3. + t) + .085 * sin(phase + a * 4.) + spread;
      vec2 center = screen * vec2(.5, .56);
      p = mix(p, center + size * knot * vec2(1.52 * cos(2. * a + t), sin(2. * a + t)), stage.z);
      float spiral = 1.24 * a + floor(v * 4.) * 1.5708 + .38 * sin(phase * 4.) - t;
      p = mix(p, center + (.22 + .6 * u + spread) * size *
              vec2(1.35 * cos(spiral), sin(spiral)), stage.w);

      // Disperse between scenes, then draw the particles back together.
      float burst = dot(stage, vec4(1.) - stage);
      p += size * burst * (w + .15) * vec2(cos(phase + t), sin(phase + t));
      vec2 delta = p - pointer;
      float d = length(delta);
      p += (delta + vec2(-delta.y, delta.x)) * .55 * exp(-d * .013);
      vec2 radial = p - pulse.xy;
      float ring = length(radial) / size - pulse.z * .72;
      p += radial / max(length(radial), 1.) * size * .1 * exp(-ring * ring * 190.) *
           max(0., 1. - pulse.z * .65);

      gl_Position = vec4(p / screen * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
      float sparkle = step(.976, w);
      gl_PointSize = max(1., pixelRatio * (1.85 + .55 * depth + sparkle * 2.));
      vec3 cyan = mix(vec3(.00,.50,.84), vec3(.12,.93,1.), dark);
      vec3 violet = mix(vec3(.39,.20,.94), vec3(.67,.43,1.), dark);
      vec3 color = mix(cyan, violet, .5 + .5 * sin(a + t + phase * .35));
      float opacity = (.14 + light * .26 + sparkle * .3) * strength * density;
      tint = vec4(color, min(.92, opacity));
    }`;

  const fragment = `#version 300 es
    precision mediump float;
    in vec4 tint;
    out vec4 outputColor;
    void main() {
      float r = length(gl_PointCoord - .5);
      float alpha = tint.a * (1. - smoothstep(.08, .5, r));
      outputColor = vec4(tint.rgb * alpha, alpha);
    }`;

  let gl, uniforms, frame, last = 0, time = 0, count, ratio;
  let paused = false, dirty = true, compact;
  const pointer = [-1000, -1000];
  const pulse = [0, 0, -10];

  function setup() {
    gl = canvas.getContext("webgl2", { antialias: false, depth: false });
    if (!gl) return false;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("Particle shader unavailable", gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return false;
    }
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return true;
  }

  function layout() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    ratio = Math.min(devicePixelRatio, 1.75, Math.sqrt(3200000 / (width * height)));
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const rect = portrait.getBoundingClientRect();
    compact = width < 861;
    count = compact ? 14000 : 64000;
    gl.uniform1f(uniforms.density, compact ? .85 : 1);
    gl.uniform1f(uniforms.pixelRatio, ratio);
    gl.uniform2f(uniforms.screen, width, height);
    gl.uniform3f(uniforms.orbit, rect.left + rect.width / 2, rect.top + rect.height / 2, rect.width);
    gl.uniform1f(uniforms.scroll, scrollY / height);
    const progress = Array.from(chapters, el => {
      const fraction = Math.max(0, Math.min(1, (1 - el.getBoundingClientRect().top / height) * 1.25));
      return fraction * fraction * (3 - 2 * fraction);
    });
    gl.uniform4fv(uniforms.stage, progress);
    dirty = false;
  }

  function render(now) {
    frame = requestAnimationFrame(render);
    if (now - last < (compact ? 31 : 15) && !dirty) return;
    time += Math.min((now - last) / 1000, .05);
    last = now;
    if (dirty || time < 1) layout();
    gl.uniform1f(uniforms.time, time);
    gl.uniform1f(uniforms.dark, getRenderedScheme() === "dark" ? 1 : 0);
    gl.uniform2fv(uniforms.pointer, pointer);
    gl.uniform3f(uniforms.pulse, pulse[0], pulse[1], time - pulse[2]);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  function sync() {
    cancelAnimationFrame(frame);
    toggle.hidden = motion.matches;
    if (motion.matches || document.hidden || paused || gl?.isContextLost()) return;
    if (!uniforms && !setup()) {
      toggle.hidden = true;
      return;
    }
    dirty = true;
    frame = requestAnimationFrame(render);
  }

  toggle.addEventListener("click", () => {
    paused = !paused;
    toggle.classList.toggle("paused", paused);
    toggle.setAttribute("aria-label", paused ? "Resume particle animation" : "Pause particle animation");
    canvas.hidden = paused;
    sync();
  });
  window.addEventListener("pointermove", e => {
    pointer[0] = e.clientX;
    pointer[1] = e.clientY;
  });
  document.addEventListener("pointerleave", () => pointer.fill(-1000));
  window.addEventListener("pointerdown", e => {
    pulse[0] = e.clientX;
    pulse[1] = e.clientY;
    pulse[2] = time;
  });
  window.addEventListener("scroll", () => { dirty = true; }, { passive: true });
  new ResizeObserver(() => { dirty = true; }).observe(document.body);
  window.addEventListener("resize", () => { dirty = true; });
  canvas.addEventListener("webglcontextlost", e => {
    e.preventDefault();
    cancelAnimationFrame(frame);
    uniforms = null;
  });
  canvas.addEventListener("webglcontextrestored", sync);
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", sync);
  sync();
})();
