import {AttackedObject} from '../../models/objects/AttackedObject';

import {ImageHandler} from '../ImageHandler';

import {ResourceCollected} from '../resources/collected/ResourceCollected';

import AnimationInfinite from '../../models/animations/AnimationInfinite';
import Animation from '../../models/animations/Animation';
import { AnimalImages } from '../../models/BaseSpaceCollectionImages';
import { State } from '../../models/State';


/** Базовый класс для всех животных */
export class Animal extends AttackedObject{
	//поля свойства экземпляра
	speed: number; //скорость передвижения (пикселей в секунду)
    isDead: boolean = false; //мертв?

    imageCollection: AnimalImages; //коллекция изображений животного для анимаций разного состояния
    currentState: State|null; //текущее состояние животного
    states: {[key: string]: State} = {}; //все состояния животного

	constructor(
		x: number, 
		y: number, 
		name: string, 
		imageCollection: AnimalImages, 
		healthMax: number, 
		speed: number,
		imageHandler: ImageHandler)
	{
		super(x, y, healthMax, name, imageCollection.initialImage, imageHandler, 1, 0);

		this.speed = speed; //скорость (пикселей в секунду)
        this.imageCollection = imageCollection;
		this.currentState = null;
	}

	logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[]): void{
		if(!this.imageHandler.isImagesCompleted){
			return;
		}

        //TODO: Логика передвижения животного, поиска травки, поедания травки, убегания от игрока/хищников, осматривание время от времени
	}

	onClicked(damage: number, x: number|null = null, y: number|null = null): void{
		this.applyDamage(damage, x, y, null, !this.isDead);

        if(this._health <= 0){
            this.isDead = true;
        }
	}

	playSound(): void{}

	draw(drawsDiffMs: number): void{
		if(!this.imageHandler.isImagesCompleted){
			return;
		}

		super.drawBase(drawsDiffMs);

		this.drawHealth();
	}

	drawObject(drawsDiffMs: number, imageOrAnimation: AnimationInfinite|Animation|HTMLImageElement, invertSign: number = 1){
        super.drawObject(drawsDiffMs, imageOrAnimation, invertSign);
	}

	drawHealth(){
		if(!this.imageHandler.isImagesCompleted){
			return;
		}

		super.drawHealthBase(this.x + 10, this.y - 2, this.width - 20);
	}
}