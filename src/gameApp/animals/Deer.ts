import { ImageHandler } from "../ImageHandler";
import { Animal, DirectionalImages } from "./Animal";
import { Helper } from "../helpers/Helper";
import { ResourceCollected } from "../resources/collected/ResourceCollected";
import { ResourceMined } from "../resources/mined/ResourceMined";
import { Bush } from "../resources/mined/Bush"; //кусты проходимы
import { Buildings } from "../buildings/Buildings";

import ImageInitial1 from '../../assets/img/animals/deer/initial1.png';
import ImageWalking from '../../assets/img/animals/deer/walking/walking.png';

import ImageEating from '../../assets/img/animals/deer/eating/eating.png';

import ImageEatingStart from '../../assets/img/animals/deer/eatingStart/eatingStart.png';
import ImageWalkLeft from '../../assets/img/animals/deer/walk_left.png';
import ImageWalkFrontLeft from '../../assets/img/animals/deer/walk_front_left.png';
import ImageWalkFront from '../../assets/img/animals/deer/walk_front.png';
import ImageWalkBackLeft from '../../assets/img/animals/deer/walk_back_left.png';
import ImageWalkBack from '../../assets/img/animals/deer/walk_back.png';
import ImageDead from '../../assets/img/animals/deer/dead.png';
import ImageRunLeft from '../../assets/img/animals/deer/run_left.png';
import ImageRunFrontLeft from '../../assets/img/animals/deer/run_front_left.png';
import ImageRunFront from '../../assets/img/animals/deer/run_front.png';
import ImageRunBackLeft from '../../assets/img/animals/deer/run_back_left.png';
import ImageRunBack from '../../assets/img/animals/deer/run_back.png';
import { IAnimalImages, IAnimalAnimations, AnimalAnimationsHelper } from "../../models/CollectionImages";
import { State } from "../../models/State";


