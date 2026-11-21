import { ImageHandler } from "../ImageHandler";
import { Animal } from "./Animal";
import { Helper } from "../helpers/Helper";
import { ResourceCollected } from "../resources/collected/ResourceCollected";
import { ResourceMined } from "../resources/mined/ResourceMined";
import { Bush } from "../resources/mined/Bush"; //кусты проходимы
import { Buildings } from "../buildings/Buildings";

import ImageInitial from '../../assets/img/animals/hare/initial.png';
import ImageRunning from '../../assets/img/animals/hare/running.png';
import ImageEating from '../../assets/img/animals/hare/eating.png';
import ImageEatingStart from '../../assets/img/animals/hare/eatingStart.png';
import ImageDead from '../../assets/img/animals/hare/dead.png';

import { IAnimalImages, IAnimalAnimations, AnimalAnimationsHelper } from "../../models/CollectionImages";
import { State } from "../../models/State";

type HareStage = 'idle' | 'eatingStart' | 'eating' | 'eatingEnd' | 'hopping' | 'fleeing';

/**
 * Мирное животное: Заяц.
 * Цикл жизни: сидит -> щиплет травку -> короткие прыжки по округе -> снова сидит.
 * При ударе по нему убегает далеко и быстро, потом успокаивается.
 */
export class Hare extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    static readonly EDITOR_IMAGE_URL: string = ImageInitial;

    static readonly DEFAULT_RADIUS: number = 260;
    static readonly HEALTH: number = 1; //умирает с одной стрелы (урон 1) и одного укуса волка (урон 2)
    static readonly DISPLAY_WIDTH_PX: number = 90;

    static readonly HOP_SPEED: number = 110;
    static readonly FLEE_SPEED: number = 320;

    radius: number;

    protected deadBodyShiftDown: number = 0.5; //туша: низ на уровне лап сидящего зайца (лапы у нижнего края рамки)

    private readonly _spawnX: number;
    private readonly _spawnY: number;

    private _stage: HareStage = 'idle';
    private _stageMs: number = 0; //сколько осталось в текущей стадии (для idle/eating)
    private _hopsLeft: number = 0; //сколько прыжков осталось в серии
    private _targetX: number | null = null;
    private _targetY: number | null = null;

    private static readonly imageCollection: IAnimalImages[] = [];

    get width(): number {
        return Hare.DISPLAY_WIDTH_PX * this.scale;
    }

    get height(): number {
        const img = this.image;
        const imgW = img?.width || 0;
        const imgH = img?.height || 0;
        if (imgW <= 0 || imgH <= 0) {
            return Hare.DISPLAY_WIDTH_PX * this.scale;
        }
        return Hare.DISPLAY_WIDTH_PX * this.scale / imgW * imgH;
    }

    private static pickRandomCollections(): [IAnimalImages, IAnimalAnimations] {
        const images = Hare.imageCollection[0];
        // eating 220мс/кадр, eatingStart 70мс/кадр, walking (прыжки) 110мс/кадр
        const animations = AnimalAnimationsHelper.toAnimals(images, 220, 70, 100, 100, 110, 90);
        return [images, animations];
    }

    constructor(x: number, y: number, radius: number = Hare.DEFAULT_RADIUS) {
        super(x, y, Hare.name, ...Hare.pickRandomCollections(), Hare.HEALTH, Hare.HOP_SPEED, Hare.imageHandler);
        this.meatAmount = 5;
        this.fleeSpeed = Hare.FLEE_SPEED;

        this._spawnX = x;
        this._spawnY = y;
        this.radius = radius;
        this.isLeft = Helper.getRandom(0, 1) === 0;
        this._stageMs = Helper.getRandom(500, 2500);

        this.states['eatingStart'] = new State('eatingStart', this.animationsCollection.animationEatingStart);
        this.states['eating'] = new State('eating', this.animationsCollection.animationEating);
        this.states['eatingEnd'] = new State('eatingEnd', this.animationsCollection.animationEatingStart);
        this.states['walking'] = new State('walking', this.animationsCollection.animationWalking);
    }

    static init(): void {
        if (Hare.imageHandler.isEmpty && !Hare.imageCollection.length) {
            const empty = () => ({ image: new Image(), frames: 0 });
            const running = () => ({ image: new Image(), frames: 5 });
            Hare.imageCollection.push({
                initialImage: new Image(),
                deadImage: new Image(),
                imageEatingStart: { image: new Image(), frames: 6 },
                imageEating: { image: new Image(), frames: 2 },
                imageLooking: empty(),
                imageHearing: empty(),
                imageWalking: {
                    imageTop: running(), imageBottom: running(), imageLeft: running(),
                    imageLeftTop: running(), imageLeftBottom: running(),
                },
                imageRunning: {
                    imageTop: empty(), imageBottom: empty(), imageLeft: empty(),
                    imageLeftTop: empty(), imageLeftBottom: empty(),
                },
            });

            Hare.imageCollection.forEach(images => {
                Hare.imageHandler.new(images.initialImage).src = ImageInitial;
                Hare.imageHandler.new(images.deadImage!).src = ImageDead;
                Hare.imageHandler.new(images.imageEatingStart.image).src = ImageEatingStart;
                Hare.imageHandler.new(images.imageEating.image).src = ImageEating;
                const w = images.imageWalking;
                [w.imageTop, w.imageBottom, w.imageLeft, w.imageLeftTop, w.imageLeftBottom]
                    .forEach(x => Hare.imageHandler.new(x.image).src = ImageRunning);
            });
        }
    }

    protected getHome(): { x: number; y: number; radius: number } {
        return { x: this._spawnX + this.width / 2, y: this._spawnY + this.height / 2, radius: this.radius };
    }

    protected onFleeEnd(): void {
        this._targetX = this._targetY = null;
        this.toIdle(2000, 4000); //отдышаться
    }

    /** Строения непроходимы: проверяем по лапам (низ спрайта) */
    private isBlockedByBuilding(px: number, py: number): boolean {
        return Buildings.isPointBlocked(px, py + this.height * 0.35);
    }

    private isBlocked(px: number, py: number, resourcesMined: ResourceMined[]): boolean {
        if (this.isBlockedByBuilding(px, py)) {
            return true;
        }
        return resourcesMined.filter(r => !(r instanceof Bush)).some(r => {
            const b = r.obstacleRect;
            return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
        });
    }

    private setTarget(tx: number, ty: number): void {
        this._targetX = tx;
        this._targetY = ty;
        if (Math.abs(tx - this.centerX) >= 1) {
            this.isLeft = tx < this.centerX;
        }
        this.animationsCollection.animationWalking.restart();
    }

    /** Один короткий прыжок в случайную сторону, но не дальше радиуса от точки появления */
    private startHop(resourcesMined: ResourceMined[]): boolean {
        const homeX = this._spawnX + this.width / 2;
        const homeY = this._spawnY + this.height / 2;
        for (let attempt = 0; attempt < 10; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = Helper.getRandom(35, 80);
            let tx = this.centerX + Math.cos(angle) * dist;
            let ty = this.centerY + Math.sin(angle) * dist * 0.6;
            // тянемся к дому, если ушли далеко
            if (Math.hypot(tx - homeX, ty - homeY) > this.radius) {
                tx = this.centerX + (homeX - this.centerX) * 0.3;
                ty = this.centerY + (homeY - this.centerY) * 0.3;
            }
            if (!this.isBlocked(tx, ty, resourcesMined)) {
                this.setTarget(tx, ty);
                this._stage = 'hopping';
                return true;
            }
        }
        return false;
    }

    /** true — ещё в пути */
    private move(drawsDiffMs: number, resourcesMined: ResourceMined[], ignoreObstacles: boolean): boolean {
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
        // при бегстве деревья не мешают, а строения — да
        if (ignoreObstacles ? this.isBlockedByBuilding(nx, ny) : this.isBlocked(nx, ny, resourcesMined)) {
            this._targetX = this._targetY = null;
            return false;
        }
        this.x = nx - this.width / 2;
        this.y = ny - this.height / 2;
        return true;
    }

    private toIdle(minMs: number, maxMs: number): void {
        this._stage = 'idle';
        this._stageMs = Helper.getRandom(minMs, maxMs);
        this.speed = Hare.HOP_SPEED;
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.logicBase(drawsDiffMs);
        if (this.huntLogic(drawsDiffMs)) {
            return;
        }
        const eatingStartMs = this.animationsCollection.animationEatingStart.durationMs;

        switch (this._stage) {
            case 'idle':
                this.currentState = null; //сидит
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0) {
                    // 60% — поесть травки, 40% — серия прыжков
                    if (Helper.getRandom(0, 9) < 6) {
                        this._stage = 'eatingStart';
                        this._stageMs = eatingStartMs;
                        this.animationsCollection.animationEatingStart.restart();
                    }
                    else {
                        this._hopsLeft = Helper.getRandom(2, 6);
                        if (!this.startHop(resourcesMined)) {
                            this.toIdle(500, 1500);
                        }
                    }
                }
                break;

            case 'eatingStart':
                this.currentState = this.states['eatingStart'];
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0) {
                    this._stage = 'eating';
                    this._stageMs = Helper.getRandom(1500, 4000);
                }
                break;

            case 'eating':
                this.currentState = this.states['eating'];
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0) {
                    this._stage = 'eatingEnd';
                    this._stageMs = eatingStartMs;
                    this.animationsCollection.animationEatingStart.restart();
                }
                break;

            case 'eatingEnd':
                this.currentState = this.states['eatingEnd'];
                this._stageMs -= drawsDiffMs;
                if (this._stageMs <= 0) {
                    this.toIdle(800, 3000);
                }
                break;

            case 'hopping':
                this.currentState = this.states['walking'];
                if (!this.move(drawsDiffMs, resourcesMined, false)) {
                    this._hopsLeft--;
                    if (this._hopsLeft <= 0 || !this.startHop(resourcesMined)) {
                        this.toIdle(1000, 3500);
                    }
                }
                break;

            case 'fleeing':
                this.currentState = this.states['walking'];
                if (!this.move(drawsDiffMs, resourcesMined, true)) {
                    this.toIdle(2000, 4000); //отдышаться
                }
                break;
        }
    }
}
Object.defineProperty(Hare, "name", { value: 'Hare', writable: false }); //fix production minification class names
