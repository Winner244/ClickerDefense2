import { Draw } from '../../gameSystems/Draw';
import { AudioSystem } from '../../gameSystems/AudioSystem';
import { Animal } from '../../animals/Animal';
import { Animals } from '../../animals/Animals';

import explosionSound from '../../../assets/sounds/explosion.mp3';
import arrowStrikeSound from '../../../assets/sounds/arrow_strike.mp3';
import MeteorImage from '../../../assets/img/units/heroes/effects/meteor.png'; //4 кадра: камень внизу слева, хвост вверх-вправо
import MeteorExplosionImage from '../../../assets/img/units/heroes/effects/meteor_explosion.png'; //10 кадров взрыва

type Projectile = { kind: 'projectile'; shot: 'fireball' | 'bullet'; x: number; y: number; target: Animal; damage: number; shooter: object; ms: number };
type Bolt = { kind: 'bolt'; points: { x: number; y: number }[]; ms: number; life: number };
/** Метеор волшебника: вылетает из посоха и летит в цель (tx, ty — последняя точка цели, если она погибнет по пути) */
type Meteor = { kind: 'meteor'; x: number; y: number; target: Animal; tx: number; ty: number; angle: number; ms: number; damage: number; shooter: object };
type Explosion = { kind: 'explosion'; x: number; y: number; ms: number };
type Burst = { kind: 'burst'; x: number; y: number; ms: number; life: number; radius: number; color: string };
type Beam = { kind: 'beam'; x1: number; y1: number; x2: number; y2: number; ms: number; life: number; color: string };
type Ring = { kind: 'ring'; x: number; y: number; ms: number; life: number; radius: number; color: string };
type Cloud = { kind: 'cloud'; x: number; y: number; ms: number; life: number; puffs: { dx: number; dy: number; r: number }[] };

type Effect = Projectile | Bolt | Meteor | Explosion | Burst | Beam | Ring | Cloud;

/** Эффекты умений героев: огненный шар, пуля, молния, метеор, лучи лечения, кольца бафов, тёмное облако - единичный статичный класс */
export class HeroEffects {
    private static readonly FIREBALL_SPEED: number = 1400; //px/с
    private static readonly BULLET_SPEED: number = 1600;
    private static readonly METEOR_SPEED: number = 650; //px/с — как был огненный шар
    private static readonly METEOR_FRAMES: number = 4;
    private static readonly METEOR_FRAME_MS: number = 70;
    private static readonly METEOR_WIDTH: number = 100; //как в файле
    /** Куда летит метеор на картинке (от хвоста к камню), радианы — для поворота летящего метеора волшебника */
    private static readonly METEOR_SPRITE_ANGLE: number = Math.atan2(560, -620);
    /** Камень в кадре метеора (доли кадра) — эта точка летит в цель */
    private static readonly METEOR_ROCK_X: number = 0.17;
    private static readonly METEOR_ROCK_Y: number = 0.8;
    private static readonly EXPLOSION_FRAMES: number = 10;
    private static readonly EXPLOSION_FRAME_MS: number = 65;
    private static readonly EXPLOSION_SIZE: number = 300; //кадр 200 px растянут: взрыв накрывает радиус урона
    private static readonly meteorImage: HTMLImageElement = new Image();
    private static readonly explosionImage: HTMLImageElement = new Image();
    static readonly METEOR_RADIUS: number = 170; //радиус взрыва метеора

    private static _all: Effect[] = [];

    static init(): void {
        HeroEffects._all = [];
        if (!HeroEffects.meteorImage.src) {
            HeroEffects.meteorImage.src = MeteorImage;
            HeroEffects.explosionImage.src = MeteorExplosionImage;
        }
        AudioSystem.load(explosionSound);
        AudioSystem.load(arrowStrikeSound);
    }

    static fireball(x: number, y: number, target: Animal, damage: number, shooter: object): void {
        HeroEffects._all.push({ kind: 'projectile', shot: 'fireball', x, y, target, damage, shooter, ms: 0 });
    }

