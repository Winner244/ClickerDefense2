import {AttackedObject} from '../../models/objects/AttackedObject';

import {ImageHandler} from '../ImageHandler';

import {ResourceCollected} from '../resources/collected/ResourceCollected';

import AnimationInfinite from '../../models/animations/AnimationInfinite';
import Animation from '../../models/animations/Animation';


/** Базовый класс для всех мирных животных */
export class Animal extends AttackedObject{
	//поля свойства экземпляра
	speed: number; //скорость передвижения (пикселей в секунду)
    isDead: boolean = false; //мертв?

	constructor(
		x: number, 
		y: number, 
		scaleSize: number,
		name: string, 
		image: HTMLImageElement, 
		frames: number, 
		animationDurationMs: number,
		healthMax: number, 
		speed: number,
		imageHandler: ImageHandler)
	{
		super(x, y, healthMax * scaleSize, scaleSize, name, image, imageHandler, frames, animationDurationMs);

		this.speed = speed; //скорость (пикселей в секунду)
	}

	logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[]): void{
		if(!this.imageHandler.isImagesCompleted){
			return;
		}

        //TODO: добавить входной параметр: травянные области - будет использоваться для поиска травы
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