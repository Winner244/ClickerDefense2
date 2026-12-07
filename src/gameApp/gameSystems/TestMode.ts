/**
 * Тестовые ситуации (страница /tests). Модуль без зависимостей: импортируется первым в index.tsx,
 * до модулей игры — их сохраняемые значения (ObservableSavedValue) читают localStorage уже при загрузке.
 */

/** Тестовая ситуация: начальные значения сохраняемых величин (ObservableSavedValue по имени) */
export type TestScenario = {
    key: string;
    /** Название и описание в списке (служебная страница — без локалей) */
    name: string;
    description: string;
    seed: { [savedValueName: string]: unknown };
};

export class TestMode {
    /** Все тесты в порядке показа */
    static readonly scenarios: TestScenario[] = [
        {
            key: 'science',
            name: 'Наука',
            description: 'По 1000 дерева, еды и камня, ничего не изучено',
            seed: { gamer_woodCount: 1000, gamer_foodCount: 1000, gamer_stoneCount: 1000 },
        },
    ];

    /** Страница списка тестов */
    static readonly PATH: string = '/tests';

    /** Ключи localStorage, которые тест берёт из настоящего хранилища: карта и настройки, но не сохранение игры */
    private static readonly SHARED_KEYS: RegExp[] = [
        /^saved-map$/,
        /^saved-ground$/,
        /^observableSavedValue_buildingSettings$/,
        /^SettingsStore\./,
        /^gameLogCollapsed$/,
        /^MapMoveHint\./,
    ];

    /** Запущенный тест (null — обычная игра или список тестов) */
    static scenario: TestScenario | null = null;

    static get isActive(): boolean {
        return TestMode.scenario !== null;
    }

    /** Ссылка запуска теста */
    static url(key: string): string {
        return `${TestMode.PATH}?run=${encodeURIComponent(key)}`;
    }

    /** Ключ теста из адреса страницы (на /tests?run=<key>) */
    static get requestedKey(): string | null {
        if (window.location.pathname !== TestMode.PATH) {
            return null;
        }
        return new URLSearchParams(window.location.search).get('run');
    }

    /**
     * Включить тест, если он указан в адресе: localStorage заменяется хранилищем в памяти —
     * сохранения игры не читаются и не перезаписываются, после перезагрузки тест начинается заново
     */
    static install(): void {
        const key = TestMode.requestedKey;
        const scenario = TestMode.scenarios.find(s => s.key === key);
        if (!scenario) {
            return;
        }
        TestMode.scenario = scenario;

        const real = window.localStorage;
        const memory = new MemoryStorage();
        for (let i = 0; i < real.length; i++) {
            const k = real.key(i);
            if (k !== null && TestMode.SHARED_KEYS.some(r => r.test(k))) {
                memory.setItem(k, real.getItem(k) ?? '');
            }
        }
        Object.entries(scenario.seed).forEach(([name, value]) => memory.setItem('observableSavedValue_' + name, JSON.stringify(value)));
        Object.defineProperty(window, 'localStorage', { value: memory, configurable: true });
    }
}

/** Хранилище в памяти с интерфейсом Storage */
class MemoryStorage implements Storage {
    private readonly data = new Map<string, string>();

    get length(): number {
        return this.data.size;
    }

    clear(): void {
        this.data.clear();
    }

    getItem(key: string): string | null {
        return this.data.has(key) ? this.data.get(key)! : null;
    }

    key(index: number): string | null {
        return Array.from(this.data.keys())[index] ?? null;
    }

    removeItem(key: string): void {
        this.data.delete(key);
    }

    setItem(key: string, value: string): void {
        this.data.set(key, String(value));
    }
}

TestMode.install();
