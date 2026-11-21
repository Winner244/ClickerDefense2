import { Building, BuildingType } from './Building';
import { Gamer } from '../gamer/Gamer';

import ShalashImage from '../../assets/img/buildings/shalash/shalash.png';

const image = new Image();

/** Строение: Шалаш */
export const ShalashType: BuildingType = {
    key: 'shalash',
    imageUrl: ShalashImage,
    image,
    cellsW: 5,
    cellsH: 5,
    displayWidth: 220,
    cost: { wood: 10, food: Gamer.VILLAGER_FOOD_COST }, //еда оплачивает первого жителя
    population: 1,
    create: (col: number, row: number) => new Building(ShalashType, col, row),
};

/** Ленивая загрузка картинки */
export function initShalash(): void {
    if (!image.src) {
        image.src = ShalashImage;
    }
}
