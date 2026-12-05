// The cube pets players choose from, pictures rendered from Kenney's "Cube Pets"
// pack (CC0). Four of them are the teams' mascots.
export const PETS = [
  'beaver', 'bee', 'bunny', 'cat', 'caterpillar', 'chick', 'cow', 'crab', 'deer', 'dog', 'elephant', 'fish',
  'fox', 'giraffe', 'hog', 'koala', 'lion', 'monkey', 'panda', 'parrot', 'penguin', 'pig', 'polar', 'tiger',
] as const;

export const MASCOTS = [PETS.indexOf('tiger'), PETS.indexOf('penguin'), PETS.indexOf('panda'), PETS.indexOf('pig')] as const;

/** The pets a player may take: all but the team mascots. */
export const CHOICES: number[] = PETS.map((_, i) => i).filter((i) => !(MASCOTS as readonly number[]).includes(i));

export const isChoice = (pet: unknown): pet is number => typeof pet === 'number' && CHOICES.includes(pet);

export const petUrl = (pet: number) => `/assets/pets/${PETS[pet] ?? 'cat'}.webp`;
