// Las seis flores, en el orden en que las usa todo el motor. Sin dependencias: la portada también lo lee.
export const SPECIES = ['rosa', 'amapola', 'margarita', 'lavanda', 'aciano', 'cosmos'] as const;
export type Species = (typeof SPECIES)[number];

export const LATIN: Record<Species, string> = {
  rosa: 'Rosa × centifolia',
  amapola: 'Papaver rhoeas',
  margarita: 'Leucanthemum vulgare',
  lavanda: 'Lavandula angustifolia',
  aciano: 'Centaurea cyanus',
  cosmos: 'Cosmos bipinnatus',
};
