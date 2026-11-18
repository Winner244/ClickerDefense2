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
            TextInteract: 'Left mouse click - interact with objects on map'
        }
    },
    TopHeader: {
        MenuButtonLabel: 'Menu',
        PopulationLabel: 'Population',
        WoodLabel: 'Wood',
        FoodLabel: 'Food',
        MapMoveHint: 'Move around the map by holding the right mouse button or with the arrow keys'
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
        GenerateGroundButtonLabel: 'Regenerate',

        SectionAnimalsLabel: 'Animals',
        SectionAnimalsDeerLabel: 'Deer',
        SectionAnimalsHareLabel: 'Hare',
        SectionAnimalsWolfLabel: 'Wolf',

        AnimalCreatingRadiusLabel: 'Creating radius',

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