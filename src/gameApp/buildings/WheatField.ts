import { Building, BuildingType } from './Building';

import WheatFieldImage from '../../assets/img/buildings/wheatField/wheat_field.png';

const image = new Image();

/** Строение (Земледелие): пшеничное поле с мельницей — приносит еду каждую секунду */
export const WheatFieldType: BuildingType = {
    key: 'wheatField',
    imageUrl: WheatFieldImage,
    image,
    cellsW: 8,
    cellsH: 5,
    displayWidth: 340,
    cost: { wood: 40, stone: 10 },
    population: 0,
    acceptsResources: false,
    foodPerSecond: 10,
    create: (col: number, row: number) => new Building(WheatFieldType, col, row),
};

/** Ленивая загрузка картинки */
export function initWheatField(): void {
    if (!image.src) {
        image.src = WheatFieldImage;
    }
}