    static bullet(x: number, y: number, target: Animal, damage: number, shooter: object): void {
        AudioSystem.playAt(x, y, explosionSound, 35, 1.8, true);
        HeroEffects._all.push({ kind: 'burst', x, y, ms: 0, life: 160, radius: 22, color: '255, 220, 140' });
        HeroEffects._all.push({ kind: 'projectile', shot: 'bullet', x, y, target, damage, shooter, ms: 0 });
    }

    /** Молния: мгновенный урон, ломаная линия от посоха до цели */
    static lightning(x: number, y: number, target: Animal, damage: number, shooter: object): void {
        const tx = target.centerX;
        const ty = target.centerY;
        const points = [{ x, y }];
        const steps = 9;
        for (let i = 1; i < steps; i++) {
            const k = i / steps;
            const jitter = 26 * Math.sin(k * Math.PI);
            points.push({ x: x + (tx - x) * k + (Math.random() - 0.5) * jitter * 2, y: y + (ty - y) * k + (Math.random() - 0.5) * jitter * 2 });
        }
        points.push({ x: tx, y: ty });
        HeroEffects._all.push({ kind: 'bolt', points, ms: 0, life: 280 });
        HeroEffects._all.push({ kind: 'burst', x: tx, y: ty, ms: 0, life: 300, radius: 50, color: '170, 210, 255' });
        AudioSystem.playAt(tx, ty, arrowStrikeSound, 80, 0.6, true);
        target.onMeleeHit(damage, tx, ty, shooter);
    }

    /** Метеор вылетает из посоха, летит в цель и взрывается: урон всем монстрам в радиусе */
    static meteor(x: number, y: number, target: Animal, damage: number, shooter: object): void {
        const tx = target.centerX;
        const ty = target.y + target.height * 0.8;
        HeroEffects._all.push({ kind: 'meteor', x, y, target, tx, ty, angle: Math.atan2(ty - y, tx - x), ms: 0, damage, shooter });
    }

    static healBeam(x1: number, y1: number, x2: number, y2: number): void {
        HeroEffects._all.push({ kind: 'beam', x1, y1, x2, y2, ms: 0, life: 450, color: '255, 235, 120' });
        HeroEffects._all.push({ kind: 'burst', x: x2, y: y2, ms: 0, life: 500, radius: 45, color: '255, 240, 150' });
    }

    static ring(x: number, y: number, radius: number, color: string): void {
        HeroEffects._all.push({ kind: 'ring', x, y, ms: 0, life: 900, radius, color });
    }

    static burst(x: number, y: number, radius: number, color: string, life: number = 400): void {
        HeroEffects._all.push({ kind: 'burst', x, y, ms: 0, life, radius, color });
    }

    /** Тёмное облако (телепорт тёмного эльфа) */
    static darkCloud(x: number, y: number): void {
        const puffs = Array.from({ length: 9 }, () => ({ dx: (Math.random() - 0.5) * 90, dy: -Math.random() * 120, r: 25 + Math.random() * 25 }));
        HeroEffects._all.push({ kind: 'cloud', x, y, ms: 0, life: 900, puffs });
    }

