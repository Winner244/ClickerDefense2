import { Draw } from './Draw';
import { Camera } from './Camera';
import { NormalMaps } from './NormalMaps';
import { Mouse } from '../gamer/Mouse';
import { Buildings } from '../buildings/Buildings';
import { Units } from '../units/Units';
import { Sandbox } from './Sandbox';
import { DayNight, DayPhase } from './DayNight';

type RGB = [number, number, number];

/** Точечный источник света в координатах мира */
export type LightSource = {
    x: number;
    y: number;
    height: number; //высота над землёй (px мира) — чем выше, тем ровнее освещение
    radius: number; //радиус освещения (px мира)
    color: RGB; //0..1
    intensity: number;
    flicker: number; //сила мерцания 0..1
    glow: number; //яркость самого огонька (ореол вокруг источника)
    seed: number;
};

/**
 * Ночь и освещение с картами нормалей (WebGL).
 * Мир рисуется как обычно в 2D-холсты (фон + объекты). Во время рисования объектов каждый drawImage
 * дублируется в «буфер нормалей» — та же картинка в том же месте, но её карта нормалей (NormalMaps).
 * Затем шейдер собирает кадр: цвет × (лунный свет + сумма точечных источников с учётом нормали).
 * Земля освещается по рельефу из яркости фона.
 * Результат выводится в отдельный WebGL-холст между фоном и основным холстом; основной холст после этого
 * очищается и на нём рисуются только интерфейсные элементы (курсор, рамка, подписи) — они не затемняются.
 * Альфа мира для выбора объекта мышью сохраняется в отдельный холст (Draw.getPickAlpha).
 * Смена дня и ночи по циклу: DAY_MS день, затем NIGHT_MS ночь (вместе с сумерками и рассветом), положение в цикле сохраняется.
 * В редакторе карты всегда день, в песочнице — день/ночь вручную.
 * Клавиши (только в песочнице): N — день/ночь, L — фонарь у курсора. В игре фонарь у курсора всегда горит.
 */
export class Lighting {
    /** 0 — день, 1 — глубокая ночь */
    static nightness: number = 0;
    private static _target: number = 0;
    private static readonly TRANSITION_MS: number = 2500; //ручное переключение (песочница)

    static readonly DAY_MS: number = 10 * 60 * 1000;
    static readonly NIGHT_MS: number = 2 * 60 * 1000;
    private static readonly TWILIGHT_MS: number = 20 * 1000; //сумерки и рассвет (входят в ночь)
    private static readonly CYCLE_KEY: string = 'dayNight_cycleMs';
    private static readonly SAVE_EVERY_MS: number = 5000;
    /** Позиция в цикле: 0..DAY_MS — день, дальше — ночь */
    private static _cycleMs: number = 0;
    private static _sinceSaveMs: number = 0;
    private static _isCycleLoaded: boolean = false;
    /** Цикл дня и ночи идёт (в игре); иначе — ручной режим */
    static isCycle: boolean = true;
    static isCursorLight: boolean = true;

    private static readonly NIGHT_AMBIENT: RGB = [0.09, 0.12, 0.24];
    private static readonly DUSK_AMBIENT: RGB = [0.8, 0.55, 0.5];
    private static readonly MOON_DIR: [number, number, number] = [-0.45, -0.55, 0.7]; //луна сверху-слева

    private static readonly FIRE: RGB = [1.0, 0.62, 0.3];
    private static readonly TORCH: RGB = [1.0, 0.7, 0.4];
    private static readonly LANTERN: RGB = [1.0, 0.86, 0.62];

    static readonly MAX_LIGHTS: number = 32;

    /** Внешние источники (песочница и т.п.) */
    static extraLights: LightSource[] = [];

    private static _time: number = 0;
    private static _isKeyBound: boolean = false;
    private static _capturing: boolean = false;
    private static _patchedCtx: CanvasRenderingContext2D | null = null;

    private static _normal: OffscreenCanvas | null = null;
    private static _normalCtx: OffscreenCanvasRenderingContext2D | null = null;

    private static _glCanvas: HTMLCanvasElement | null = null;
    private static _gl: WebGLRenderingContext | null = null;
    private static _program: WebGLProgram | null = null;
    private static _tex: WebGLTexture[] = [];
    private static _u: { [key: string]: WebGLUniformLocation | null } = {};

