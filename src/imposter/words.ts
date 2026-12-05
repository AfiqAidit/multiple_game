// Secret words, grouped by category. Everyone but the imposter sees the word; the
// imposter sees only the category. Words in one category should be close enough
// that a clue can be vague and still be honest.
export const CATEGORIES: Record<string, string[]> = {
  'Malaysian food': [
    'Nasi lemak', 'Roti canai', 'Teh tarik', 'Laksa', 'Satay', 'Cendol', 'Char kuey teow', 'Rendang',
    'Mee goreng', 'Nasi kandar', 'Bak kut teh', 'Popiah', 'Ayam percik', 'Kuih lapis', 'Apam balik',
    'Lemang', 'Hokkien mee', 'Curry mee', 'Ikan bakar', 'Sambal',
  ],
  'Places in Malaysia': [
    'Penang', 'Langkawi', 'Petronas Towers', 'Batu Caves', 'Genting Highlands', 'Melaka', 'Putrajaya',
    'Cameron Highlands', 'Kuching', 'Kota Kinabalu', 'Mount Kinabalu', 'Taman Negara', 'Ipoh',
    'Johor Bahru', 'Perhentian Islands', 'Sepang circuit', 'Pasar Seni', 'Bukit Bintang', 'KLIA', 'Shah Alam',
  ],
  Animals: [
    'Elephant', 'Giraffe', 'Penguin', 'Dolphin', 'Tiger', 'Kangaroo', 'Octopus', 'Owl', 'Crocodile',
    'Panda', 'Monkey', 'Hedgehog', 'Flamingo', 'Wolf', 'Turtle', 'Bat', 'Orangutan', 'Cobra', 'Camel', 'Seahorse',
  ],
  'In the office': [
    'Stapler', 'Printer', 'Whiteboard', 'Projector', 'Meeting room', 'Lanyard', 'Coffee machine', 'Sticky notes',
    'Calendar invite', 'Standing desk', 'Headset', 'Lift', 'Pantry', 'Name tag', 'Spreadsheet', 'Pen drive',
    'Office chair', 'Photocopier', 'Presentation', 'Lunch break',
  ],
  Jobs: [
    'Pilot', 'Chef', 'Dentist', 'Firefighter', 'Teacher', 'Farmer', 'Detective', 'Plumber', 'Barista',
    'Architect', 'Journalist', 'Lifeguard', 'Magician', 'Tailor', 'Judge', 'Astronaut', 'Mechanic', 'Nurse',
    'Photographer', 'Grab driver',
  ],
  Sports: [
    'Badminton', 'Football', 'Swimming', 'Sepak takraw', 'Tennis', 'Basketball', 'Cycling', 'Golf',
    'Table tennis', 'Boxing', 'Archery', 'Gymnastics', 'Rugby', 'Volleyball', 'Bowling', 'Diving',
    'Marathon', 'Skateboarding', 'Cricket', 'Futsal',
  ],
  Fruit: [
    'Durian', 'Mango', 'Rambutan', 'Mangosteen', 'Watermelon', 'Banana', 'Pineapple', 'Papaya', 'Jackfruit',
    'Dragon fruit', 'Guava', 'Coconut', 'Lychee', 'Starfruit', 'Strawberry', 'Grapes', 'Pomelo', 'Cempedak',
    'Apple', 'Orange',
  ],
  Transport: [
    'Bicycle', 'LRT', 'Motorbike', 'Ferry', 'Helicopter', 'Taxi', 'Bus', 'Cable car', 'Hot air balloon',
    'Scooter', 'Submarine', 'Tuk-tuk', 'Train', 'Canoe', 'Truck', 'Ambulance', 'Skateboard', 'Jet ski',
    'Monorail', 'Aeroplane',
  ],
  'At home': [
    'Fridge', 'Rice cooker', 'Sofa', 'Ceiling fan', 'Toothbrush', 'Pillow', 'Kettle', 'Mirror', 'Curtains',
    'Washing machine', 'Doormat', 'Broom', 'Wardrobe', 'Remote control', 'Vacuum cleaner', 'Lamp',
    'Bookshelf', 'Wok', 'Microwave', 'Bathtub',
  ],
  'Free time': [
    'Karaoke', 'Camping', 'Fishing', 'Gardening', 'Baking', 'Reading', 'Hiking', 'Photography', 'Chess',
    'Painting', 'Gaming', 'Yoga', 'Shopping', 'Cooking', 'Dancing', 'Binge-watching', 'Jogging', 'Pottery',
    'Birdwatching', 'Board games',
  ],
  Clothes: [
    'Baju kurung', 'Sarong', 'Sneakers', 'Raincoat', 'Tie', 'Flip-flops', 'Hoodie', 'Sunglasses', 'Scarf',
    'Jeans', 'Backpack', 'Uniform', 'Watch', 'Apron', 'Helmet', 'Swimsuit', 'Songkok', 'Gloves', 'Belt', 'Cap',
  ],
  Countries: [
    'Japan', 'Brazil', 'Egypt', 'Australia', 'Iceland', 'India', 'Thailand', 'Canada', 'Italy', 'Turkey',
    'Kenya', 'Mexico', 'South Korea', 'Switzerland', 'Vietnam', 'Argentina', 'Indonesia', 'Norway',
    'New Zealand', 'Saudi Arabia',
  ],
  'Weather and nature': [
    'Thunderstorm', 'Rainbow', 'Waterfall', 'Volcano', 'Monsoon', 'Haze', 'Rainforest', 'Beach', 'Cave',
    'Island', 'Desert', 'River', 'Sunrise', 'Earthquake', 'Fog', 'Glacier', 'Coral reef', 'Swamp', 'Hill', 'Flood',
  ],
  'Tech and gadgets': [
    'Smartphone', 'Wi-Fi', 'Drone', 'Power bank', 'Smartwatch', 'Keyboard', 'Webcam', 'Robot', 'QR code',
    'Bluetooth speaker', 'Laptop', 'Charger', 'Password', 'Emoji', 'Selfie stick', 'Game console', 'Hard disk',
    'Search engine', 'Screenshot', 'Group chat',
  ],
};

export const CATEGORY_NAMES = Object.keys(CATEGORIES);

/** The same word with letter case, spacing and marks ignored, for comparing guesses. */
export function plain(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Whether a guess names the secret word. A missing plural "s" is forgiven. */
export function sameWord(guess: string, word: string): boolean {
  const a = plain(guess);
  const b = plain(word);
  if (!a) return false;
  return a === b || a === `${b}s` || `${a}s` === b;
}
