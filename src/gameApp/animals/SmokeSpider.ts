import { ImageHandler } from "../ImageHandler";
import { Animal, DirectionalImages } from "./Animal";
import { Helper } from "../helpers/Helper";
import { Draw } from "../gameSystems/Draw";
import { ResourceCollected } from "../resources/collected/ResourceCollected";
import { ResourceMined } from "../resources/mined/ResourceMined";
import { Bush } from "../resources/mined/Bush"; //кусты проходимы
import { Buildings } from "../buildings/Buildings";

import ImageInitial from '../../assets/img/monsters/smokespider/initial.png';
import ImageWalkLeft from '../../assets/img/monsters/smokespider/walk_left.png';
import ImageWalkFrontLeft from '../../assets/img/monsters/smokespider/walk_frontleft.png';
import ImageWalkFront from '../../assets/img/monsters/smokespider/walk_front.png';
import ImageWalkBackLeft from '../../assets/img/monsters/smokespider/walk_backleft.png';
import ImageWalkBack from '../../assets/img/monsters/smokespider/walk_back.png';
import ImageIdleLeft from '../../assets/img/monsters/smokespider/idle_left.png';
import ImageIdleFrontLeft from '../../assets/img/monsters/smokespider/idle_frontleft.png';
import ImageIdleFront from '../../assets/img/monsters/smokespider/idle_front.png';
import ImageIdleBackLeft from '../../assets/img/monsters/smokespider/idle_backleft.png';
import ImageIdleBack from '../../assets/img/monsters/smokespider/idle_back.png';

import { IAnimalImages, IAnimalAnimations, AnimalAnimationsHelper } from "../../models/CollectionImages";

type SmokeSpiderStage = 'idle' | 'walking';

/** Клуб дыма над пауком (координаты мира) */
type SmokePuff = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    ageMs: number;
    lifeMs: number;
    r0: number;
    r1: number;
};

/**
 * Монстр: паук из чёрного дыма с красными глазами.
 * Бродит быстрыми перебежками вокруг точки появления. Дым «кипит» по всему телу в кадрах
 * (scripts/spider_warp.py — ходьба и стойка по 5 ракурсам), сверху от тела поднимаются клубы дыма (рисуются в коде).
 * Убитый не оставляет туши — рассеивается дымом.
 */
