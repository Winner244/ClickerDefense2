/// Картинки анимации с количеством кадров
export interface ImagesToAnimation {
    images: HTMLImageElement[];  //картинки анимации
    frames: number;
}

/// Базовый класс для хранения изображений анимаций в разные стороны (вверх, вниз, влево вбок, влево наискось вверх, влево наискось вниз) - правая сторона зераклится
export interface BaseSideImages {
    imageTop: ImagesToAnimation;  //картинки анимации вверх

    imageBottom: ImagesToAnimation;  //вниз 

    imageLeft: ImagesToAnimation;  //вбок

    imageLeftTop: ImagesToAnimation;  //вбок наискось вверх

    imageLeftBottom: ImagesToAnimation;  //вбок наискось вниз
}

/// Базовый класс для хранения изображений анимаций передвижения (ходьба + бег)
export interface BaseMovingImages {
    imageWalking: BaseSideImages;  //ходьба
    imageRunning: BaseSideImages;  //бег 
}

/// Интерфейс для всех изображений животного
export interface AnimalImages extends BaseMovingImages {
    initialImage: HTMLImageElement;  //начальная картинка животного - для редактора карты - обозначает зону спавна животного и его ареал обитания
    imageEating: ImagesToAnimation;  //поедание пищи
    imageEatingStart: ImagesToAnimation;  //приступаем к поеданию пищи (наклон головы вниз)
    imageLooking: ImagesToAnimation;  //осматривание окрестностей
    imageHearing: ImagesToAnimation;  //прислушивание к звукам
}