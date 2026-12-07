import { Building, BuildingType } from './Building';

import WatchtowerImage from '../../assets/img/buildings/watchtower/watchtower.png';

const image = new Image();

/**
 * Строение: смотровая вышка. Ночью на неё поднимается один житель и стреляет из лука по монстрам:
 * дальше (RANGE_MULT) и сильнее (DAMAGE_MULT), чем с земли; стрелы летят поверх строений.
 * Координаты площадки — в пикселях файла (файл = размер на карте).
 */
export const WatchtowerType: BuildingType = {
    key: 'watchtower',
    imageUrl: WatchtowerImage,
    image,
    cellsW: 4,
    cellsH: 3,
    displayWidth: 400,
    cost: { wood: 20 },
    population: 0,
    acceptsResources: false,
    lights: [], //свой огонь не горит
    watchtower: {
        standX: 262, //балкон перед дверью домика
        standY: 312,
        parapet: [[38, 225], [165, 367], [357, 250]], //верхняя жердь перил: левая и правая стороны балкона
    },
    create: (col: number, row: number) => new Building(WatchtowerType, col, row),
};

/** Множители стрельбы с вышки */
export const WATCHTOWER_RANGE_MULT = 1.6;
export const WATCHTOWER_DAMAGE_MULT = 1.2;

/** Ленивая загрузка картинки */
export function initWatchtower(): void {
    if (!image.src) {
        image.src = WatchtowerImage;
    }
}