    static init(): void {
        if (!Lighting._isKeyBound) {
            Lighting._isKeyBound = true;
            document.addEventListener('keydown', (e: KeyboardEvent) => {
                if (!Sandbox.isActive || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
                    return; // клавиши освещения — только для проверки в песочнице
                }
                if (e.code === 'KeyN') {
                    Lighting.skipPhase();
                }
                if (e.code === 'KeyL') {
                    Lighting.isCursorLight = !Lighting.isCursorLight;
                }
            });
        }
        Lighting.patchContext();
        // фаза нужна уже при загрузке сохранения (спрятанные на ночь звери)
        if (!Lighting._isCycleLoaded) {
            Lighting.loadCycle();
        }
        DayNight.phase = Lighting.cyclePhase(Lighting._cycleMs);
    }

    /** Ночное освещение сейчас включено (нужен WebGL-проход) */
    static get isActive(): boolean {
        return Lighting.nightness > 0.001 && !!Lighting.ensureGl();
    }

    static setNight(isNight: boolean, isInstant: boolean = false): void {
        Lighting._target = isNight ? 1 : 0;
        if (isInstant) {
            Lighting.nightness = Lighting._target;
        }
    }

    /** Перейти к началу следующей фазы (ночи или дня) */
    static skipPhase(): void {
        if (!Lighting.isCycle) {
            Lighting._target = Lighting._target > 0.5 ? 0 : 1;
            return;
        }
        Lighting._cycleMs = Lighting._cycleMs < Lighting.DAY_MS ? Lighting.DAY_MS : 0;
        Lighting.saveCycle();
    }

    /** Ночь по позиции в цикле: сумерки 0→1, ночь, рассвет 1→0 */
    private static cycleNightness(ms: number): number {
        const t = ms - Lighting.DAY_MS;
        if (t <= 0) {
            return 0;
        }
        const tw = Lighting.TWILIGHT_MS;
        const k = Math.min(1, t / tw, (Lighting.NIGHT_MS - t) / tw);
        return Math.max(0, k * k * (3 - 2 * k)); //плавно
    }

    /** Фаза по позиции в цикле */
    private static cyclePhase(ms: number): DayPhase {
        const t = ms - Lighting.DAY_MS;
        if (t <= 0) {
            return 'day';
        }
        if (t < Lighting.TWILIGHT_MS) {
            return 'dusk';
        }
        return t > Lighting.NIGHT_MS - Lighting.TWILIGHT_MS ? 'dawn' : 'night';
    }

    private static loadCycle(): void {
        Lighting._isCycleLoaded = true;
        const saved = Number(localStorage.getItem(Lighting.CYCLE_KEY));
        Lighting._cycleMs = Number.isFinite(saved) && saved > 0 ? saved % (Lighting.DAY_MS + Lighting.NIGHT_MS) : 0;
    }

    private static saveCycle(): void {
        Lighting._sinceSaveMs = 0;
        try {
            localStorage.setItem(Lighting.CYCLE_KEY, String(Math.round(Lighting._cycleMs)));
        }
        catch (error) {
            console.error('Lighting.saveCycle error', error);
        }
    }

    /**
     * @param isCycle — идёт ли цикл дня и ночи (в игре); иначе ручной режим (песочница)
     * @param isForceDay — всегда день (редактор карты)
     */
    static logic(drawsDiffMs: number, isCycle: boolean = true, isForceDay: boolean = false): void {
        Lighting.updateLogic(drawsDiffMs, isCycle, isForceDay);
        DayNight.nightness = Lighting.nightness;
        DayNight.isCycle = Lighting.isCycle;
        DayNight.cycleMs = Lighting._cycleMs;
        DayNight.dayMs = Lighting.DAY_MS;
        DayNight.nightMs = Lighting.NIGHT_MS;
    }

    private static updateLogic(drawsDiffMs: number, isCycle: boolean, isForceDay: boolean): void {
        Lighting._time += drawsDiffMs;
        Lighting.isCycle = isCycle && !isForceDay;
        if (isForceDay) {
            Lighting.nightness = 0;
            DayNight.phase = 'day';
            return;
        }
        if (Lighting.isCycle) {
            if (!Lighting._isCycleLoaded) {
                Lighting.loadCycle();
            }
            Lighting._cycleMs = (Lighting._cycleMs + drawsDiffMs) % (Lighting.DAY_MS + Lighting.NIGHT_MS);
            Lighting.nightness = Lighting.cycleNightness(Lighting._cycleMs);
            Lighting._target = Lighting.nightness > 0.5 ? 1 : 0;
            DayNight.phase = Lighting.cyclePhase(Lighting._cycleMs);
            Lighting._sinceSaveMs += drawsDiffMs;
            if (Lighting._sinceSaveMs >= Lighting.SAVE_EVERY_MS) {
                Lighting.saveCycle();
            }
            return;
        }
        const step = drawsDiffMs / Lighting.TRANSITION_MS;
        if (Lighting.nightness < Lighting._target) {
            Lighting.nightness = Math.min(Lighting._target, Lighting.nightness + step);
        }
        else if (Lighting.nightness > Lighting._target) {
            Lighting.nightness = Math.max(Lighting._target, Lighting.nightness - step);
        }
        DayNight.phase = Lighting._target > 0.5
            ? (Lighting.nightness < 1 ? 'dusk' : 'night')
            : (Lighting.nightness > 0 ? 'dawn' : 'day');
    }

