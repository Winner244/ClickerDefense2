import { ImageHandler } from "../ImageHandler";
import { Animal } from "./Animal";
import { Helper } from "../helpers/Helper";
import { AnimalImages } from "../../models/BaseSpaceCollectionImages";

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

import ImageEating1 from '../../assets/img/animals/deer/eating1.png';

import ImageEatingStart1 from '../../assets/img/animals/deer/eatingStart1.png';

import ImageHearing1 from '../../assets/img/animals/deer/hearing1.png';


/** Мирное животное: Оленёнок */
export class Deer extends Animal{
	static readonly imageHandler: ImageHandler = new ImageHandler();

	private static readonly imageCollection: AnimalImages[] = []; //коллекция изображений для разных вариаций оленёнка

   /* constructor(x: number, y: number, scaleSize: number){
		let variant = Helper.getRandom(1, Deer.imageCollection.length) - 1;
        super(
            x, 
            y,
            scaleSize,
            Deer.name, 
            Deer.imageCollection[variant], 
            30, //здоровье
            30, //скорость (пикселей в секунду)
            imageHandler
        );
    }*/
}
Object.defineProperty(Deer, "name", { value: 'Deer', writable: false }); //fix production minification class names