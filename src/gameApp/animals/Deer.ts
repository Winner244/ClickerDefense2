import { ImageHandler } from "../ImageHandler";
import { Animal } from "./Animal";
import { Helper } from "../helpers/Helper";
import { ResourceCollected } from "../resources/collected/ResourceCollected";

import ImageInitial1 from '../../assets/img/animals/deer/initial1.png';

import ImageWalkingTop1 from '../../assets/img/animals/deer/walkingTop1.png';

import ImageWalkingBottom1 from '../../assets/img/animals/deer/walkingBottom1.png';

import ImageWalkingSide1 from '../../assets/img/animals/deer/walkingSide1.png';

import ImageWalkingSideTop1 from '../../assets/img/animals/deer/walkingSideTop1.png';

import ImageWalkingSideBottom1 from '../../assets/img/animals/deer/walkingSideBottom1.png';

import ImageRunningTop1 from '../../assets/img/animals/deer/RunningTop1.png';

import ImageRunningBottom1 from '../../assets/img/animals/deer/RunningBottom1.png';

import ImageRunningSide1 from '../../assets/img/animals/deer/RunningSide1.png';

import ImageRunningSideTop1 from '../../assets/img/animals/deer/RunningSideTop1.png';

import ImageRunningSideBottom1 from '../../assets/img/animals/deer/RunningSideBottom1.png';

import ImageLooking1 from '../../assets/img/animals/deer/looking1.png';

import ImageEating from '../../assets/img/animals/deer/eating/eating.png';

import ImageEatingStart from '../../assets/img/animals/deer/eatingStart/eatingStart.png';


import ImageHearing1 from '../../assets/img/animals/deer/hearing1.png';
import { IAnimalImages, IAnimalAnimations, AnimalAnimationsHelper } from "../../models/CollectionImages";
import { State } from "../../models/State";


/** Мирное животное: Оленёнок */
export class Deer extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_IMAGE_URL: string = ImageInitial1;

    static readonly DEFAULT_RADIUS: number = 220;
    static readonly DISPLAY_WIDTH_PX: number = 150;

    radius: number;

    private _eatingLoopStage: 'eatingStart' | 'eating' | 'eatingEnd' | 'wait' = 'eatingStart';
    private _eatingLoopWaitMs: number = 0;
    private _eatingLoopHoldLastMs: number = 0;
    private _eatingStartFrameTimeAccMs: number = 0;

    get width(): number {
        return Deer.DISPLAY_WIDTH_PX;
    }

    get height(): number {
        const img = this.image;
        const imgW = img?.width || 0;
        const imgH = img?.height || 0;
        if (imgW <= 0 || imgH <= 0) {
            return Deer.DISPLAY_WIDTH_PX;
        }
        return Deer.DISPLAY_WIDTH_PX / imgW * imgH;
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
            3, //здоровье
            30, //скорость (пикселей в секунду)
            Deer.imageHandler
        );

        this.radius = radius;

        // States are used by Animal.draw() to select which animation to draw.
        this.states['eatingStart'] = new State('eatingStart', this.animationsCollection.animationEatingStart);
        this.states['eating'] = new State('eating', this.animationsCollection.animationEating);
        // eatingEnd reuses eatingStart animation but is drawn inverted (see Animal.draw()).
        this.states['eatingEnd'] = new State('eatingEnd', this.animationsCollection.animationEatingStart);
    }

	static init(): void {
		if (Deer.imageHandler.isEmpty && !Deer.imageCollection.length) {
            Deer.imageCollection.push({
                initialImage: new Image(),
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
                Deer.imageHandler.new(images.imageEatingStart.image).src = ImageEatingStart;
                Deer.imageHandler.new(images.imageEating.image).src = ImageEating;
                //TODO: other
            });
		}
	}

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.logicBase(drawsDiffMs);

		// Simple loop:
		// wait (1..5s) -> eatingStart (plays once) -> eating (hold 1..3s) -> eatingEnd (reverse of eatingStart) -> wait
		const eatingStartDurationMs = this.animationsCollection.animationEatingStart.durationMs;

		if (this._eatingLoopStage === 'wait') {
			this.currentState = null;
			this._eatingLoopWaitMs -= drawsDiffMs;
			if (this._eatingLoopWaitMs <= 0) {
				this._eatingLoopStage = 'eatingStart';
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
				this._eatingStartFrameTimeAccMs = 0;
			}
			return;
		}

		// eatingEnd
		this.currentState = this.states['eatingEnd'];
		if (this._eatingStartFrameTimeAccMs >= eatingStartDurationMs) {
			this._eatingLoopStage = 'wait';
			this._eatingLoopWaitMs = Helper.getRandom(1000, 5000);
			this._eatingStartFrameTimeAccMs = 0;
		}
    }
}
Object.defineProperty(Deer, "name", { value: 'Deer', writable: false }); //fix production minification class names