    // ---------- буфер нормалей ----------

    /** Каждый drawImage основного холста во время захвата повторяется в буфер нормалей */
    private static patchContext(): void {
        const ctx = Draw.ctx;
        if (!ctx || Lighting._patchedCtx === ctx) {
            return;
        }
        Lighting._patchedCtx = ctx;
        const original = ctx.drawImage;
        (ctx as any).drawImage = function (this: CanvasRenderingContext2D, ...args: any[]) {
            (original as any).apply(this, args);
            if (Lighting._capturing && this.globalCompositeOperation === 'source-over') {
                Lighting.drawNormal(this, args);
            }
        };
    }

    private static drawNormal(ctx: CanvasRenderingContext2D, args: any[]): void {
        const nctx = Lighting._normalCtx;
        if (!nctx) {
            return;
        }
        const t = ctx.getTransform();
        const isFlipped = t.a * t.d - t.b * t.c < 0;
        const map = NormalMaps.get(args[0], isFlipped);
        if (!map) {
            return;
        }
        nctx.setTransform(t);
        nctx.globalAlpha = ctx.globalAlpha;
        args[0] = map;
        // для варианта с исходным прямоугольником (sx, sy, sw, sh) размеры карты совпадают с картинкой
        (nctx.drawImage as any).apply(nctx, args);
    }

    /** Начать захват нормалей (перед рисованием объектов мира) */
    static beginCapture(): void {
        if (!Lighting.isActive) {
            return;
        }
        Lighting.patchContext();
        const w = Draw.canvas.width;
        const h = Draw.canvas.height;
        if (!Lighting._normal || Lighting._normal.width !== w || Lighting._normal.height !== h) {
            Lighting._normal = new OffscreenCanvas(w, h);
            Lighting._normalCtx = Lighting._normal.getContext('2d') as OffscreenCanvasRenderingContext2D;
        }
        const nctx = Lighting._normalCtx!;
        nctx.setTransform(1, 0, 0, 1, 0, 0);
        nctx.globalAlpha = 1;
        nctx.clearRect(0, 0, w, h);
        Lighting._capturing = true;
    }

    static endCapture(): void {
        Lighting._capturing = false;
    }

    // ---------- источники ----------

    private static flicker(l: LightSource): number {
        const t = Lighting._time / 1000 + l.seed;
        const n = Math.sin(t * 9.1) * 0.5 + Math.sin(t * 23.7 + 1.3) * 0.3 + Math.sin(t * 4.3 + 2.1) * 0.2;
        return 1 + n * l.flicker;
    }

    private static collectLights(): LightSource[] {
        const lights: LightSource[] = [];
        if ((Lighting.isCursorLight || !Sandbox.isActive) && Number.isFinite(Mouse.canvasX) && Number.isFinite(Mouse.canvasY)) {
            lights.push({
                x: Camera.screenToWorldX(Mouse.canvasX),
                y: Camera.screenToWorldY(Mouse.canvasY),
                height: 90, radius: 560, color: Lighting.LANTERN, intensity: 2.0, flicker: 0.03, glow: 0.5, seed: 0,
            });
        }
        Buildings.all.forEach((b, i) => {
            const f = b.footprint;
            const cx = (f.left + f.right) / 2;
            if (b.type.lights) {
                b.type.lights.forEach((l, j) => lights.push({ ...l, x: cx + l.dx, y: f.bottom + l.dy, seed: i * 7.3 + j * 0.37 }));
                return;
            }
            // огонь у входа (низ основания)
            lights.push({
                x: cx, y: f.bottom + 20,
                height: 60, radius: 480, color: Lighting.FIRE, intensity: 1.4, flicker: 0.14, glow: 1, seed: i * 7.3,
            });
        });
        Units.villagers.forEach((v, i) => {
            // факел в руке
            lights.push({
                x: v.x + v.width * 0.7, y: v.y + v.height * 0.4,
                height: 50, radius: 260, color: Lighting.TORCH, intensity: 1.1, flicker: 0.2, glow: 0.7, seed: 100 + i * 3.1,
            });
        });
        return lights.concat(Lighting.extraLights);
    }

