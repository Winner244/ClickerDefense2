import { AttackedObject } from '../../models/objects/AttackedObject';

import { ImageHandler } from '../ImageHandler';

import { ResourceCollected } from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';

import AnimationInfinite from '../../models/animations/AnimationInfinite';
import Animation from '../../models/animations/Animation';
import { IAnimalAnimations, IAnimalImages } from '../../models/CollectionImages';
import { State } from '../../models/State';


/** Базовый класс для всех животных */
export class Animal extends AttackedObject {
    //поля свойства экземпляра
    speed: number; //скорость передвижения (пикселей в секунду)
    isDead: boolean = false; //мертв?
    isLeft: boolean = true; //последняя сторона взгляда/движения

    imageCollection: IAnimalImages; //коллекция изображений животного для анимаций разного состояния
    animationsCollection: IAnimalAnimations; //коллекция анимаций для разных вариаций оленёнка
    currentState: State | null; //текущее состояние животного
    states: { [key: string]: State } = {}; //все состояния животного

    constructor(
        x: number,
        y: number,
        name: string,
        imageCollection: IAnimalImages,
        animationsCollection: IAnimalAnimations,
        healthMax: number,
        speed: number,
        imageHandler: ImageHandler) {
        super(x, y, healthMax, name, imageCollection.initialImage, imageHandler, 1, 0);

        this.speed = speed; //скорость (пикселей в секунду)
        this.imageCollection = imageCollection;
        this.animationsCollection = animationsCollection;
        this.currentState = null;
    }

    logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        //TODO: Логика передвижения животного, поиска травки, поедания травки, убегания от игрока/хищников, осматривание время от времени
    }

    onClicked(damage: number, x: number | null = null, y: number | null = null): void {
        this.applyDamage(damage, x, y, null, !this.isDead);

        if (this._health <= 0) {
            this.isDead = true;
        }
    }

    playSound(): void { }

    draw(drawsDiffMs: number): void {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        const invertSign = this.isLeft ? 1 : -1;

        switch (this.currentState?.name) {
            case 'eating':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEating, invertSign);
                break;
            case 'eatingStart':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEatingStart, invertSign);
                break;
            case 'eatingEnd':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationEatingStart, invertSign, null, null, null, true);
                break;
            case 'looking':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationLooking, invertSign);
                break;
            case 'hearing':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationHearing, invertSign);
                break;
            case 'walking':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationWalking, invertSign);
                break;
            case 'running':
                this.drawObject(drawsDiffMs, this.animationsCollection.animationRunning, invertSign);
                break;
            default:
                this.drawObject(drawsDiffMs, this.imageCollection.initialImage, invertSign);
        }

        this.drawHealth();
    }

    drawObject(
        drawsDiffMs: number,
        imageOrAnimation: AnimationInfinite | Animation | HTMLImageElement,
        invertSign: number = 1,
        x: number | null = null,
        y: number | null = null,
        filter: string | null = null,
        isInvertAnimation: boolean = false,
    ) {
        super.drawObject(drawsDiffMs, imageOrAnimation, invertSign, x, y, filter, isInvertAnimation);
    }

    drawHealth() {
        if (!this.imageHandler.isImagesCompleted) {
            return;
        }

        super.drawHealthBase(this.x + 10, this.y - 2, this.width - 20);
    }
}