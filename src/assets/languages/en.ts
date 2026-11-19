import { DisctionaryLanguageList } from '../../models/common/DisctionaryLanguageList';

export const DisctionaryEnList: DisctionaryLanguageList = {
    PageTitle: 'Clicker Game 2',
    Menu: {
        HeaderLabel: 'Menu',
        ContinueButtonLabel: 'Continue',
        SettingsButtonLabel: 'Settings',
        HelpButtonLabel: 'Help',
        Settings: {
            HeaderLabel: 'Settings',
            BackButtonLabel: 'Back',
            LanguageLabel: 'Language',
            LanguageEnglishLabel: 'English',
            LanguageRussianLabel: 'Russian',
            SoundsVolumeLabel: 'Sounds volume'
        },
        Help: {
            HeaderLabel: 'Help',
            TextEscMenu: 'ESC - opens menu',
            TextMoveCamera: 'WASD, arrows, hold left mouse button - move camera',
            TextInteract: 'Left mouse click - interact with objects on map',
            TextSelectUnits: 'Ctrl + hold left mouse button - drag a frame to select several units, right mouse button - clear selection',
            TextUnitOrders: 'Give a selected unit an order by clicking an object: gather resources, hunt or move to the chosen point',
            TextCreatureInfo: 'Right-click an animal or unit - window with information about it'
        }
    },
    TopHeader: {
        MenuButtonLabel: 'Menu',
        PopulationLabel: 'Population',
        WoodLabel: 'Wood',
        FoodLabel: 'Food',
        MapMoveHint: 'Move around the map by holding the left mouse button or with the arrow keys; Ctrl + hold the left button to box-select, right-click to clear selection'
    },
    ActionsPanel: {
        BuildButtonLabel: 'Building',
        ScienceButtonLabel: 'Science',
        BuildMenuTitle: 'Buildings',
        PlacingHint: 'LMB — place, RMB / Esc — cancel',
        NotEnoughResources: 'Not enough resources',
        VillagerName: 'Villager',
        DeselectUnitLabel: 'Deselect',
        Buildings: {
            shalash: 'Hut'
        }
    },
    CreatureInfo: {
        CloseLabel: 'Close',
        HealthLabel: 'Health',
        SpeedLabel: 'Speed',
        RunLabel: 'run',
        AttackLabel: 'Damage per second',
        TameHint: 'A wolf can be tamed if you bring it meat. When a wolf attacks a villager carrying meat, the villager drops it and the wolf snarls for 5 seconds. Lead the villager away and the wolf will eat the meat. Feed it like this 5 times and it becomes a pet.',
        TameProgressLabel: 'Taming',
        TamedText: 'Pet wolf: follows villagers and protects them from predators. Select it to give orders.',
        FollowLabel: 'Follow villagers',
        Names: {
            Villager: 'Villager',
            Wolf: 'Wolf',
            Hare: 'Hare',
            Deer: 'Deer'
        },
        Descriptions: {
            Villager: 'Can gather crops, chop trees and hunt.',
            Wolf: 'Predator. Hunts hares and deer, attacks villagers who come close.',
            Hare: 'Shy and fast. Gives a little meat.',
            Deer: 'Peaceful animal. Runs away from danger. Gives a lot of meat.'
        }
    },
    BuildingDialog: {
        MoveLabel: 'Move',
        DemolishLabel: 'Demolish building',
        ConfirmTitle: 'Demolish building?',
        ConfirmText: 'The building «{name}» will be demolished.',
        RefundLabel: '50% of resources returned:',
        ConfirmYes: 'Demolish',
        ConfirmNo: 'Cancel',
        CloseLabel: 'Close',
        Descriptions: {
            shalash: 'A dwelling that increases population and brings coin income'
        }
    },
    BuildingsSettings: {
        HeaderLabel: 'Buildings settings',
        SubtitleLabel: 'Building costs and bonuses. Changes are saved immediately.',
        CostLabel: 'Cost',
        GivesLabel: 'Gives',
        WoodLabel: 'Wood',
        FoodLabel: 'Food',
        PopulationLabel: 'Population',
        ResetLabel: 'Reset',
        BackLabel: 'To game'
    },
    EditMap: {
        HeaderLabel: 'Map editor',
        SubtitleLabel: 'All actions are saved automatically',

        SectionResourcesTreesLabel: 'Trees',
        TreeLabel: 'Tree',
        FruitTreeLabel: 'Fruit tree',
        FruitTreeShortLabel: 'Fruit',
        SectionBushesLabel: 'Bushes',
        BushLabel: 'Bush',
        BerryBushLabel: 'Berry bush',
        BerryBushShortLabel: 'Berry',
        GrassLabel: 'Grass',

        SectionFloorLabel: 'Floor',
        SectionFloorGrassLabel: 'Grass',

        SectionGroundLabel: 'Surface',
        /** Подписи типов поверхности в порядке Ground.TEXTURE_URLS */
        GroundTypeLabels: [
            'Grass',
            'Dark grass',
            'Dry grass',
            'Dirt',
            'Sand',
            'Wet sand',
            'Gravel',
            'Pebbles',
            'Cobblestone',
            'Stone slabs',
            'Rock',
            'Mud',
            'Swamp',
            'Moss',
            'Clover',
            'Flower meadow',
            'Autumn leaves',
            'Pine needles',
            'Snow',
            'Ice',
            'Frosty grass',
            'Plowed field',
            'Clay',
            'Cracked earth',
            'Ashes',
            'Volcanic rock',
            'Shallow water',
            'Deep water',
            'Wooden planks',
            'Straw',
            'Red sand',
            'Trampled path',
            'Tall grass',
            'Mossy stones',
        ],
        GroundEraseLabel: 'Erase',
        BrushSizeLabel: 'Brush size',

        SectionAnimalsLabel: 'Animals',
        SectionAnimalsDeerLabel: 'Deer',
        SectionAnimalsHareLabel: 'Hare',
        SectionAnimalsWolfLabel: 'Wolf',


        SectionControlsLabel: 'Controls',
        SectionControlsHintsLabel: 'Hints',
        HintLine1: 'LMB — place an item or select an existing one. Drag the selected object.',
        HintLine2: 'RMB or Esc — clear selection.',
        HintLine3: 'Delete or trash button — delete the object.',
        HintLine4: 'Ctrl + Z — undo the last action.',
        HintLine5: 'Surface: pick a type and paint with the left mouse button held, pan with the right one.',
        SaveButtonLabel: 'Save',
        SavedStatusLabel: 'Saved',
    }
}