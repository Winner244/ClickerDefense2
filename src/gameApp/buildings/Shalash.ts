import { Building, BuildingType } from './Building';

import ShalashImage from '../../assets/img/buildings/shalash/shalash.png';

const image = new Image();

/** Строение: Шалаш */
export const ShalashType: BuildingType = {
    key: 'shalash',
    imageUrl: ShalashImage,
    image,
    cellsW: 5,
    cellsH: 2,
    displayWidth: 220,
    cost: { wood: 10 },
    population: 1,
    create: (col: number, row: number) => new Building(ShalashType, col, row),
};

/** Ленивая загрузка картинки */
export function initShalash(): void {
    if (!image.src) {
        image.src = ShalashImage;
    }
}