    static logic(drawsDiffMs: number): void {
        const next: Effect[] = [];
        for (const e of HeroEffects._all) {
            e.ms += drawsDiffMs;
            switch (e.kind) {
                case 'projectile': {
                    const t = e.target;
                    if (t.isDowned || t.isRemoved || t.isTamed) {
                        continue; //цель уже убита — снаряд гаснет
                    }
                    const tx = t.centerX;
                    const ty = t.centerY;
                    const dist = Math.hypot(tx - e.x, ty - e.y);
                    const step = (e.shot === 'fireball' ? HeroEffects.FIREBALL_SPEED : HeroEffects.BULLET_SPEED) * drawsDiffMs / 1000;
                    if (dist <= step + 10) {
                        t.onMeleeHit(e.damage, tx, ty, e.shooter);
                        if (e.shot === 'fireball') {
                            next.push({ kind: 'burst', x: tx, y: ty, ms: 0, life: 380, radius: 60, color: '255, 140, 40' });
                            AudioSystem.playAt(tx, ty, explosionSound, 40, 1.4, true);
                        }
                        continue;
                    }
                    e.x += (tx - e.x) / dist * step;
                    e.y += (ty - e.y) / dist * step;
                    next.push(e);
                    continue;
                }
                case 'meteor': {
                    const t = e.target;
                    if (!t.isDowned && !t.isRemoved && !t.isTamed) {
                        e.tx = t.centerX; //летит за целью, пока она жива
                        e.ty = t.y + t.height * 0.8;
                    }
                    const dist = Math.hypot(e.tx - e.x, e.ty - e.y);
                    const step = HeroEffects.METEOR_SPEED * drawsDiffMs / 1000;
                    if (dist > 0.5) {
                        e.angle = Math.atan2(e.ty - e.y, e.tx - e.x);
                    }
                    if (dist <= step + 10) {
                        HeroEffects.explodeMeteor(e);
                        next.push({ kind: 'explosion', x: e.tx, y: e.ty, ms: 0 });
                        next.push({ kind: 'burst', x: e.tx, y: e.ty, ms: 0, life: 400, radius: HeroEffects.METEOR_RADIUS, color: '255, 140, 40' });
                        continue;
                    }
                    e.x += (e.tx - e.x) / dist * step;
                    e.y += (e.ty - e.y) / dist * step;
                    next.push(e);
                    continue;
                }
                case 'explosion':
                    if (e.ms < HeroEffects.EXPLOSION_FRAMES * HeroEffects.EXPLOSION_FRAME_MS) {
                        next.push(e);
                    }
                    continue;
                default:
                    if (e.ms < e.life) {
                        next.push(e);
                    }
            }
        }
        HeroEffects._all = next;
    }

    private static explodeMeteor(e: Meteor): void {
        AudioSystem.playAt(e.tx, e.ty, explosionSound, 100, 1, true);
        Animals.all
            .filter(a => a.isPredator && !a.isTamed && !a.isDowned && !a.isRemoved
                && Math.hypot(a.centerX - e.tx, a.y + a.height * 0.8 - e.ty) <= HeroEffects.METEOR_RADIUS + a.width * 0.3)
            .forEach(a => a.onMeleeHit(e.damage, a.centerX, a.centerY, e.shooter));
    }

