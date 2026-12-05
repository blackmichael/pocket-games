// Metadata only. Never import a game's implementation or dictionary here.
export const games = [
  {
    id: 'buckyball',
    title: 'Buckyball',
    category: 'Logic',
    description: 'Find 16 mines on a rotating, 92-cell globe.',
    preview: {
      src: '/previews/buckyball-classic-92.webp',
      alt: 'A dense spherical Minesweeper board with covered plum panels and colored number clues.'
    },
    duration: '3–7 minutes',
    href: '/games/buckyball/'
  },
  {
    id: 'fivefold',
    title: 'Fivefold',
    category: 'Words & deduction',
    description: 'Guess the five-letter word in six tries.',
    preview: {
      src: '/previews/fivefold.webp',
      alt: 'Fivefold board with letter guesses and green, yellow, and gray feedback.'
    },
    duration: '3–5 minutes',
    href: '/games/fivefold/'
  },
  {
    id: 'kings',
    title: 'Kings',
    category: 'Logic',
    description: 'Place ten kings without sharing any land.',
    preview: {
      src: '/previews/kings.webp',
      alt: 'Kings board with crowns placed in different colored regions.'
    },
    duration: '2–5 minutes',
    href: '/games/kings/'
  },
  {
    id: 'sunmoon',
    title: 'Catdog',
    category: 'Logic',
    description: 'Balance Poppy and Pigeon using neighbor clues.',
    preview: {
      src: '/previews/catdog.webp',
      alt: 'Six-by-six Catdog board with tan dog and gray-and-white cat portraits, and equals and cross clues.'
    },
    duration: '3–7 minutes',
    href: '/games/catdog/'
  },
  {
    id: 'wordladder',
    title: 'Word Ladder',
    category: 'Words',
    description: 'Connect two words, changing one letter at a time.',
    preview: {
      src: '/previews/wordladder-game-cool.webp',
      alt: 'Word Ladder from GAME toward COOL, showing CAME, COME, and CODE with matching letters in green.'
    },
    duration: '3–7 minutes',
    href: '/games/wordladder/'
  },
  {
    id: 'thread',
    title: 'Ribbon',
    category: 'Logic',
    description: 'Connect the numbers, avoid walls, fill every square.',
    preview: {
      src: '/previews/ribbon-timed-v1.webp',
      alt: 'Ribbon board with colorful curved paths, faint matching cell tints, pastel numbered nodes, a plum End node, and dark barriers.'
    },
    duration: '3–7 minutes',
    href: '/games/ribbon/'
  }
] as const;