/** Мирное животное: Оленёнок */
export class Deer extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    /** Ходьба [шаг, стоит, шаг, стоит] и бег [галоп вытянут, собран] по ракурсам, правая сторона зеркалится */
    private static readonly DIRECTIONAL_URLS = { walking: { left: ImageWalkLeft, frontLeft: ImageWalkFrontLeft, front: ImageWalkFront, backLeft: ImageWalkBackLeft, back: ImageWalkBack }, running: { left: ImageRunLeft, frontLeft: ImageRunFrontLeft, front: ImageRunFront, backLeft: ImageRunBackLeft, back: ImageRunBack } };
    private static readonly directionalImages: { walking: DirectionalImages; running: DirectionalImages } = { walking: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() }, running: { left: new Image(), frontLeft: new Image(), front: new Image(), backLeft: new Image(), back: new Image() } };
    static readonly EDITOR_IMAGE_URL: string = ImageInitial1;

    static readonly DEFAULT_RADIUS: number = 220;
    static readonly DISPLAY_WIDTH_PX: number = 150;

    radius: number;
    protected deadBodyShiftBack: number = 0; //туша лежит на боку поперёк, вид сверху под 45°
    protected deadBodyShiftDown: number = 0.695; //туша: низ на уровне копыт стоящего оленя
    protected deadBodyRotationCcw: number = 0; //картинка уже лежит горизонтально

    private readonly _spawnX: number;
    private readonly _spawnY: number;

    private _eatingLoopStage: 'eatingStart' | 'eating' | 'eatingEnd' | 'wait' = 'eatingStart';
    private _eatingLoopWaitMs: number = 0;
    private _eatingLoopHoldLastMs: number = 0;
    private _eatingStartFrameTimeAccMs: number = 0;
    private _walkTargetX: number | null = null;
    private _walkTargetY: number | null = null;
    private _walkDirection: -1 | 0 | 1 = 0;
    private _eatingAction: 'none' | 'idle' | 'walking' = 'none';

    get width(): number {
        return Deer.DISPLAY_WIDTH_PX * this.scale;
    }

    get height(): number {
        const img = this.image;
        const imgW = img?.width || 0;
        const imgH = img?.height || 0;
        if (imgW <= 0 || imgH <= 0) {
            return Deer.DISPLAY_WIDTH_PX * this.scale;
        }
        return Deer.DISPLAY_WIDTH_PX * this.scale / imgW * imgH;
    }

    private static readonly imageCollection: IAnimalImages[] = []; //коллекция изображений для разных вариаций оленёнка

    // IMPORTANT: animations are stateful (timers/frames), so each Deer instance must have its own
    // Animation objects. Do NOT share Animation instances via static collections.

    private static pickRandomCollections(): [IAnimalImages, IAnimalAnimations] {
        // Currently there's only one variant, but keep the logic future-proof.
        const maxIndex = Deer.imageCollection.length - 1;
        const index = maxIndex <= 0 ? 0 : Helper.getRandom(0, maxIndex);
        const images = Deer.imageCollection[index];
        // Tune per-animal animation speeds here.
        const animations = AnimalAnimationsHelper.toAnimals(images, 200, 100);
        return [images, animations];
    }

    constructor(x: number, y: number, radius: number = Deer.DEFAULT_RADIUS) {
        super(
            x,
            y,
            Deer.name,
            ...Deer.pickRandomCollections(),
            Animal.HUNT_HITS, //здоровье = попаданий стрелой до падения
            70, //скорость (пикселей в секунду)
            Deer.imageHandler
        );
        this.meatAmount = 15;
        this.fleeSpeed = 260;

        this._spawnX = x;
        this._spawnY = y;
        this.radius = radius;

        // States are used by Animal.draw() to select which animation to draw.
        this.states['eatingStart'] = new State('eatingStart', this.animationsCollection.animationEatingStart);
        this.states['eating'] = new State('eating', this.animationsCollection.animationEating);
        // eatingEnd reuses eatingStart animation but is drawn inverted (see Animal.draw()).
        this.states['eatingEnd'] = new State('eatingEnd', this.animationsCollection.animationEatingStart);
        this.states['walking'] = new State('walking', this.animationsCollection.animationWalking);
        this.states['running'] = new State('running', this.animationsCollection.animationRunning);
        // ходьба вбок собрана из частей (scripts/cutout_quadruped.py): 8 кадров за тот же цикл
        this.directional.walking = Animal.makeDirectional(Deer.directionalImages.walking, 4, 220, {
            left: { frames: 8, frameMs: 110 },
            frontLeft: { frames: 8, frameMs: 110 }, // из частей: scripts/rigs/deer_frontleft.json
            backLeft: { frames: 8, frameMs: 110 },  // из частей: scripts/rigs/deer_backleft.json
        });
        // галоп вверх/вниз — 4 фазы (толчок, полёт, приземление, сбор)
        const gallop = { frames: 4, frameMs: 95 };
        this.directional.running = Animal.makeDirectional(Deer.directionalImages.running, 2, 130, { back: gallop, backLeft: gallop, left: { frames: 2, frameMs: 200 }, frontLeft: { frames: 2, frameMs: 180 }, front: { frames: 4, frameMs: 120 } }); // к нам — из частей (scripts/rigs/deer_front_gallop.json)
    }

    static init(): void {
        if (Deer.imageHandler.isEmpty && !Deer.imageCollection.length) {
            Deer.imageCollection.push({
                initialImage: new Image(),
                deadImage: new Image(),
                imageEatingStart: {
                    image: new Image(),
                    frames: 6
                },
                imageEating: {
                    image: new Image(),
                    frames: 2
                },
                imageLooking: {
                    image: new Image(),
                    frames: 0
                },
                imageHearing: {
                    image: new Image(),
                    frames: 0
                },
                imageWalking: {
                    imageTop: {
                        image: new Image(),
                        frames: 10
                    },
                    imageBottom: {
                        image: new Image(),
                        frames: 10
                    },
                    imageLeft: {
                        image: new Image(),
                        frames: 10
                    },
                    imageLeftTop: {
                        image: new Image(),
                        frames: 10
                    },
                    imageLeftBottom: {
                        image: new Image(),
                        frames: 10
                    },
                },
                imageRunning: {
                    imageTop: {
                        image: new Image(),
                        frames: 0
                    },
                    imageBottom: {
                        image: new Image(),
                        frames: 0
                    },
                    imageLeft: {
                        image: new Image(),
                        frames: 0
                    },
                    imageLeftTop: {
                        image: new Image(),
                        frames: 0
                    },
                    imageLeftBottom: {
                        image: new Image(),
                        frames: 0
                    },
                },
            });


            Deer.imageCollection.forEach((images, index) => {
                Deer.imageHandler.new(images.initialImage).src = ImageInitial1;
                Deer.imageHandler.new(images.deadImage!).src = ImageDead;
                Deer.imageHandler.new(images.imageEatingStart.image).src = ImageEatingStart;
                Deer.imageHandler.new(images.imageEating.image).src = ImageEating;
                Deer.imageHandler.new(images.imageWalking.imageTop.image).src = ImageWalking;
                Deer.imageHandler.new(images.imageWalking.imageBottom.image).src = ImageWalking;
                Deer.imageHandler.new(images.imageWalking.imageLeft.image).src = ImageWalking;
                Deer.imageHandler.new(images.imageWalking.imageLeftTop.image).src = ImageWalking;
                Deer.imageHandler.new(images.imageWalking.imageLeftBottom.image).src = ImageWalking;
                //TODO: other
            });
            Object.entries(Deer.DIRECTIONAL_URLS).forEach(([gait, urls]) => {
                const images = Deer.directionalImages[gait as keyof typeof Deer.directionalImages];
                (Object.keys(urls) as (keyof DirectionalImages)[]).forEach(side => {
                    Deer.imageHandler.new(images[side]).src = urls[side];
                });
            });
        }
    }

    protected getHome(): { x: number; y: number; radius: number } {
        return { x: this._spawnX + this.width / 2, y: this._spawnY + this.height / 2, radius: this.radius };
    }

    protected onFleeEnd(): void {
        this.speed = 70;
        this.stopWalking();
        this._eatingLoopStage = 'wait';
        this._eatingLoopWaitMs = Helper.getRandom(2000, 4000);
    }

    private isBlockedByMinedResource(targetX: number, targetY: number, resourcesMined: ResourceMined[]): boolean {
        // строения непроходимы: проверяем по копытам (низ спрайта)
        if (Buildings.isPointBlocked(targetX, targetY + this.height * 0.35)) {
            return true;
        }
        return resourcesMined.filter(r => !(r instanceof Bush)).some(resource => {
            const b = resource.obstacleRect;
            return targetX >= b.left && targetX <= b.right && targetY >= b.top && targetY <= b.bottom;
        });
    }

    private stopWalking(): void {
        this._eatingAction = 'idle';
        this._walkDirection = 0;
        this._walkTargetX = null;
        this._walkTargetY = null;
    }

    private willHitMinedResource(nextCenterX: number, nextCenterY: number, resourcesMined: ResourceMined[]): boolean {
        return this.isBlockedByMinedResource(nextCenterX, nextCenterY, resourcesMined);
    }

    private startRandomEatingAction(resourcesMined: ResourceMined[]): void {
        const action = Helper.getRandom(0, 2);

        if (action === 0) {
            this.stopWalking();
            return;
        }

        const spawnCenterX = this._spawnX + this.width / 2;
        const spawnCenterY = this._spawnY + this.height / 2;
        const minX = spawnCenterX - this.radius;
        const maxX = spawnCenterX + this.radius;
        const minY = spawnCenterY - this.radius;
        const maxY = spawnCenterY + this.radius;

        for (let attempt = 0; attempt < 12; attempt++) {
            const direction: -1 | 1 = action === 1 ? -1 : 1;
            const distanceXPx = Helper.getRandom(25, 350);
            const distanceYPx = Helper.getRandom(25, 350);
            const verticalDirection: -1 | 1 = Helper.getRandom(0, 1) === 0 ? -1 : 1;
            const targetX = Math.max(minX, Math.min(maxX, this.centerX + direction * distanceXPx));
            const targetY = Math.max(minY, Math.min(maxY, this.centerY + verticalDirection * distanceYPx));

            if (Math.abs(targetX - this.centerX) < 1 && Math.abs(targetY - this.centerY) < 1) {
                continue;
            }

            if (this.isBlockedByMinedResource(targetX, targetY, resourcesMined)) {
                continue;
            }

            this._eatingAction = 'walking';
            this._walkDirection = targetX >= this.x ? 1 : -1;
            this.isLeft = this._walkDirection < 0;
            this._walkTargetX = targetX;
            this._walkTargetY = targetY;
            this.animationsCollection.animationWalking.restart();
            return;
        }

        this.stopWalking();
    }

    private updateWalking(drawsDiffMs: number, resourcesMined: ResourceMined[]): boolean {
        if (this._walkTargetX === null || this._walkTargetY === null || this._walkDirection === 0) {
            return false;
        }

        const stepPx = this.speed * (drawsDiffMs / 1000);
        const deltaX = this._walkTargetX - this.centerX;
        const deltaY = this._walkTargetY - this.centerY;
        const distanceLeftPx = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

        if (distanceLeftPx <= stepPx) {
            this.x = this._walkTargetX - this.width / 2;
            this.y = this._walkTargetY - this.height / 2;
            this._walkTargetX = null;
            this._walkTargetY = null;
            this._walkDirection = 0;
            return false;
        }

        const moveRatio = stepPx / Math.max(0.0001, distanceLeftPx);
        const nextCenterX = this.centerX + deltaX * moveRatio;
        const nextCenterY = this.centerY + deltaY * moveRatio;

        if (this.willHitMinedResource(nextCenterX, nextCenterY, resourcesMined)) {
            this.stopWalking();
            return false;
        }

        this.x = nextCenterX - this.width / 2;
        this.y = nextCenterY - this.height / 2;

        if (Math.abs(deltaX) >= 1) {
            this._walkDirection = deltaX > 0 ? 1 : -1;
            this.isLeft = this._walkDirection < 0;
        }

        return true;
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.logicBase(drawsDiffMs);
        if (this.huntLogic(drawsDiffMs)) {
            return;
        }

        // Simple loop:
        // wait (1..5s) -> eatingStart (plays once) -> eating (hold 1..3s) -> eatingEnd (reverse of eatingStart) -> wait
        const eatingStartDurationMs = this.animationsCollection.animationEatingStart.durationMs;

        if (this._eatingLoopStage === 'wait') {
            if (this._eatingAction === 'walking') {
                const isWalking = this.updateWalking(drawsDiffMs, resourcesMined);
                this.currentState = isWalking ? this.states['walking'] : null;

                if (!isWalking) {
                    this._eatingAction = 'idle';
                    this._eatingLoopWaitMs = Helper.getRandom(1000, 5000);
                }

                return;
            }

            this.currentState = null;
            this._eatingLoopWaitMs -= drawsDiffMs;
            if (this._eatingLoopWaitMs <= 0) {
                this._eatingLoopStage = 'eatingStart';
                this._eatingAction = 'none';
                this._walkDirection = 0;
                this._walkTargetX = null;
                this._walkTargetY = null;
                this._eatingStartFrameTimeAccMs = 0;
                this.animationsCollection.animationEatingStart.restart();
            }
            return;
        }

        if (this._eatingLoopStage === 'eating') {
            this.currentState = this.states['eating'];
            this._eatingLoopHoldLastMs -= drawsDiffMs;
            if (this._eatingLoopHoldLastMs <= 0) {
                this._eatingLoopStage = 'eatingEnd';
                this._eatingStartFrameTimeAccMs = 0;
                this._eatingAction = 'none';
                this._walkDirection = 0;
                this._walkTargetX = null;
                this.animationsCollection.animationEatingStart.restart();
            }
            return;
        }

        // eatingStart / eatingEnd are time-based; actual frames are handled by animationsCollection during draw.
        this._eatingStartFrameTimeAccMs += drawsDiffMs;
        if (this._eatingLoopStage === 'eatingStart') {
            this.currentState = this.states['eatingStart'];
            if (this._eatingStartFrameTimeAccMs >= eatingStartDurationMs) {
                this._eatingLoopStage = 'eating';
                this._eatingLoopHoldLastMs = Helper.getRandom(1000, 3000);
                this._eatingAction = 'none';
                this._walkDirection = 0;
                this._walkTargetX = null;
                this._walkTargetY = null;
                this._eatingStartFrameTimeAccMs = 0;
            }
            return;
        }

        // eatingEnd
        this.currentState = this.states['eatingEnd'];
        if (this._eatingStartFrameTimeAccMs >= eatingStartDurationMs) {
            this._eatingLoopStage = 'wait';
            this.startRandomEatingAction(resourcesMined);
            if (this._eatingAction !== 'walking') {
                this._eatingLoopWaitMs = Helper.getRandom(1000, 5000);
            }
            this._eatingStartFrameTimeAccMs = 0;
        }
    }
}
Object.defineProperty(Deer, "name", { value: 'Deer', writable: false }); //fix production minification class names