export class SmokeSpider extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    static readonly EDITOR_IMAGE_URL: string = ImageInitial;

    static readonly DEFAULT_RADIUS: number = 320;
    /** Ширина ячейки листов (scripts/spider_sheet.py): кадры рисуются 1:1 */
    static readonly DISPLAY_WIDTH_PX: number = 179;
    static readonly WALK_SPEED: number = 150; //быстрая ходьба
    static readonly RUN_SPEED: number = 260;
    static readonly FRAMES: number = 8;
    static readonly WALK_FRAME_MS: number = 70;
    static readonly RUN_FRAME_MS: number = 45;
    static readonly IDLE_FRAME_MS: number = 110; //дым «кипит» медленнее, чем при ходьбе
    private static readonly DISSIPATE_MS: number = 900; //убитый рассеивается
    private static readonly PUFFS_PER_SECOND: number = 9;

    private static readonly DIRECTIONAL_URLS = {
        walking: { left: ImageWalkLeft, frontLeft: ImageWalkFrontLeft, front: ImageWalkFront, backLeft: ImageWalkBackLeft, back: ImageWalkBack },
        idle: { left: ImageIdleLeft, frontLeft: ImageIdleFrontLeft, front: ImageIdleFront, backLeft: ImageIdleBackLeft, back: ImageIdleBack },
    };
    private static readonly directionalImages: { walking: DirectionalImages; idle: DirectionalImages } = {
        walking: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
        idle: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() },
    };
    private static readonly imageCollection: IAnimalImages[] = [];

    radius: number;

    private readonly _spawnX: number;
    private readonly _spawnY: number;
    private _stage: SmokeSpiderStage = 'idle';
    private _stageMs: number = 0;
    private _targetX: number | null = null;
    private _targetY: number | null = null;
    private _dissipateMs: number = 0;
    private _puffs: SmokePuff[] = [];
    private _puffAccMs: number = 0;

    get width(): number {
        return SmokeSpider.DISPLAY_WIDTH_PX * this.scale;
    }

    get height(): number {
        const img = this.image;
        if (!img?.width || !img?.height) {
            return SmokeSpider.DISPLAY_WIDTH_PX * this.scale;
        }
        return SmokeSpider.DISPLAY_WIDTH_PX * this.scale / img.width * img.height;
    }

    private static pickCollections(): [IAnimalImages, IAnimalAnimations] {
        const images = SmokeSpider.imageCollection[0];
        return [images, AnimalAnimationsHelper.toAnimals(images)];
    }

    constructor(x: number, y: number, radius: number = SmokeSpider.DEFAULT_RADIUS) {
        super(x, y, SmokeSpider.name, ...SmokeSpider.pickCollections(), Animal.HUNT_HITS, SmokeSpider.WALK_SPEED, SmokeSpider.imageHandler);
        this.fleeSpeed = SmokeSpider.RUN_SPEED;
        this._spawnX = x;
        this._spawnY = y;
        this.radius = radius;
        this.isLeft = Helper.getRandom(0, 1) === 0;
        this._stageMs = Helper.getRandom(300, 1500);

        const f = SmokeSpider.FRAMES;
        this.directional.walking = Animal.makeDirectional(SmokeSpider.directionalImages.walking, f, SmokeSpider.WALK_FRAME_MS);
        this.directional.running = Animal.makeDirectional(SmokeSpider.directionalImages.walking, f, SmokeSpider.RUN_FRAME_MS);
        this.directional.idle = Animal.makeDirectional(SmokeSpider.directionalImages.idle, f, SmokeSpider.IDLE_FRAME_MS);
    }

    static init(): void {
        if (SmokeSpider.imageHandler.isEmpty && !SmokeSpider.imageCollection.length) {
            const empty = () => ({ image: new Image(), frames: 0 });
            const sides = () => ({ imageTop: empty(), imageBottom: empty(), imageLeft: empty(), imageLeftTop: empty(), imageLeftBottom: empty() });
            SmokeSpider.imageCollection.push({
                initialImage: new Image(),
                imageEatingStart: empty(),
                imageEating: empty(),
                imageLooking: empty(),
                imageHearing: empty(),
                imageWalking: sides(),
                imageRunning: sides(),
            });
            SmokeSpider.imageHandler.new(SmokeSpider.imageCollection[0].initialImage).src = ImageInitial;
            (['walking', 'idle'] as const).forEach(kind => {
                const images = SmokeSpider.directionalImages[kind];
                const urls = SmokeSpider.DIRECTIONAL_URLS[kind];
                (Object.keys(images) as (keyof DirectionalImages)[]).forEach(view => {
                    SmokeSpider.imageHandler.new(images[view]).src = urls[view];
                });
            });
        }
    }

    /** Жители не охотятся на него сами: мяса нет */
    get isAutoHuntExcluded(): boolean {
        return true;
    }

    protected getHome(): { x: number; y: number; radius: number } {
        return { x: this._spawnX + this.width / 2, y: this._spawnY + this.height / 2, radius: this.radius };
    }

    protected onFleeEnd(): void {
        this._targetX = this._targetY = null;
        this.toIdle(600, 1500);
    }

    /** Убит — не падает тушей, а рассеивается */
    protected fallDown(): void {
        super.fallDown();
        this.angle = 0;
        this._dissipateMs = SmokeSpider.DISSIPATE_MS;
        for (let i = 0; i < 18; i++) {
            this.spawnPuff(true);
        }
    }

    private toIdle(minMs: number, maxMs: number): void {
        this._stage = 'idle';
        this._stageMs = Helper.getRandom(minMs, maxMs);
        this.speed = SmokeSpider.WALK_SPEED;
    }

    /** Ноги — нижняя часть тела: по ним проверяем строения */
    private isBlocked(px: number, py: number, resourcesMined: ResourceMined[]): boolean {
        if (Buildings.isPointBlocked(px, py + this.height * 0.3)) {
            return true;
        }
        return resourcesMined.filter(r => !(r instanceof Bush)).some(r => {
            const b = r.obstacleRect;
            return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
        });
    }

    /** Перебежка в случайную точку неподалёку, не дальше радиуса от точки появления */
    private startWalk(resourcesMined: ResourceMined[]): boolean {
        const home = this.getHome();
        for (let attempt = 0; attempt < 10; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = Helper.getRandom(90, 240);
            let tx = this.centerX + Math.cos(angle) * dist;
            let ty = this.centerY + Math.sin(angle) * dist * 0.7;
            if (Math.hypot(tx - home.x, ty - home.y) > home.radius) {
                tx = this.centerX + (home.x - this.centerX) * 0.5;
                ty = this.centerY + (home.y - this.centerY) * 0.5;
            }
            if (!this.isBlocked(tx, ty, resourcesMined)) {
                this._targetX = tx;
                this._targetY = ty;
                this._stage = 'walking';
                return true;
            }
        }
        return false;
    }

    /** true — ещё идёт */
    private move(drawsDiffMs: number, resourcesMined: ResourceMined[]): boolean {
        if (this._targetX === null || this._targetY === null) {
            return false;
        }
        const step = this.speed * drawsDiffMs / 1000;
        const dx = this._targetX - this.centerX;
        const dy = this._targetY - this.centerY;
        const dist = Math.hypot(dx, dy);
        if (dist <= step) {
            this.x = this._targetX - this.width / 2;
            this.y = this._targetY - this.height / 2;
            this._targetX = this._targetY = null;
            return false;
        }
        const nx = this.centerX + dx / dist * step;
        const ny = this.centerY + dy / dist * step;
        if (this.isBlocked(nx, ny, resourcesMined)) {
            this._targetX = this._targetY = null;
            return false;
        }
        this.x = nx - this.width / 2;
        this.y = ny - this.height / 2;
        return true;
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }
        this.puffsLogic(drawsDiffMs);
        if (this.isDowned) {
            this._dissipateMs -= drawsDiffMs;
            if (this._dissipateMs <= 0 && !this._puffs.length) {
                this.isDead = true; //рассеялся — убрать с карты
            }
            return;
        }
        super.logicBase(drawsDiffMs);
        if (this.huntLogic(drawsDiffMs)) {
            this._stage = 'walking'; //убегает после попадания — рисуем перебежку
            return;
        }
        switch (this._stage) {
            case 'idle':
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0 && !this.startWalk(resourcesMined)) {
                    this.toIdle(400, 1200);
                }
                break;
            case 'walking':
                if (!this.move(drawsDiffMs, resourcesMined)) {
                    this.toIdle(500, 2200);
                }
                break;
        }
    }

    manualLogic(drawsDiffMs: number): void {
        super.manualLogic(drawsDiffMs);
        this.puffsLogic(drawsDiffMs);
    }

    // ---------- клубы дыма ----------

    private spawnPuff(isBurst: boolean = false): void {
        // из тела: эллипс вокруг центра туловища (вид сверху сжат по вертикали)
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random());
        const s = this.scale;
        this._puffs.push({
            x: this.centerX + Math.cos(a) * r * this.width * (isBurst ? 0.35 : 0.22),
            y: this.centerY + Math.sin(a) * r * this.height * (isBurst ? 0.3 : 0.18) - this.height * 0.08,
            vx: (Math.random() - 0.5) * (isBurst ? 50 : 14) * s,
            vy: -(isBurst ? 20 + Math.random() * 30 : 14 + Math.random() * 16) * s,
            ageMs: 0,
            lifeMs: isBurst ? 700 + Math.random() * 600 : 1100 + Math.random() * 900,
            r0: (isBurst ? 9 : 5 + Math.random() * 4) * s,
            r1: (isBurst ? 26 : 13 + Math.random() * 8) * s,
        });
    }

    private puffsLogic(drawsDiffMs: number): void {
        const dt = drawsDiffMs / 1000;
        this._puffs.forEach(p => {
            p.ageMs += drawsDiffMs;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 0.98;
        });
        this._puffs = this._puffs.filter(p => p.ageMs < p.lifeMs);
        if (this.isDowned || this.isRemoved) {
            return;
        }
        this._puffAccMs += drawsDiffMs;
        const every = 1000 / SmokeSpider.PUFFS_PER_SECOND;
        while (this._puffAccMs >= every) {
            this._puffAccMs -= every;
            this.spawnPuff();
        }
    }

    private drawPuffs(): void {
        if (!this._puffs.length) {
            return;
        }
        const ctx = Draw.ctx;
        ctx.save();
        this._puffs.forEach(p => {
            const t = p.ageMs / p.lifeMs;
            const r = p.r0 + (p.r1 - p.r0) * t;
            const alpha = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.05)) * (1 - t); //проявляется и тает
            if (alpha <= 0.01) {
                return;
            }
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, `rgba(18, 16, 20, ${alpha})`);
            g.addColorStop(0.6, `rgba(22, 20, 24, ${alpha * 0.55})`);
            g.addColorStop(1, 'rgba(25, 22, 28, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
    }

    // ---------- отрисовка ----------

    draw(drawsDiffMs: number): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }
        if (this.isDowned) {
            const k = Math.max(0, this._dissipateMs / SmokeSpider.DISSIPATE_MS);
            if (k > 0) {
                Draw.ctx.save();
                Draw.ctx.globalAlpha *= k;
                this.drawMoving(drawsDiffMs, 'idle');
                Draw.ctx.restore();
            }
            this.drawPuffs();
            return;
        }
        const m = this.manual;
        if (m && !m.isMoving && m.pose === 'idle') {
            this.drawMoving(drawsDiffMs, 'idle'); //стоит в песочнице — дым всё равно шевелится
            this.drawStuckArrows();
            this.drawHealth();
        }
        else if (!this.drawManual(drawsDiffMs)) {
            const isMoving = this._stage === 'walking' && !this.manual;
            this.drawMoving(drawsDiffMs, isMoving ? (this.isFleeing ? 'running' : 'walking') : 'idle');
            this.drawStuckArrows();
            this.drawHealth();
        }
        this.drawPuffs();
    }
}
Object.defineProperty(SmokeSpider, "name", { value: 'SmokeSpider', writable: false }); //fix production minification class names
