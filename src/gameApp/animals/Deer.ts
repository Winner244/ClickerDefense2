import { ImageHandler } from "../ImageHandler";
import { Animal } from "./Animal";
import { Helper } from "../helpers/Helper";
import { AnimalImages } from "../../models/BaseSpaceCollectionImages";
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

import ImageEating1 from '../../assets/img/animals/deer/eating/eating1.png';

import ImageEatingStart1 from '../../assets/img/animals/deer/eatingStart/eatingStart1.png';
import ImageEatingStart2 from '../../assets/img/animals/deer/eatingStart/eatingStart2.png';
import ImageEatingStart3 from '../../assets/img/animals/deer/eatingStart/eatingStart3.png';
import ImageEatingStart4 from '../../assets/img/animals/deer/eatingStart/eatingStart4.png';
import ImageEatingStart5 from '../../assets/img/animals/deer/eatingStart/eatingStart5.png';
import ImageEatingStart6 from '../../assets/img/animals/deer/eatingStart/eatingStart6.png';

import ImageHearing1 from '../../assets/img/animals/deer/hearing1.png';


/** Мирное животное: Оленёнок */
export class Deer extends Animal {
    static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_IMAGE_URL: string = ImageInitial1;

    static readonly DEFAULT_RADIUS: number = 220;
	static readonly DISPLAY_WIDTH_PX: number = 250;

    private static readonly EATING_START_FRAME_DURATION_MS: number = 120;

    radius: number;

    private _eatingLoopStage: 'forward' | 'holdLast' | 'reverse' | 'wait' = 'forward';
    private _eatingLoopWaitMs: number = 0;
    private _eatingLoopHoldLastMs: number = 0;
    private _eatingStartFrameIndex: number = 0;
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

    private static readonly imageCollection: AnimalImages[] = []; //коллекция изображений для разных вариаций оленёнка

    constructor(x: number, y: number, radius: number = Deer.DEFAULT_RADIUS) {
        super(
            x,
            y,
            Deer.name,
            Deer.imageCollection[Helper.getRandom(1, Deer.imageCollection.length) - 1],
            3, //здоровье
            30, //скорость (пикселей в секунду)
            Deer.imageHandler
        );

        this.radius = radius;
    }

	static init(): void {
		if (Deer.imageHandler.isEmpty && !Deer.imageCollection.length) {
            Deer.imageCollection.push({
                initialImage: new Image(),
                imageEatingStart: {
                    images: [new Image(), new Image(), new Image(), new Image(), new Image(), new Image()],
                    frames: 6
                },
                imageEating: {
                    images: [],
                    frames: 0
                },
                imageLooking: {
                    images: [],
                    frames: 0
                },
                imageHearing: {
                    images: [],
                    frames: 0
                },
                imageWalking: {
                    imageTop: {
                        images: [],
                        frames: 0
                    },
                    imageBottom: {
                        images: [],
                        frames: 0
                    },
                    imageLeft: {
                        images: [],
                        frames: 0
                    },
                    imageLeftTop: {
                        images: [],
                        frames: 0
                    },
                    imageLeftBottom: {
                        images: [],
                        frames: 0
                    },
                },
                imageRunning: {
                    imageTop: {
                        images: [],
                        frames: 0
                    },
                    imageBottom: {
                        images: [],
                        frames: 0
                    },
                    imageLeft: {
                        images: [],
                        frames: 0
                    },
                    imageLeftTop: {
                        images: [],
                        frames: 0
                    },
                    imageLeftBottom: {
                        images: [],
                        frames: 0
                    },
                },
            });

            Deer.imageCollection.forEach((images, index) => {
			    Deer.imageHandler.new(images.initialImage).src = ImageInitial1;
                Deer.imageHandler.new(images.imageEatingStart.images[0]).src = ImageEatingStart1;
                Deer.imageHandler.new(images.imageEatingStart.images[1]).src = ImageEatingStart2;
                Deer.imageHandler.new(images.imageEatingStart.images[2]).src = ImageEatingStart3;
                Deer.imageHandler.new(images.imageEatingStart.images[3]).src = ImageEatingStart4;
                Deer.imageHandler.new(images.imageEatingStart.images[4]).src = ImageEatingStart5;
                Deer.imageHandler.new(images.imageEatingStart.images[5]).src = ImageEatingStart6;
                //TODO: other
            });
		}
	}

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.logicBase(drawsDiffMs);

        const eatingStartImages = this.imageCollection.imageEatingStart.images;
        if (!eatingStartImages || eatingStartImages.length === 0) {
            return;
        }

        // Ensure we always use EatingStart as the idle pose for this loop.
        if (this._eatingLoopStage === 'wait') {
            this._eatingLoopWaitMs -= drawsDiffMs;
            this._eatingStartFrameIndex = 0;
            this.image = eatingStartImages[0];
            if (this._eatingLoopWaitMs <= 0) {
                this._eatingLoopStage = 'forward';
                this._eatingStartFrameTimeAccMs = 0;
            }
            return;
        }

        if (this._eatingLoopStage === 'holdLast') {
            this._eatingLoopHoldLastMs -= drawsDiffMs;
            this._eatingStartFrameIndex = eatingStartImages.length - 1;
            this.image = eatingStartImages[this._eatingStartFrameIndex];
            if (this._eatingLoopHoldLastMs <= 0) {
                this._eatingLoopStage = 'reverse';
                this._eatingStartFrameTimeAccMs = 0;
            }
            return;
        }

        this._eatingStartFrameTimeAccMs += drawsDiffMs;
        const frameMs = Deer.EATING_START_FRAME_DURATION_MS;
        while (this._eatingStartFrameTimeAccMs >= frameMs) {
            this._eatingStartFrameTimeAccMs -= frameMs;

            if (this._eatingLoopStage === 'forward') {
                if (this._eatingStartFrameIndex < eatingStartImages.length - 1) {
                    this._eatingStartFrameIndex++;
                    this.image = eatingStartImages[this._eatingStartFrameIndex];
                }
                else {
                    // Hold the last frame for random 1..3 seconds, then reverse.
                    this._eatingLoopStage = 'holdLast';
                    this._eatingLoopHoldLastMs = Helper.getRandom(1000, 3000);
                    this._eatingStartFrameTimeAccMs = 0;
                    this._eatingStartFrameIndex = eatingStartImages.length - 1;
                    this.image = eatingStartImages[this._eatingStartFrameIndex];
                    break;
                }
            }
            else {
                // reverse
                if (this._eatingStartFrameIndex > 0) {
                    this._eatingStartFrameIndex--;
                    this.image = eatingStartImages[this._eatingStartFrameIndex];
                }
                else {
                    // Finished reverse, wait random 1..5 seconds then repeat.
                    this._eatingLoopStage = 'wait';
                    this._eatingLoopWaitMs = Helper.getRandom(1000, 5000);
                    this._eatingStartFrameTimeAccMs = 0;
                    this.image = eatingStartImages[0];
                    break;
                }
            }
        }

        // Keep image in sync even when frame accumulator didn't cross a boundary.
        this.image = eatingStartImages[Math.max(0, Math.min(this._eatingStartFrameIndex, eatingStartImages.length - 1))];
    }
}
Object.defineProperty(Deer, "name", { value: 'Deer', writable: false }); //fix production minification class names