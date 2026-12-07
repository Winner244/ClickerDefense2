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
    cellsW: 7,
    cellsH: 5,
    displayWidth: 334,
    cost: { wood: 50 },
    healthMax: 60, //втрое прочнее шалаша
    population: 0,
    acceptsResources: false,
    lights: [], //свой огонь не горит
    watchtower: {
        standX: 210, //площадка у передних перил
        standY: 200,
        parapet: [[5, 111], [143, 220], [328, 121]], //верхняя жердь перил: левая и правая стороны балкона
        capacity: 1, //стрелков на вышке одновременно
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