    /** Рисуется поверх мира без затемнения ночью (эффекты светятся сами) */
    static draw(): void {
        const ctx = Draw.ctx;
        ctx.save();
        for (const e of HeroEffects._all) {
            switch (e.kind) {
                case 'projectile':
                    if (e.shot === 'fireball') {
                        //огненный шар волшебника — маленький метеор, повёрнутый по направлению полёта
                        const angle = Math.atan2(e.target.centerY - e.y, e.target.centerX - e.x);
                        HeroEffects.drawGlow(ctx, e.x, e.y, 28, '255, 150, 40', 0.7);
                        HeroEffects.drawMeteorSprite(ctx, e.x, e.y, e.ms, angle - HeroEffects.METEOR_SPRITE_ANGLE, 0.6); //обычная атака — мельче заклинания
                    }
                    else {
                        HeroEffects.drawGlow(ctx, e.x, e.y, 7, '255, 230, 160', 1);
                    }
                    break;
                case 'bolt': {
                    const alpha = 1 - e.ms / e.life;
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.lineJoin = 'round';
                    [[10, `rgba(120, 170, 255, ${alpha * 0.45})`], [3, `rgba(235, 245, 255, ${alpha})`]].forEach(([w, c]) => {
                        ctx.beginPath();
                        e.points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
                        ctx.lineWidth = w as number;
                        ctx.strokeStyle = c as string;
                        ctx.stroke();
                    });
                    ctx.globalCompositeOperation = 'source-over';
                    break;
                }
                case 'meteor':
                    HeroEffects.drawGlow(ctx, e.x, e.y, 34, '255, 140, 40', 0.8);
                    HeroEffects.drawMeteorSprite(ctx, e.x, e.y, e.ms, e.angle - HeroEffects.METEOR_SPRITE_ANGLE);
                    break;
                case 'explosion': {
                    const img = HeroEffects.explosionImage;
                    if (img.complete && img.width > 0) {
                        const n = HeroEffects.EXPLOSION_FRAMES;
                        const fw = img.width / n;
                        const frame = Math.min(n - 1, Math.floor(e.ms / HeroEffects.EXPLOSION_FRAME_MS));
                        const size = HeroEffects.EXPLOSION_SIZE;
                        const h = size * img.height / fw;
                        ctx.drawImage(img, fw * frame, 0, fw, img.height, e.x - size / 2, e.y - h * 0.6, size, h);
                    }
                    break;
                }
                case 'burst': {
                    const k = e.ms / e.life;
                    HeroEffects.drawGlow(ctx, e.x, e.y, e.radius * (0.6 + 0.6 * k), e.color, 1 - k);
                    break;
                }
                case 'beam': {
                    const alpha = 1 - e.ms / e.life;
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.lineCap = 'round';
                    [[16, 0.35], [5, 1]].forEach(([w, a]) => {
                        ctx.beginPath();
                        ctx.moveTo(e.x1, e.y1);
                        ctx.lineTo(e.x2, e.y2);
                        ctx.lineWidth = w;
                        ctx.strokeStyle = `rgba(${e.color}, ${alpha * a})`;
                        ctx.stroke();
                    });
                    ctx.globalCompositeOperation = 'source-over';
                    break;
                }
                case 'ring': {
                    const k = e.ms / e.life;
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.beginPath();
                    ctx.ellipse(e.x, e.y, e.radius * k, e.radius * k * 0.5, 0, 0, Math.PI * 2);
                    ctx.lineWidth = 10 * (1 - k) + 2;
                    ctx.strokeStyle = `rgba(${e.color}, ${1 - k})`;
                    ctx.stroke();
                    ctx.globalCompositeOperation = 'source-over';
                    break;
                }
                case 'cloud': {
                    const k = e.ms / e.life;
                    const alpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
                    e.puffs.forEach(p => {
                        const r = p.r * (0.7 + k * 0.8);
                        const g = ctx.createRadialGradient(e.x + p.dx, e.y + p.dy - k * 30, 0, e.x + p.dx, e.y + p.dy - k * 30, r);
                        g.addColorStop(0, `rgba(30, 10, 45, ${0.85 * alpha})`);
                        g.addColorStop(1, 'rgba(30, 10, 45, 0)');
                        ctx.fillStyle = g;
                        ctx.beginPath();
                        ctx.arc(e.x + p.dx, e.y + p.dy - k * 30, r, 0, Math.PI * 2);
                        ctx.fill();
                    });
                    break;
                }
            }
        }
        ctx.restore();
    }

    /** Кадр метеора: камень — в точке (x, y), поворот rotation (0 — как на картинке: летит вниз-влево) */
    private static drawMeteorSprite(ctx: CanvasRenderingContext2D, x: number, y: number, ms: number, rotation: number, scale: number = 1): void {
        const img = HeroEffects.meteorImage;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const n = HeroEffects.METEOR_FRAMES;
        const fw = img.width / n;
        const frame = Math.floor(ms / HeroEffects.METEOR_FRAME_MS) % n;
        const w = HeroEffects.METEOR_WIDTH * scale;
        const h = w * img.height / fw;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rotation);
        ctx.drawImage(img, fw * frame, 0, fw, img.height, -w * HeroEffects.METEOR_ROCK_X, -h * HeroEffects.METEOR_ROCK_Y, w, h);
        ctx.restore();
    }

    /** Светящееся пятно (аддитивно) */
    static drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, alpha: number): void {
        if (alpha <= 0 || radius <= 0) {
            return;
        }
        const prev = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
        g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
        g.addColorStop(0.4, `rgba(${rgb}, ${alpha * 0.5})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = prev;
    }
}