    private static get ambient(): RGB {
        const n = Lighting.nightness;
        const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v + (b[i] - v) * t) as RGB;
        return n < 0.5 ? mix([1, 1, 1], Lighting.DUSK_AMBIENT, n * 2) : mix(Lighting.DUSK_AMBIENT, Lighting.NIGHT_AMBIENT, (n - 0.5) * 2);
    }

    // ---------- WebGL ----------

    private static ensureGl(): WebGLRenderingContext | null {
        if (Lighting._gl && Lighting._glCanvas && Lighting._glCanvas.isConnected) {
            return Lighting._gl;
        }
        const main = Draw.canvas;
        if (!main || !main.parentElement) {
            return null;
        }
        const canvas = document.createElement('canvas');
        canvas.style.position = 'absolute';
        canvas.style.left = '0';
        canvas.style.top = '0';
        canvas.style.width = '100%';
        canvas.style.zIndex = '5'; //между фоном (0) и основным холстом (10)
        canvas.style.pointerEvents = 'none';
        canvas.style.display = 'none';
        main.parentElement.insertBefore(canvas, main);
        const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false });
        if (!gl) {
            console.warn('Lighting: WebGL недоступен');
            return null;
        }
        const program = Lighting.createProgram(gl);
        if (!program) {
            return null;
        }
        gl.useProgram(program);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(program, 'aUv');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        Lighting._tex = [0, 1, 2].map(i => {
            const tex = gl.createTexture()!;
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            return tex;
        });
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

        ['uBg', 'uFg', 'uNrm', 'uRes', 'uAmbient', 'uMoonDir', 'uMoon', 'uCount', 'uLightPos', 'uLightCol', 'uGlow', 'uGroundBump']
            .forEach(name => Lighting._u[name] = gl.getUniformLocation(program, name));
        gl.uniform1i(Lighting._u.uBg, 0);
        gl.uniform1i(Lighting._u.uFg, 1);
        gl.uniform1i(Lighting._u.uNrm, 2);

        Lighting._glCanvas = canvas;
        Lighting._gl = gl;
        Lighting._program = program;
        return gl;
    }

    private static createProgram(gl: WebGLRenderingContext): WebGLProgram | null {
        const vs = `
attribute vec2 aUv;
varying vec2 vUv;
void main() {
    vUv = aUv;
    gl_Position = vec4(aUv.x * 2.0 - 1.0, 1.0 - aUv.y * 2.0, 0.0, 1.0);
}`;
        const fs = `
precision highp float;
#define MAX_LIGHTS ${Lighting.MAX_LIGHTS}
varying vec2 vUv;
uniform sampler2D uBg;
uniform sampler2D uFg;
uniform sampler2D uNrm;
uniform vec2 uRes;
uniform vec3 uAmbient;
uniform vec3 uMoonDir;
uniform float uMoon;
uniform float uGroundBump;
uniform int uCount;
uniform vec4 uLightPos[MAX_LIGHTS]; // x, y (px экрана), высота, радиус
uniform vec4 uLightCol[MAX_LIGHTS]; // rgb, интенсивность
uniform float uGlow[MAX_LIGHTS];

float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }

void main() {
    vec4 bg = texture2D(uBg, vUv);
    vec4 fg = texture2D(uFg, vUv);
    vec4 nm = texture2D(uNrm, vUv);
    vec3 albedo = mix(bg.rgb, fg.rgb, fg.a);

    // нормаль земли — по рельефу яркости фона
    vec2 px = 1.0 / uRes;
    float hl = lum(texture2D(uBg, vUv - vec2(px.x, 0.0)).rgb);
    float hr = lum(texture2D(uBg, vUv + vec2(px.x, 0.0)).rgb);
    float hu = lum(texture2D(uBg, vUv - vec2(0.0, px.y)).rgb);
    float hd = lum(texture2D(uBg, vUv + vec2(0.0, px.y)).rgb);
    vec3 nGround = normalize(vec3(-(hr - hl) * uGroundBump, -(hd - hu) * uGroundBump, 1.0));

    vec3 nObj = normalize(nm.rgb * 2.0 - 1.0);
    float objW = clamp(nm.a, 0.0, 1.0) * step(0.004, fg.a);
    vec3 n = normalize(mix(nGround, nObj, objW));

    vec2 p = vUv * uRes;
    vec3 light = uAmbient * (1.0 - uMoon + uMoon * 1.6 * max(dot(n, normalize(uMoonDir)), 0.0));
    vec3 glow = vec3(0.0);
    for (int i = 0; i < MAX_LIGHTS; i++) {
        if (i >= uCount) { break; }
        vec4 lp = uLightPos[i];
        vec4 lc = uLightCol[i];
        vec2 dxy = lp.xy - p;
        // камера под 45° — пятно света на земле сплюснуто по вертикали
        float dist = length(vec2(dxy.x, dxy.y * 1.4)) / lp.w;
        float att = clamp(1.0 - dist * dist, 0.0, 1.0);
        att *= att;
        vec3 L = normalize(vec3(dxy, lp.z));
        float diff = max(dot(n, L), 0.0);
        // лёгкий блик
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(dot(n, H), 0.0), 24.0) * 0.25 * objW;
        light += lc.rgb * lc.a * att * (diff * 0.9 + 0.1 + spec);
        float g = length(dxy) / (lp.w * 0.07);
        glow += lc.rgb * uGlow[i] * exp(-g * g) * 0.9;
    }
    vec3 color = albedo * light + glow;
    gl_FragColor = vec4(color, 1.0);
}`;
        const compile = (type: number, src: string) => {
            const s = gl.createShader(type)!;
            gl.shaderSource(s, src);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
                console.error('Lighting shader:', gl.getShaderInfoLog(s));
                return null;
            }
            return s;
        };
        const v = compile(gl.VERTEX_SHADER, vs);
        const f = compile(gl.FRAGMENT_SHADER, fs);
        if (!v || !f) {
            return null;
        }
        const program = gl.createProgram()!;
        gl.attachShader(program, v);
        gl.attachShader(program, f);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('Lighting program:', gl.getProgramInfoLog(program));
            return null;
        }
        return program;
    }

    /** Скрыть WebGL-холст (день) */
    static hide(): void {
        if (Lighting._glCanvas) {
            Lighting._glCanvas.style.display = 'none';
        }
    }

    /** Собрать освещённый кадр из фона, объектов и буфера нормалей */
    static render(): void {
        const gl = Lighting.ensureGl();
        const canvas = Lighting._glCanvas;
        if (!gl || !canvas || !Lighting._normal) {
            return;
        }
        const w = Draw.canvas.width;
        const h = Draw.canvas.height;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        canvas.style.height = Draw.canvas.style.height;
        canvas.style.display = 'block';
        gl.viewport(0, 0, w, h);

        const sources: TexImageSource[] = [Draw.backgroundCanvas ?? Draw.canvas, Draw.canvas, Lighting._normal as any];
        sources.forEach((src, i) => {
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, Lighting._tex[i]);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        });

        const power = Math.max(0, Math.min(1, (Lighting.nightness - 0.2) / 0.5)); //огни зажигают в сумерках
        const z = Camera.zoom;
        const pos = new Float32Array(Lighting.MAX_LIGHTS * 4);
        const col = new Float32Array(Lighting.MAX_LIGHTS * 4);
        const glow = new Float32Array(Lighting.MAX_LIGHTS);
        let count = 0;
        if (power > 0) {
            for (const l of Lighting.collectLights()) {
                if (count >= Lighting.MAX_LIGHTS) {
                    break;
                }
                const sx = (l.x - Camera.x) * z;
                const sy = (l.y - Camera.y) * z;
                const r = l.radius * z;
                if (sx < -r || sx > w + r || sy < -r || sy > h + r) {
                    continue;
                }
                const k = Lighting.flicker(l);
                pos.set([sx, sy, l.height * z, r * (0.97 + 0.03 * k)], count * 4);
                col.set([l.color[0], l.color[1], l.color[2], l.intensity * power * k], count * 4);
                glow[count] = l.glow * power * k;
                count++;
            }
        }
        const amb = Lighting.ambient;
        gl.uniform2f(Lighting._u.uRes, w, h);
        gl.uniform3f(Lighting._u.uAmbient, amb[0], amb[1], amb[2]);
        gl.uniform3f(Lighting._u.uMoonDir, Lighting.MOON_DIR[0], Lighting.MOON_DIR[1], Lighting.MOON_DIR[2]);
        gl.uniform1f(Lighting._u.uMoon, Math.min(1, Lighting.nightness * 1.5) * 0.6);
        gl.uniform1f(Lighting._u.uGroundBump, 2.5);
        gl.uniform1i(Lighting._u.uCount, count);
        gl.uniform4fv(Lighting._u.uLightPos, pos);
        gl.uniform4fv(Lighting._u.uLightCol, col);
        gl.uniform1fv(Lighting._u.uGlow, glow);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    /** Отладка: показать буфер нормалей вместо картинки (window.__lighting.debugNormals()) */
    static get normalBuffer(): OffscreenCanvas | null {
        return Lighting._normal;
    }
}

(window as any).__lighting = Lighting;
