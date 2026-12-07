import {Wood} from "./Wood";
import {ResourceCollected} from "./ResourceCollected";

import {Gamer} from "../../gamer/Gamer";

import {ImageHandler} from "../../ImageHandler";

import {Labels} from "../../labels/Labels";

import Stone1Image from '../../../assets/img/resources/stone/stone1.png';

/// Ресурс - кусок камня - откалывается от скалы (падает и лежит как бревно)
export class Stone extends Wood{
	static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly image: HTMLImageElement = new Image();

	constructor(x: number, y: number, bottomY: number){
		super(x, y, bottomY, 0, { name: Stone.name, image: Stone.image, imageHandler: Stone.imageHandler });
	}

	static init(): void{
		if(Stone.imageHandler.isEmpty){
			Stone.imageHandler.new(Stone.image).src = Stone1Image;
		}
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void{
		Gamer.addStone(damage);
		Labels.createResourceLabel(mouseX, mouseY, 200, 50, 0, 50, 0, 0, `+ ${damage}`, this.image);
		ResourceCollected.prototype.onClicked.call(this, damage, mouseX, mouseY); //минуя Wood (не древесина)
	}
}
Object.defineProperty(Stone, "name", { value: 'Stone', writable: false }); //fix production minification class names
