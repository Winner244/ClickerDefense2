import { DisctionaryLanguageList } from '../../models/common/DisctionaryLanguageList';

export const DisctionaryRuList: DisctionaryLanguageList = {
    PageTitle: 'Игра Кликер 2',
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
            TextMoveCamera: 'AWSD, стрелочки, зажатая левая кнопка мыши - для перемещения по карте',
            TextInteract: 'Клик левой кнопкой мыши - для взаимодействия с объектами на карте',
            TextSelectUnits: 'Ctrl + зажатая левая кнопка мыши - рамка для выделения нескольких юнитов, правая кнопка мыши - снять выделение',
            TextUnitOrders: 'Выделенному юниту можно дать задание кликом по объекту: добыча ресурсов, охота или перемещение в указанную точку'
        }
    },
    TopHeader: {
        MenuButtonLabel: 'Меню',
        PopulationLabel: 'Население',
        WoodLabel: 'Древесина',
        FoodLabel: 'Еда',
        MapMoveHint: 'Перемещение по карте зажатием левой кнопки мыши или на стрелочки; рамка выделения — Ctrl + зажатая левая, снять выделение — правая'
    },
    ActionsPanel: {
        BuildButtonLabel: 'Строительство',
        ScienceButtonLabel: 'Наука',
        BuildMenuTitle: 'Строения',
        PlacingHint: 'ЛКМ — поставить, ПКМ / Esc — отмена',
        NotEnoughResources: 'Не хватает ресурсов',
        VillagerName: 'Житель',
        DeselectUnitLabel: 'Снять выделение',
        Buildings: {
            shalash: 'Шалаш'
        }
    },
    BuildingDialog: {
        MoveLabel: 'Переместить',
        DemolishLabel: 'Снести строение',
        ConfirmTitle: 'Снести строение?',
        ConfirmText: 'Будет снесено строение «{name}».',
        RefundLabel: 'Возврат 50% ресурсов:',
        ConfirmYes: 'Снести',
        ConfirmNo: 'Отмена',
        CloseLabel: 'Закрыть',
        Descriptions: {
            shalash: 'Жилище увеличивает население и даёт доход в монетах'
        }
    },
    BuildingsSettings: {
        HeaderLabel: 'Настройка строений',
        SubtitleLabel: 'Стоимость и бонусы строений. Изменения сохраняются сразу.',
        CostLabel: 'Стоимость',
        GivesLabel: 'Даёт',
        WoodLabel: 'Древесина',
        FoodLabel: 'Еда',
        PopulationLabel: 'Жители',
        ResetLabel: 'Сбросить',
        BackLabel: 'В игру'
    },
    EditMap: {
        HeaderLabel: 'Редактор карты',
        SubtitleLabel: 'Все действия сохраняются автоматически',

        SectionResourcesTreesLabel: 'Деревья',
        TreeLabel: 'Дерево',
        FruitTreeLabel: 'Фруктовое дерево',
        FruitTreeShortLabel: 'Фруктовое',
        SectionBushesLabel: 'Кусты',
        BushLabel: 'Куст',
        BerryBushLabel: 'Ягодный куст',
        BerryBushShortLabel: 'Ягодный',
        GrassLabel: 'Трава',

        SectionFloorLabel: 'Пол',
        SectionFloorGrassLabel: 'Трава',

        SectionGroundLabel: 'Поверхность',
        /** Подписи типов поверхности в порядке Ground.TEXTURE_URLS */
        GroundTypeLabels: [
            'Трава',
            'Тёмная трава',
            'Сухая трава',
            'Земля',
            'Песок',
            'Мокрый песок',
            'Гравий',
            'Галька',
            'Брусчатка',
            'Каменные плиты',
            'Скала',
            'Грязь',
            'Болото',
            'Мох',
            'Клевер',
            'Луг с цветами',
            'Осенние листья',
            'Хвоя',
            'Снег',
            'Лёд',
            'Иней на траве',
            'Пашня',
            'Глина',
            'Потрескавшаяся земля',
            'Пепелище',
            'Вулканическая порода',
            'Мелководье',
            'Глубокая вода',
            'Деревянный настил',
            'Солома',
            'Красный песок',
            'Утоптанная тропа',
            'Высокая трава',
            'Замшелые камни',
        ],
        GroundEraseLabel: 'Очистка',
        BrushSizeLabel: 'Размер кисти',

        SectionAnimalsLabel: 'Животные',
        SectionAnimalsDeerLabel: 'Олень',
        SectionAnimalsHareLabel: 'Заяц',
        SectionAnimalsWolfLabel: 'Волк',


        SectionControlsLabel: 'Управление',
        SectionControlsHintsLabel: 'Подсказки',
        HintLine1: 'ЛКМ — поставить объект или выделить существующее. Перетаскивайте выделенный объект.',
        HintLine2: 'ПКМ или Esc — сбросить выбор.',
        HintLine3: 'Delete или кнопка корзины — удалить объект.',
        HintLine4: 'Ctrl + Z — отменить последнее действие.',
        HintLine5: 'Поверхность: выберите тип и рисуйте зажатой ЛКМ, карту двигайте ПКМ.',
        SaveButtonLabel: 'Сохранить',
        SavedStatusLabel: 'Сохранено',
    }
}