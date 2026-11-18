import { DisctionaryLanguageList } from '../../models/common/DisctionaryLanguageList';

export const DisctionaryEnList: DisctionaryLanguageList = {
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
        MenuButtonLabel: 'Menu'
    },
    ActionsPanel: {
        BuildButtonLabel: 'Building',
        ScienceButtonLabel: 'Science',
        BuildMenuTitle: 'Buildings',
        PlacingHint: 'LMB — place, RMB / Esc — cancel',
        Buildings: {
            shalash: 'Hut'
        }
    },
    EditMap: {
        HeaderLabel: 'Map editor',
        SubtitleLabel: 'All actions are saved automatically',

        SectionResourcesLabel: 'Resources',
        SectionResourcesTreesLabel: 'Trees',

        SectionFloorLabel: 'Floor',
        SectionFloorGrassLabel: 'Grass',

        SectionAnimalsLabel: 'Animals',
        SectionAnimalsDeerLabel: 'Deer',
        SectionAnimalsHareLabel: 'Hare',

        AnimalCreatingRadiusLabel: 'Creating radius',

        SectionControlsLabel: 'Controls',
        SectionControlsHintsLabel: 'Hints',
        HintLine1: 'LMB — place an item or select an existing one. Drag the selected object.',
        HintLine2: 'RMB or Esc — clear selection.',
        HintLine3: 'Delete or trash button — delete the object.',
        SaveButtonLabel: 'Save',
        SavedStatusLabel: 'Saved',
    }
}