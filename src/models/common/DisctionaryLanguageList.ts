export type DisctionaryLanguageList = {  //values are stored in /assets/languages/*.ts
    Menu: {
        HeaderLabel: string,
        ContinueButtonLabel: string,
        SettingsButtonLabel: string,
        HelpButtonLabel: string,
        Settings: {
            HeaderLabel: string,
            BackButtonLabel: string,
            LanguageLabel: string,
            LanguageEnglishLabel: string,
            LanguageRussianLabel: string,
            SoundsVolumeLabel: string
        },
        Help: {
            HeaderLabel: string,
            TextEscMenu: string,
            TextMoveCamera: string,
            TextInteract: string
        }
    },
    TopHeader: {
        MenuButtonLabel: string
    },
    EditMap: {
        HeaderLabel: string;
        SubtitleLabel: string;

        SectionResourcesLabel: string;
        SectionResourcesTreesLabel: string;

        SectionFloorLabel: string;
        SectionFloorGrassLabel: string;

        SectionAnimalsLabel: string;
        SectionAnimalsDeerLabel: string;

        AnimalCreatingRadiusLabel: string;

        SectionControlsLabel: string;
        SectionControlsHintsLabel: string;
        HintLine1: string;
        HintLine2: string;
        HintLine3: string;
        SaveButtonLabel: string;
        SavedStatusLabel: string;
    }
}