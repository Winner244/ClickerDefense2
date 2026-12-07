import { Building, BuildingType } from './Building';

import WheatFieldImage from '../../assets/img/buildings/wheatField/wheat_field.png';

const image = new Image();

/** Строение (Земледелие): пшеничное поле с мельницей — приносит еду каждую секунду */
export const WheatFieldType: BuildingType = {
    key: 'wheatField',
    imageUrl: WheatFieldImage,
    image,
    cellsW: 24,
    cellsH: 15,
    displayWidth: 1020,
    cost: { wood: 40, stone: 10 },
    population: 0,
    acceptsResources: false,
    seeThroughArea: { left: 0.48, top: 0, right: 0.73, bottom: 0.56 }, //мельница
    foodPerSecond: 1,
    healthMax: Building.HEALTH_MAX * 10, //прочнее обычных строений в 10 раз
    create: (col: number, row: number) => new Building(WheatFieldType, col, row),
};

/** Ленивая загрузка картинки */
export function initWheatField(): void {
    if (!image.src) {
        image.src = WheatFieldImage;
    }
}
