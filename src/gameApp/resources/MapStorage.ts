import { Resources } from './Resources';
import { Tree } from './mined/Tree';

export type MapResourceType = 'tree';

export interface MapResourceDto {
    type: MapResourceType;
    x: number;
    y: number;
    variant?: number;
}

export class MapStorage {
    private static readonly TEMP_KEY = 'temp-map';
    private static readonly SAVED_KEY = 'saved-map';

    static loadSaved(): MapResourceDto[] {
        return this.safeRead(MapStorage.SAVED_KEY);
    }

    static loadTemp(): MapResourceDto[] {
        return this.safeRead(MapStorage.TEMP_KEY);
    }

    static loadWorking(): MapResourceDto[] {
        const temp = this.loadTemp();
        if (temp.length) {
            return temp;
        }

        return this.loadSaved();
    }

    static applyMap(map: MapResourceDto[]): void {
        Resources.clear();
        map.forEach(item => this.spawnResource(item));
        Resources.resortMined();
    }

    static persistTempFromResources(): MapResourceDto[] {
        const map = MapStorage.exportFromResources();
        MapStorage.saveTemp(map);
        return map;
    }

    static saveTemp(map: MapResourceDto[]): void {
        MapStorage.safeWrite(MapStorage.TEMP_KEY, map);
    }

    static saveSaved(map: MapResourceDto[]): void {
        MapStorage.safeWrite(MapStorage.SAVED_KEY, map);
    }

    static commitTempToSaved(): void {
        const temp = this.loadTemp();
        if (temp.length) {
            this.saveSaved(temp);
        }
        else {
            localStorage.removeItem(MapStorage.SAVED_KEY);
        }
    }

    static exportFromResources(): MapResourceDto[] {
        const map: MapResourceDto[] = [];

        Resources.allMined.forEach(resource => {
            if (resource instanceof Tree) {
                map.push({
                    type: 'tree',
                    x: resource.x,
                    y: resource.y,
                    variant: resource.variant,
                });
            }
        });

        return map;
    }

    static loadSavedToResources(): MapResourceDto[] {
        const map = this.loadSaved();
        if (map.length) {
            this.applyMap(map);
        }
        return map;
    }

    static loadWorkingToResources(): MapResourceDto[] {
        const map = this.loadWorking();
        if (map.length) {
            this.applyMap(map);
        }
        else {
            Resources.clear();
        }
        return map;
    }

    private static spawnResource(item: MapResourceDto): void {
        switch (item.type) {
            case 'tree':
                Tree.init();
                Resources.AddResource(new Tree(item.x, item.y, item.variant ?? 0));
                break;
        }
    }

    private static normalize(raw: any): MapResourceDto | null {
        if (!raw || typeof raw !== 'object') {
            return null;
        }

        if (raw.type !== 'tree') {
            return null;
        }

        const x = Number(raw.x);
        const y = Number(raw.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            return null;
        }

        const variant = Number(raw.variant);
        return {
            type: 'tree',
            x,
            y,
            variant: Number.isFinite(variant) ? variant : 0,
        };
    }

    private static safeRead(key: string): MapResourceDto[] {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) {
                return [];
            }
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) {
                return [];
            }

            const result: MapResourceDto[] = [];
            parsed.forEach(item => {
                const normalized = this.normalize(item);
                if (normalized) {
                    result.push(normalized);
                }
            });

            return result;
        }
        catch (error) {
            console.error('MapStorage.safeRead error', error);
            return [];
        }
    }

    private static safeWrite(key: string, map: MapResourceDto[]): void {
        try {
            localStorage.setItem(key, JSON.stringify(map));
        }
        catch (error) {
            console.error('MapStorage.safeWrite error', error);
        }
    }
}
