import { DisctionaryLanguageList } from '../../models/common/DisctionaryLanguageList';

export const DisctionaryRuList: DisctionaryLanguageList = {
    Menu: {
        HeaderLabel: 'Меню',
        ContinueButtonLabel: 'Продолжить',
        SettingsButtonLabel: 'Настройки',
        HelpButtonLabel: 'Помощь',
        Settings: {
            HeaderLabel: 'Настройки',
            BackButtonLabel: 'Назад',
            LanguageLabel: 'Язык',
            LanguageEnglishLabel: 'Английский',
            LanguageRussianLabel: 'Русский',
            SoundsVolumeLabel: 'Громкость звуков'
        },
        Help: {
            HeaderLabel: 'Помощь',
            TextEscMenu: 'ESC - открывает меню',
            TextMoveCamera: 'AWSD, стрелочки, зажатая правая кнопка мыши - для перемещения по карте',
            TextInteract: 'Клик левой кнопкой мыши - для взаимодействия с объектами на карте'
        }
    },
    TopHeader: {
        MenuButtonLabel: 'Меню'
    },
    EditMap: {
        HeaderLabel: 'Редактор карты',
        SubtitleLabel: 'Все действия сохраняются автоматически',

        SectionResourcesLabel: 'Ресурсы',
        SectionResourcesTreesLabel: 'Деревья',

        SectionFloorLabel: 'Пол',
        SectionFloorGrassLabel: 'Трава',

        SectionAnimalsLabel: 'Животные',
        SectionAnimalsDeerLabel: 'Олень',

        AnimalCreatingRadiusLabel: 'Радиус спавна',

        SectionControlsLabel: 'Управление',
        SectionControlsHintsLabel: 'Подсказки',
        HintLine1: 'ЛКМ — поставить объект или выделить существующее. Перетаскивайте выделенный объект.',
        HintLine2: 'ПКМ или Esc — сбросить выбор.',
        HintLine3: 'Delete или кнопка корзины — удалить объект.',
        SaveButtonLabel: 'Сохранить',
        SavedStatusLabel: 'Сохранено',
    }
}