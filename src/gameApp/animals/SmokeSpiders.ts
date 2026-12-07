import { Animals } from './Animals';
import { SmokeSpider } from './SmokeSpider';
import { SmokeSpiderSettings } from './SmokeSpiderSettings';
import { DayNight } from '../gameSystems/DayNight';
import { Camera } from '../gameSystems/Camera';
import { Draw } from '../gameSystems/Draw';
import { Buildings } from '../buildings/Buildings';

/**
 * Появление дымных пауков с наступлением вечера и ночью: за краем экрана, по одному раз в SPAWN_INTERVAL_MS,
 * пока их меньше, чем SPAWN_DENSITY × площадь экрана. Утром пауки рассеиваются сами (SmokeSpider.isNightSpawn).
 * Единичный статичный класс.
 */
export class SmokeSpiders {
    private static _spawnMs: number = 0;

    static logic(drawsDiffMs: number): void {
        if (!DayNight.isNight) { //с наступлением вечера (сумерки) и всю ночь
            SmokeSpiders._spawnMs = 0;
            return;
        }
        SmokeSpiders._spawnMs += drawsDiffMs;
        if (SmokeSpiders._spawnMs < SmokeSpiderSettings.SPAWN_INTERVAL_MS) {
            return;
        }
        SmokeSpiders._spawnMs = 0;
        const view = SmokeSpiders.viewRect();
        const area = (view.right - view.left) * (view.bottom - view.top);
        const target = Math.min(SmokeSpiderSettings.MAX_COUNT, Math.round(SmokeSpiderSettings.SPAWN_DENSITY * area / 100));
        const alive = Animals.all.filter(a => a instanceof SmokeSpider && a.isNightSpawn && !a.isDowned).length;
        if (alive < target) {
            SmokeSpiders.spawn(view);
        }
    }

    /** Видимая часть мира */
    private static viewRect(): { left: number; top: number; right: number; bottom: number } {
        const z = Camera.zoom || 1;
        const w = (Draw.canvas?.width ?? 0) / z;
        const h = (Draw.canvas?.height ?? 0) / z;
        return { left: Camera.x, top: Camera.y, right: Camera.x + w, bottom: Camera.y + h };
    }

    /** Новый паук в случайной точке сразу за краем экрана */
    private static spawn(view: { left: number; top: number; right: number; bottom: number }): void {
        SmokeSpider.init();
        const m = SmokeSpiderSettings.SPAWN_MARGIN_PX;
        const w = SmokeSpider.DISPLAY_WIDTH_PX;
        for (let attempt = 0; attempt < 10; attempt++) {
            const side = Math.floor(Math.random() * 4);
            const t = Math.random();
            const cx = side === 0 ? view.left - m : side === 1 ? view.right + m : view.left + (view.right - view.left) * t;
            const cy = side === 2 ? view.top - m : side === 3 ? view.bottom + m : view.top + (view.bottom - view.top) * t;
            if (Buildings.isPointBlocked(cx, cy)) {
                continue;
            }
            const spider = new SmokeSpider(cx - w / 2, cy - w / 2);
            spider.isNightSpawn = true;
            Animals.add(spider);
            return;
        }
    }
}
