import type { CuratedIcon } from './curated-icons.ts'

const svg = (raw: string) =>
  raw.replace(
    /<svg[^>]*>/,
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
  )

export const EXTRA_CURATED_ICONS: readonly CuratedIcon[] = Object.freeze([
  {
    id: 'extra-party-popper',
    name: 'Lança confete',
    category: 'Festas',
    keywords: ['lanca', 'confete', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M10 2.015a3 3 0 0 1 .836 3.216" /> <path d="M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2" /> <path d="M15 2h.01" /> <path d="M21 16h.01" /> <path d="M22 11.764a3 3 0 0 0-4.246.247" /> <path d="M22 7h.01" /> <path d="M3.828 15.828 8.13 20.13" /> <path d="m5.46 11.462 7.001 7" /> <path d="M6 3h.01" /> <path d="M6.591 8.465a1 1 0 0 1 1.585-.249l7.595 7.454a1 1 0 0 1-.341 1.646l-12.134 4.68A1 1 0 0 1 2 20.713L6.54 8.579z" /></svg>'
    ),
  },
  {
    id: 'extra-cake',
    name: 'Bolo',
    category: 'Festas',
    keywords: ['bolo', 'doce', 'aniversario', 'festa', 'comemoracao', 'decoracao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8" /> <path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1" /> <path d="M2 21h20" /> <path d="M7 8v3" /> <path d="M12 8v3" /> <path d="M17 8v3" /> <path d="M7 4h.01" /> <path d="M12 4h.01" /> <path d="M17 4h.01" /></svg>'
    ),
  },
  {
    id: 'extra-balloon',
    name: 'Balão',
    category: 'Festas',
    keywords: ['balao', 'festa', 'decoracao', 'comemoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 16v1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v1" /> <path d="M12 6a2 2 0 0 1 2 2" /> <path d="M18 8c0 4-3.5 8-6 8s-6-4-6-8a6 6 0 0 1 12 0" /></svg>'
    ),
  },
  {
    id: 'extra-confetti',
    name: 'Confete',
    category: 'Festas',
    keywords: ['confete', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M4 5h2" /> <path d="M5 4v2" /> <path d="M11.5 4l-.5 2" /> <path d="M18 5h2" /> <path d="M19 4v2" /> <path d="M15 9l-1 1" /> <path d="M18 13l2 -.5" /> <path d="M18 19h2" /> <path d="M19 18v2" /> <path d="M14 16.518l-6.518 -6.518l-4.39 9.58a1 1 0 0 0 1.329 1.329l9.579 -4.39" /></svg>'
    ),
  },
  {
    id: 'extra-gift',
    name: 'Presente',
    category: 'Festas',
    keywords: ['presente', 'lembranca', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 7v14" /> <path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8" /> <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5" /> <rect x="3" y="7" width="18" height="4" rx="1" /></svg>'
    ),
  },
  {
    id: 'extra-ribbon',
    name: 'Laço de fita',
    category: 'Festas',
    keywords: ['laco', 'fita', 'campanha', 'apoio', 'festa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 11.22C11 9.997 10 9 10 8a2 2 0 0 1 4 0c0 1-.998 2.002-2.01 3.22" /> <path d="m12 18 2.57-3.5" /> <path d="M6.243 9.016a7 7 0 0 1 11.507-.009" /> <path d="M9.35 14.53 12 11.22" /> <path d="M9.35 14.53C7.728 12.246 6 10.221 6 7a6 5 0 0 1 12 0c-.005 3.22-1.778 5.235-3.43 7.5l3.557 4.527a1 1 0 0 1-.203 1.43l-1.894 1.36a1 1 0 0 1-1.384-.215L12 18l-2.679 3.593a1 1 0 0 1-1.39.213l-1.865-1.353a1 1 0 0 1-.203-1.422z" /></svg>'
    ),
  },
  {
    id: 'extra-cake-slice',
    name: 'Fatia de bolo',
    category: 'Festas',
    keywords: ['fatia', 'bolo', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M16 13H3" /> <path d="M16 17H3" /> <path d="m7.2 7.9-3.388 2.5A2 2 0 0 0 3 12.01V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8.654c0-2-2.44-6.026-6.44-8.026a1 1 0 0 0-1.082.057L10.4 5.6" /> <circle cx="9" cy="7" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-cupcake',
    name: 'Cupcake',
    category: 'Festas',
    keywords: ['cupcake', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 22v-9" /> <path d="M14 4h1a3 3 0 0 1 3 3l-.004.125A4 4 0 0 1 21 11v2" /> <path d="m15.5 22 1.5-9" /> <path d="M21 13a1 1 0 0 1 .919 1.394l-2.74 6.394A2 2 0 0 1 17.34 22H6.659a2 2 0 0 1-1.838-1.212l-2.74-6.394A1 1 0 0 1 3 13z" /> <path d="M3 13v-2a4 4 0 0 1 3.003-3.875L6 7a3 3 0 0 1 3-3h1" /> <path d="M8.5 22 7 13" /> <circle cx="12" cy="4" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-cherry',
    name: 'Cereja',
    category: 'Festas',
    keywords: ['cereja', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3" /> <path d="M12 17a5 5 0 0 0 10 0c0-2.76-2.5-5-5-3-2.5-2-5 .24-5 3" /> <path d="M7 14c3.22-2.91 4.29-8.75 5-12 1.66 2.38 4.94 9 5 12" /> <path d="M22 9c-4.29 0-7.14-2.33-10-7 5.71 0 10 4.67 10 7" /></svg>'
    ),
  },
  {
    id: 'extra-bow',
    name: 'Arco e flecha',
    category: 'Festas',
    keywords: ['arco', 'flecha', 'alvo', 'cupido', 'festa', 'jogo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M17 3h4v4" /> <path d="M21 3l-15 15" /> <path d="M3 18h3v3" /> <path d="M16.5 20c1.576 -1.576 2.5 -4.095 2.5 -6.5c0 -4.81 -3.69 -8.5 -8.5 -8.5c-2.415 0 -4.922 .913 -6.5 2.5l12.5 12.5" /></svg>'
    ),
  },
  {
    id: 'extra-sparkles',
    name: 'Brilhos',
    category: 'Festas',
    keywords: ['brilhos', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /> <path d="M20 2v4" /> <path d="M22 4h-4" /> <circle cx="4" cy="20" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-flag',
    name: 'Bandeira',
    category: 'Festas',
    keywords: ['bandeira', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528" /></svg>'
    ),
  },
  {
    id: 'extra-triangle',
    name: 'Triângulo',
    category: 'Festas',
    keywords: ['triangulo', 'instrumento', 'musical', 'musica', 'festa'],
    source: 'Lucide',
    svg: svg('<svg><path d="M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /></svg>'),
  },
  {
    id: 'extra-music',
    name: 'Música',
    category: 'Festas',
    keywords: ['musica', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19" /> <circle cx="18" cy="16" r="3" /> <circle cx="6" cy="19" r="3" /></svg>'
    ),
  },
  {
    id: 'extra-heart',
    name: 'Coração',
    category: 'Festas',
    keywords: ['coracao', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" /></svg>'
    ),
  },
  {
    id: 'extra-clapperboard',
    name: 'Claquete',
    category: 'Festas',
    keywords: ['claquete', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m12.296 3.464 3.02 3.956" /> <path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z" /> <path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /> <path d="m6.18 5.276 3.1 3.899" /></svg>'
    ),
  },
  {
    id: 'extra-ticket',
    name: 'Ingresso',
    category: 'Festas',
    keywords: ['ingresso', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" /> <path d="M13 5v2" /> <path d="M13 17v2" /> <path d="M13 11v2" /></svg>'
    ),
  },
  {
    id: 'extra-medal',
    name: 'Medalha',
    category: 'Festas',
    keywords: ['medalha', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15" /> <path d="M11 12 5.12 2.2" /> <path d="m13 12 5.88-9.8" /> <path d="M8 7h8" /> <circle cx="12" cy="17" r="5" /> <path d="M12 18v-2h-.5" /></svg>'
    ),
  },
  {
    id: 'extra-award',
    name: 'Prêmio',
    category: 'Festas',
    keywords: ['premio', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" /> <circle cx="12" cy="8" r="6" /></svg>'
    ),
  },
  {
    id: 'extra-calendar-heart',
    name: 'Calendário comemorativo',
    category: 'Festas',
    keywords: ['calendario', 'comemorativo', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12.127 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5.125" /> <path d="M14.62 17.8A2.25 2.25 0 1 1 18 14.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z" /> <path d="M16 2v3" /> <path d="M3 9h18" /> <path d="M8 2v3" /></svg>'
    ),
  },
  {
    id: 'extra-heart-handshake',
    name: 'Coração com aperto de mãos',
    category: 'Festas',
    keywords: ['coracao', 'maos', 'amizade', 'parceria', 'uniao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762" /></svg>'
    ),
  },
  {
    id: 'extra-star',
    name: 'Estrela',
    category: 'Festas',
    keywords: ['estrela', 'festa', 'comemoracao', 'decoracao', 'aniversario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" /></svg>'
    ),
  },
  {
    id: 'extra-cat',
    name: 'Gato',
    category: 'Pets',
    keywords: ['gato', 'felino', 'pet', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7s4.72.23 6.5 2.23A9 9 0 0 1 12 5" /> <path d="M8 14v.5" /> <path d="M16 14v.5" /> <path d="M11.25 16.25h1.5L12 17z" /></svg>'
    ),
  },
  {
    id: 'extra-dog',
    name: 'Cachorro',
    category: 'Pets',
    keywords: ['cachorro', 'canino', 'pet', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11.25 16.25h1.5L12 17z" /> <path d="M16 14v.5" /> <path d="M4.42 11.247A13.2 13.2 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.7 11.7 0 0 0-.493-3.309" /> <path d="M8 14v.5" /> <path d="M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.5 7.5 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5" /></svg>'
    ),
  },
  {
    id: 'extra-paw',
    name: 'Pata',
    category: 'Pets',
    keywords: ['pata', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M14.7 13.5c-1.1 -2 -1.441 -2.5 -2.7 -2.5c-1.259 0 -1.736 .755 -2.836 2.747c-.942 1.703 -2.846 1.845 -3.321 3.291c-.097 .265 -.145 .677 -.143 .962c0 1.176 .787 2 1.8 2c1.259 0 3 -1 4.5 -1s3.241 1 4.5 1c1.013 0 1.8 -.823 1.8 -2c0 -.285 -.049 -.697 -.146 -.962c-.475 -1.451 -2.512 -1.835 -3.454 -3.538" /> <path d="M20.188 8.082a1.039 1.039 0 0 0 -.406 -.082h-.015c-.735 .012 -1.56 .75 -1.993 1.866c-.519 1.335 -.28 2.7 .538 3.052c.129 .055 .267 .082 .406 .082c.739 0 1.575 -.742 2.011 -1.866c.516 -1.335 .273 -2.7 -.54 -3.052l-.001 0" /> <path d="M9.474 9c.055 0 .109 0 .163 -.011c.944 -.128 1.533 -1.346 1.32 -2.722c-.203 -1.297 -1.047 -2.267 -1.932 -2.267c-.055 0 -.109 0 -.163 .011c-.944 .128 -1.533 1.346 -1.32 2.722c.204 1.293 1.048 2.267 1.933 2.267" /> <path d="M16.456 6.733c.214 -1.376 -.375 -2.594 -1.32 -2.722a1.164 1.164 0 0 0 -.162 -.011c-.885 0 -1.728 .97 -1.93 2.267c-.214 1.376 .375 2.594 1.32 2.722c.054 .007 .108 .011 .162 .011c.885 0 1.73 -.974 1.93 -2.267" /> <path d="M5.69 12.918c.816 -.352 1.054 -1.719 .536 -3.052c-.436 -1.124 -1.271 -1.866 -2.009 -1.866c-.14 0 -.277 .027 -.407 .082c-.816 .352 -1.054 1.719 -.536 3.052c.436 1.124 1.271 1.866 2.009 1.866c.14 0 .277 -.027 .407 -.082" /></svg>'
    ),
  },
  {
    id: 'extra-fish',
    name: 'Peixe',
    category: 'Pets',
    keywords: ['peixe', 'aquario', 'pet', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M6.5 12c.94-3.46 4.94-6 8.5-6s6.06 2.54 7 6c-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6" /> <path d="M18 12v.5" /> <path d="M16 17.93a9.77 9.77 0 0 1 0-11.86" /> <path d="M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33" /> <path d="M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4" /> <path d="m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98" /></svg>'
    ),
  },
  {
    id: 'extra-bird',
    name: 'Pássaro',
    category: 'Pets',
    keywords: ['passaro', 'ave', 'pet', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M16 7h.01" /> <path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20" /> <path d="m20 7 2 .5-2 .5" /> <path d="M10 18v3" /> <path d="M14 17.75V21" /> <path d="M7 18a6 6 0 0 0 3.84-10.61" /></svg>'
    ),
  },
  {
    id: 'extra-rabbit',
    name: 'Coelho',
    category: 'Pets',
    keywords: ['coelho', 'lebre', 'pet', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M13 16a3 3 0 0 1 2.24 5" /> <path d="M18 12h.01" /> <path d="M18 21h-8a4 4 0 0 1-4-4 7 7 0 0 1 7-7h.2L9.6 6.4a1 1 0 1 1 2.8-2.8L15.8 7h.2c3.3 0 6 2.7 6 6v1a2 2 0 0 1-2 2h-1a3 3 0 0 0-3 3" /> <path d="M20 8.54V4a2 2 0 1 0-4 0v3" /> <path d="M7.612 12.524a3 3 0 1 0-1.6 4.3" /></svg>'
    ),
  },
  {
    id: 'extra-bone',
    name: 'Osso',
    category: 'Pets',
    keywords: ['osso', 'brinquedo', 'pet', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z" /></svg>'
    ),
  },
  {
    id: 'extra-birdhouse',
    name: 'Casa de passarinho',
    category: 'Pets',
    keywords: ['casa', 'passarinho', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 18v4" /> <path d="m17 18 1.956-11.468" /> <path d="m3 8 7.82-5.615a2 2 0 0 1 2.36 0L21 8" /> <path d="M4 18h16" /> <path d="M7 18 5.044 6.532" /> <circle cx="12" cy="10" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-turtle',
    name: 'Tartaruga',
    category: 'Pets',
    keywords: ['tartaruga', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m12 10 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a8 8 0 1 0-16 0v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3l2-4z" /> <path d="M4.82 7.9 8 10" /> <path d="M15.18 7.9 12 10" /> <path d="M16.93 10H20a2 2 0 0 1 0 4H2" /></svg>'
    ),
  },
  {
    id: 'extra-bug',
    name: 'Inseto',
    category: 'Pets',
    keywords: ['inseto', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 20v-9" /> <path d="M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z" /> <path d="M14.12 3.88 16 2" /> <path d="M21 21a4 4 0 0 0-3.81-4" /> <path d="M21 5a4 4 0 0 1-3.55 3.97" /> <path d="M22 13h-4" /> <path d="M3 21a4 4 0 0 1 3.81-4" /> <path d="M3 5a4 4 0 0 0 3.55 3.97" /> <path d="M6 13H2" /> <path d="m8 2 1.88 1.88" /> <path d="M9 7.13V6a3 3 0 1 1 6 0v1.13" /></svg>'
    ),
  },
  {
    id: 'extra-feather',
    name: 'Pena',
    category: 'Pets',
    keywords: ['pena', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14.086 18.412A2 2 0 0 1 12.67 19H5v-7.672a2 2 0 0 1 .586-1.414L11.75 3.75a6 6 0 1 1 8.49 8.49z" /> <path d="M16 8 2 22" /> <path d="M17.488 15H9" /></svg>'
    ),
  },
  {
    id: 'extra-fish-symbol',
    name: 'Peixe estilizado',
    category: 'Pets',
    keywords: ['peixe', 'estilizado', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg('<svg><path d="M2 16s9-15 20-4C11 23 2 8 2 8" /></svg>'),
  },
  {
    id: 'extra-egg',
    name: 'Ovo',
    category: 'Pets',
    keywords: ['ovo', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg('<svg><path d="M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12" /></svg>'),
  },
  {
    id: 'extra-dog-bowl',
    name: 'Tigela de cachorro',
    category: 'Pets',
    keywords: ['tigela', 'cachorro', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M10 15l5.586 -5.585a2 2 0 1 1 3.414 -1.415a2 2 0 1 1 -1.413 3.414l-3.587 3.586" /> <path d="M12 13l-3.586 -3.585a2 2 0 1 0 -3.414 -1.415a2 2 0 1 0 1.413 3.414l3.587 3.586" /> <path d="M3 20h18c-.175 -1.671 -.046 -3.345 -2 -5h-14c-1.333 1 -2 2.667 -2 5" /></svg>'
    ),
  },
  {
    id: 'extra-horse',
    name: 'Cavalo',
    category: 'Pets',
    keywords: ['cavalo', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M7 10l-.85 8.507a1.357 1.357 0 0 0 1.35 1.493h.146a2 2 0 0 0 1.857 -1.257l.994 -2.486a2 2 0 0 1 1.857 -1.257h1.292a2 2 0 0 1 1.857 1.257l.994 2.486a2 2 0 0 0 1.857 1.257h.146a1.37 1.37 0 0 0 1.364 -1.494l-.864 -9.506h-8c0 -3 -3 -5 -6 -5l-3 6l2 2l3 -2" /> <path d="M22 14v-2a3 3 0 0 0 -3 -3" /></svg>'
    ),
  },
  {
    id: 'extra-snail',
    name: 'Caracol',
    category: 'Pets',
    keywords: ['caracol', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 13a6 6 0 1 0 12 0 4 4 0 1 0-8 0 2 2 0 0 0 4 0" /> <circle cx="10" cy="13" r="8" /> <path d="M2 21h12c4.4 0 8-3.6 8-8V7a2 2 0 1 0-4 0v6" /> <path d="m18 3 1.1 2.2" /> <path d="m22 3-1.1 2.2" /></svg>'
    ),
  },
  {
    id: 'extra-fish-bone',
    name: 'Espinha de peixe',
    category: 'Pets',
    keywords: ['espinha', 'peixe', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M16.69 7.44a6.973 6.973 0 0 0 -1.69 4.56a6.97 6.97 0 0 0 1.699 4.571c1.914 -.684 3.691 -2.183 5.301 -4.565c-1.613 -2.384 -3.394 -3.883 -5.312 -4.565" /> <path d="M2 9.504a40.73 40.73 0 0 0 2.422 2.504a39.679 39.679 0 0 0 -2.422 2.498" /> <path d="M18 11v.01" /> <path d="M4.422 12h10.578" /> <path d="M7 10v4" /> <path d="M11 8v8" /></svg>'
    ),
  },
  {
    id: 'extra-bowl',
    name: 'Tigela',
    category: 'Pets',
    keywords: ['tigela', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M4 8h16a1 1 0 0 1 1 1v.5c0 1.5 -2.517 5.573 -4 6.5v1a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-1c-1.687 -1.054 -4 -5 -4 -6.5v-.5a1 1 0 0 1 1 -1" /></svg>'
    ),
  },
  {
    id: 'extra-paw-off',
    name: 'Pata riscada',
    category: 'Pets',
    keywords: ['pata', 'riscada', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M11.168 11.154c-.71 .31 -1.184 1.107 -2 2.593c-.942 1.703 -2.846 1.845 -3.321 3.291c-.097 .265 -.145 .677 -.143 .962c0 1.176 .787 2 1.8 2c1.259 0 3 -1 4.5 -1s3.241 1 4.5 1c.927 0 1.664 -.689 1.783 -1.708" /> <path d="M20.188 8.082a1.039 1.039 0 0 0 -.406 -.082h-.015c-.735 .012 -1.56 .75 -1.993 1.866c-.519 1.335 -.28 2.7 .538 3.052c.129 .055 .267 .082 .406 .082c.739 0 1.575 -.742 2.011 -1.866c.516 -1.335 .273 -2.7 -.54 -3.052l-.001 0" /> <path d="M11 6.992a3.608 3.608 0 0 0 -.04 -.725c-.203 -1.297 -1.047 -2.267 -1.932 -2.267a1.237 1.237 0 0 0 -.758 .265" /> <path d="M16.456 6.733c.214 -1.376 -.375 -2.594 -1.32 -2.722a1.164 1.164 0 0 0 -.162 -.011c-.885 0 -1.728 .97 -1.93 2.267c-.214 1.376 .375 2.594 1.32 2.722c.054 .007 .108 .011 .162 .011c.885 0 1.73 -.974 1.93 -2.267" /> <path d="M5.69 12.918c.816 -.352 1.054 -1.719 .536 -3.052c-.436 -1.124 -1.271 -1.866 -2.009 -1.866c-.14 0 -.277 .027 -.407 .082c-.816 .352 -1.054 1.719 -.536 3.052c.436 1.124 1.271 1.866 2.009 1.866c.14 0 .277 -.027 .407 -.082" /> <path d="M3 3l18 18" /></svg>'
    ),
  },
  {
    id: 'extra-bone-off',
    name: 'Osso riscado',
    category: 'Pets',
    keywords: ['osso', 'riscado', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M12.5 8.502l.38 -.38a3 3 0 1 1 5.12 -2.122a3 3 0 1 1 -2.12 5.122l-.372 .372m-2.008 2.008l-2.378 2.378a3 3 0 1 1 -5.117 2.297l0 -.177l-.176 0a3 3 0 1 1 2.298 -5.115l2.378 -2.378" /> <path d="M3 3l18 18" /></svg>'
    ),
  },
  {
    id: 'extra-vaccine-bottle',
    name: 'Frasco de vacina',
    category: 'Pets',
    keywords: ['frasco', 'vacina', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M9 4a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v1a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -1" /> <path d="M10 6v.98c0 .877 -.634 1.626 -1.5 1.77c-.866 .144 -1.5 .893 -1.5 1.77v8.48a2 2 0 0 0 2 2h6a2 2 0 0 0 2 -2v-8.48c0 -.877 -.634 -1.626 -1.5 -1.77a1.795 1.795 0 0 1 -1.5 -1.77v-.98" /> <path d="M7 12h10" /> <path d="M7 18h10" /> <path d="M11 15h2" /></svg>'
    ),
  },
  {
    id: 'extra-fish-hook',
    name: 'Anzol',
    category: 'Pets',
    keywords: ['anzol', 'animal', 'bicho', 'racao', 'veterinario'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M16 9v6a5 5 0 0 1 -10 0v-4l3 3" /> <path d="M14 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M16 5v-2" /></svg>'
    ),
  },
  {
    id: 'extra-house',
    name: 'Casa',
    category: 'Casa e Limpeza',
    keywords: ['casa', 'moradia', 'lar', 'limpeza'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /> <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>'
    ),
  },
  {
    id: 'extra-sofa',
    name: 'Sofá',
    category: 'Casa e Limpeza',
    keywords: ['sofa', 'movel', 'sala', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3" /> <path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z" /> <path d="M4 18v2" /> <path d="M20 18v2" /> <path d="M12 4v9" /></svg>'
    ),
  },
  {
    id: 'extra-bed',
    name: 'Cama',
    category: 'Casa e Limpeza',
    keywords: ['cama', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg('<svg><path d="M2 4v16" /> <path d="M2 8h18a2 2 0 0 1 2 2v10" /> <path d="M2 17h20" /> <path d="M6 8v9" /></svg>'),
  },
  {
    id: 'extra-lamp',
    name: 'Luminária',
    category: 'Casa e Limpeza',
    keywords: ['luminaria', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 12v6" /> <path d="M4.077 10.615A1 1 0 0 0 5 12h14a1 1 0 0 0 .923-1.385l-3.077-7.384A2 2 0 0 0 15 2H9a2 2 0 0 0-1.846 1.23Z" /> <path d="M8 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z" /></svg>'
    ),
  },
  {
    id: 'extra-lamp-ceiling',
    name: 'Luminária de teto',
    category: 'Casa e Limpeza',
    keywords: ['luminaria', 'teto', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 2v5" /> <path d="M14.829 15.998a3 3 0 1 1-5.658 0" /> <path d="M20.92 14.606A1 1 0 0 1 20 16H4a1 1 0 0 1-.92-1.394l3-7A1 1 0 0 1 7 7h10a1 1 0 0 1 .92.606z" /></svg>'
    ),
  },
  {
    id: 'extra-door',
    name: 'Porta',
    category: 'Casa e Limpeza',
    keywords: ['porta', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg('<svg><path d="M14 12v.01" /> <path d="M3 21h18" /> <path d="M6 21v-16a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v16" /></svg>'),
  },
  {
    id: 'extra-key',
    name: 'Chave',
    category: 'Casa e Limpeza',
    keywords: ['chave', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m2 21 9.6-9.6" /> <path d="m7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19" /> <circle cx="15.5" cy="7.5" r="5.5" /></svg>'
    ),
  },
  {
    id: 'extra-washing-machine',
    name: 'Máquina de lavar',
    category: 'Casa e Limpeza',
    keywords: ['maquina', 'lavar', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M3 6h3" /> <path d="M17 6h.01" /> <rect width="18" height="20" x="3" y="2" rx="2" /> <circle cx="12" cy="13" r="5" /> <path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5" /></svg>'
    ),
  },
  {
    id: 'extra-broom',
    name: 'Vassoura',
    category: 'Casa e Limpeza',
    keywords: ['vassoura', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M13.5 10.5 22 2" /> <path d="M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204z" /> <path d="m5 18 2-2" /> <path d="m7.699 10.7 5.602 5.601" /></svg>'
    ),
  },
  {
    id: 'extra-bucket',
    name: 'Balde',
    category: 'Casa e Limpeza',
    keywords: ['balde', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M4 7a8 4 0 1 0 16 0a8 4 0 1 0 -16 0" /> <path d="M4 7c0 .664 .088 1.324 .263 1.965l2.737 10.035c.5 1.5 2.239 2 5 2s4.5 -.5 5 -2c.333 -1 1.246 -4.345 2.737 -10.035a7.45 7.45 0 0 0 .263 -1.965" /></svg>'
    ),
  },
  {
    id: 'extra-paint-roller',
    name: 'Rolo de pintura',
    category: 'Casa e Limpeza',
    keywords: ['rolo', 'pintura', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="16" height="6" x="2" y="2" rx="2" /> <path d="M10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /> <rect width="4" height="6" x="8" y="16" rx="1" /></svg>'
    ),
  },
  {
    id: 'extra-refrigerator',
    name: 'Geladeira',
    category: 'Casa e Limpeza',
    keywords: ['geladeira', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" /> <path d="M5 10h14" /> <path d="M15 7v6" /></svg>'
    ),
  },
  {
    id: 'extra-microwave',
    name: 'Micro-ondas',
    category: 'Casa e Limpeza',
    keywords: ['micro', 'ondas', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="20" height="15" x="2" y="4" rx="2" /> <rect width="8" height="7" x="6" y="8" rx="1" /> <path d="M18 8v7" /> <path d="M6 19v2" /> <path d="M18 19v2" /></svg>'
    ),
  },
  {
    id: 'extra-bath',
    name: 'Banheira',
    category: 'Casa e Limpeza',
    keywords: ['banheira', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M10 4 8 6" /> <path d="M17 19v2" /> <path d="M2 12h20" /> <path d="M7 19v2" /> <path d="M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" /></svg>'
    ),
  },
  {
    id: 'extra-toilet',
    name: 'Vaso sanitário',
    category: 'Casa e Limpeza',
    keywords: ['vaso', 'sanitario', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18" /> <path d="M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8" /></svg>'
    ),
  },
  {
    id: 'extra-chair-director',
    name: 'Cadeira de diretor',
    category: 'Casa e Limpeza',
    keywords: ['cadeira', 'diretor', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M6 21l12 -9" /> <path d="M6 12l12 9" /> <path d="M5 12h14" /> <path d="M6 3v9" /> <path d="M18 3v9" /> <path d="M6 8h12" /> <path d="M6 5h12" /></svg>'
    ),
  },
  {
    id: 'extra-bed-flat',
    name: 'Cama',
    category: 'Casa e Limpeza',
    keywords: ['cama', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M3 11a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M10 13h11v-2a3 3 0 0 0 -3 -3h-8v5" /> <path d="M3 16h18" /></svg>'
    ),
  },
  {
    id: 'extra-lamp-2',
    name: 'Abajur',
    category: 'Casa e Limpeza',
    keywords: ['abajur', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M5 21h9" /> <path d="M10 21l-7 -8l8.5 -5.5" /> <path d="M13 14c-2.148 -2.148 -2.148 -5.852 0 -8c2.088 -2.088 5.842 -1.972 8 0l-8 8" /> <path d="M11.742 7.574l-1.156 -1.156a2 2 0 0 1 2.828 -2.829l1.144 1.144" /> <path d="M15.5 12l.208 .274a2.527 2.527 0 0 0 3.556 0c.939 -.933 .98 -2.42 .122 -3.4l-.366 -.369" /></svg>'
    ),
  },
  {
    id: 'extra-vacuum-cleaner',
    name: 'Aspirador',
    category: 'Casa e Limpeza',
    keywords: ['aspirador', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M21 12a9 9 0 1 1 -18 0a9 9 0 0 1 18 0" /> <path d="M14 9a2 2 0 1 1 -4 0a2 2 0 0 1 4 0" /> <path d="M12 16h.01" /></svg>'
    ),
  },
  {
    id: 'extra-ironing-1',
    name: 'Ferro de passar',
    category: 'Casa e Limpeza',
    keywords: ['ferro', 'passar', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M9 6h7.459a3 3 0 0 1 2.959 2.507l.577 3.464l.81 4.865a1 1 0 0 1 -.985 1.164h-16.82a7 7 0 0 1 7 -7h9.8" /> <path d="M12 15h.01" /></svg>'
    ),
  },
  {
    id: 'extra-toilet-paper',
    name: 'Papel higiênico',
    category: 'Casa e Limpeza',
    keywords: ['papel', 'higienico', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M3 10a3 7 0 1 0 6 0a3 7 0 1 0 -6 0" /> <path d="M21 10c0 -3.866 -1.343 -7 -3 -7" /> <path d="M6 3h12" /> <path d="M21 10v10l-3 -1l-3 2l-3 -3l-3 2v-10" /> <path d="M6 10h.01" /></svg>'
    ),
  },
  {
    id: 'extra-basket',
    name: 'Cesta',
    category: 'Casa e Limpeza',
    keywords: ['cesta', 'casa', 'lar', 'limpeza', 'moradia'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M10 14a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" /> <path d="M5.001 8h13.999a2 2 0 0 1 1.977 2.304l-1.255 7.152a3 3 0 0 1 -2.966 2.544h-9.512a3 3 0 0 1 -2.965 -2.544l-1.255 -7.152a2 2 0 0 1 1.977 -2.304" /> <path d="M17 10l-2 -6" /> <path d="M7 10l2 -6" /></svg>'
    ),
  },
  {
    id: 'extra-book',
    name: 'Livro',
    category: 'Escola',
    keywords: ['livro', 'leitura', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg('<svg><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" /></svg>'),
  },
  {
    id: 'extra-pencil',
    name: 'Lápis',
    category: 'Escola',
    keywords: ['lapis', 'escrita', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /> <path d="m15 5 4 4" /></svg>'
    ),
  },
  {
    id: 'extra-notebook',
    name: 'Caderno',
    category: 'Escola',
    keywords: ['caderno', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 6h4" /> <path d="M2 10h4" /> <path d="M2 14h4" /> <path d="M2 18h4" /> <rect width="16" height="20" x="4" y="2" rx="2" /> <path d="M16 2v20" /></svg>'
    ),
  },
  {
    id: 'extra-backpack',
    name: 'Mochila',
    category: 'Escola',
    keywords: ['mochila', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /> <path d="M8 10h8" /> <path d="M8 18h8" /> <path d="M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6" /> <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" /></svg>'
    ),
  },
  {
    id: 'extra-ruler',
    name: 'Régua',
    category: 'Escola',
    keywords: ['regua', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" /> <path d="m14.5 12.5 2-2" /> <path d="m11.5 9.5 2-2" /> <path d="m8.5 6.5 2-2" /> <path d="m17.5 15.5 2-2" /></svg>'
    ),
  },
  {
    id: 'extra-scissors',
    name: 'Tesoura',
    category: 'Escola',
    keywords: ['tesoura', 'corte', 'costura', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="6" cy="6" r="3" /> <path d="M8.12 8.12 12 12" /> <path d="M20 4 8.12 15.88" /> <circle cx="6" cy="18" r="3" /> <path d="M14.8 14.8 20 20" /></svg>'
    ),
  },
  {
    id: 'extra-calculator',
    name: 'Calculadora',
    category: 'Escola',
    keywords: ['calculadora', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="16" height="20" x="4" y="2" rx="2" /> <line x1="8" x2="16" y1="6" y2="6" /> <line x1="16" x2="16" y1="14" y2="18" /> <path d="M16 10h.01" /> <path d="M12 10h.01" /> <path d="M8 10h.01" /> <path d="M12 14h.01" /> <path d="M8 14h.01" /> <path d="M12 18h.01" /> <path d="M8 18h.01" /></svg>'
    ),
  },
  {
    id: 'extra-graduation-cap',
    name: 'Capelo',
    category: 'Escola',
    keywords: ['capelo', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" /> <path d="M22 10v6" /> <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" /></svg>'
    ),
  },
  {
    id: 'extra-library',
    name: 'Biblioteca',
    category: 'Escola',
    keywords: ['biblioteca', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg('<svg><path d="m16 6 4 14" /> <path d="M12 6v14" /> <path d="M8 8v12" /> <path d="M4 4v16" /></svg>'),
  },
  {
    id: 'extra-bookmark',
    name: 'Marcador de página',
    category: 'Escola',
    keywords: ['marcador', 'pagina', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z" /></svg>'
    ),
  },
  {
    id: 'extra-book-open',
    name: 'Livro aberto',
    category: 'Escola',
    keywords: ['livro', 'aberto', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 5v16" /> <path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" /></svg>'
    ),
  },
  {
    id: 'extra-pen-line',
    name: 'Caneta',
    category: 'Escola',
    keywords: ['caneta', 'escrever', 'assinar', 'estudo', 'material', 'papelaria'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M13 21h8" /> <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /></svg>'
    ),
  },
  {
    id: 'extra-highlighter',
    name: 'Marca-texto',
    category: 'Escola',
    keywords: ['marca', 'texto', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg('<svg><path d="m9 11-6 6v3h9l3-3" /> <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></svg>'),
  },
  {
    id: 'extra-paperclip',
    name: 'Clipe',
    category: 'Escola',
    keywords: ['clipe', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>'
    ),
  },
  {
    id: 'extra-clipboard',
    name: 'Prancheta',
    category: 'Escola',
    keywords: ['prancheta', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="8" height="4" x="8" y="2" rx="1" ry="1" /> <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /></svg>'
    ),
  },
  {
    id: 'extra-school',
    name: 'Escola',
    category: 'Escola',
    keywords: ['escola', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14 21v-3a2 2 0 0 0-4 0v3" /> <path d="M18 4.933V21" /> <path d="m4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6" /> <path d="m6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11" /> <path d="M6 4.933V21" /> <circle cx="12" cy="9" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-chalkboard',
    name: 'Quadro-negro',
    category: 'Escola',
    keywords: ['quadro', 'negro', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M8 19h-3a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v11a1 1 0 0 1 -1 1" /> <path d="M11 17a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v1a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -1" /></svg>'
    ),
  },
  {
    id: 'extra-abc',
    name: 'Alfabeto',
    category: 'Escola',
    keywords: ['alfabeto', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M3 16v-6a2 2 0 1 1 4 0v6" /> <path d="M3 13h4" /> <path d="M10 8v6a2 2 0 1 0 4 0v-1a2 2 0 1 0 -4 0v1" /> <path d="M20.732 12a2 2 0 0 0 -3.732 1v1a2 2 0 0 0 3.726 1.01" /></svg>'
    ),
  },
  {
    id: 'extra-square-pen',
    name: 'Caneta em quadrado',
    category: 'Escola',
    keywords: ['caneta', 'quadrado', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /> <path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" /></svg>'
    ),
  },
  {
    id: 'extra-file-text',
    name: 'Documento de texto',
    category: 'Escola',
    keywords: ['documento', 'texto', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /> <path d="M14 2v5a1 1 0 0 0 1 1h5" /> <path d="M10 9H8" /> <path d="M16 13H8" /> <path d="M16 17H8" /></svg>'
    ),
  },
  {
    id: 'extra-eraser',
    name: 'Borracha',
    category: 'Escola',
    keywords: ['borracha', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" /> <path d="m5.082 11.09 8.828 8.828" /></svg>'
    ),
  },
  {
    id: 'extra-chalkboard-teacher',
    name: 'Quadro escolar',
    category: 'Escola',
    keywords: ['quadro', 'escolar', 'estudo', 'material', 'papelaria', 'aprendizado'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M8 19h-3a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v11a1 1 0 0 1 -1 1" /> <path d="M12 14a2 2 0 1 0 4.001 -.001a2 2 0 0 0 -4.001 .001" /> <path d="M17 19a2 2 0 0 0 -2 -2h-2a2 2 0 0 0 -2 2" /></svg>'
    ),
  },
  {
    id: 'extra-brush',
    name: 'Pincel',
    category: 'Beleza',
    keywords: ['pincel', 'escova', 'maquiagem', 'beleza', 'pintura'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m11 10 3 3" /> <path d="M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z" /> <path d="M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031" /></svg>'
    ),
  },
  {
    id: 'extra-spray-can',
    name: 'Frasco borrifador',
    category: 'Beleza',
    keywords: ['frasco', 'borrifador', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m12 19 8-3" /> <path d="M14 6h-2" /> <path d="M18 8.172V5a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.172" /> <path d="m20 11-8 3" /> <path d="M20 20a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3z" /> <path d="M4 10h.01" /> <path d="M4 2h.01" /> <path d="M4 6h.01" /> <path d="M8 4h.01" /> <path d="M8 8h.01" /></svg>'
    ),
  },
  {
    id: 'extra-smile',
    name: 'Rosto sorridente',
    category: 'Beleza',
    keywords: ['rosto', 'sorridente', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M15 10V9" /> <path d="M16.472 15a6 6 0 0 1-8.943 0" /> <path d="M9 10V9" /> <circle cx="12" cy="12" r="10" /></svg>'
    ),
  },
  {
    id: 'extra-sparkle',
    name: 'Brilho',
    category: 'Beleza',
    keywords: ['brilho', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /></svg>'
    ),
  },
  {
    id: 'extra-perfume',
    name: 'Perfume',
    category: 'Beleza',
    keywords: ['perfume', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M10 6v3" /> <path d="M14 6v3" /> <path d="M5 11a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -8" /> <path d="M10 15a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /> <path d="M9 3h6v3h-6l0 -3" /></svg>'
    ),
  },
  {
    id: 'extra-razor',
    name: 'Barbeador',
    category: 'Beleza',
    keywords: ['barbeador', 'lamina', 'barbear', 'gilete', 'beleza', 'higiene'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M7 3h10v4h-10l0 -4" /> <path d="M12 7v4" /> <path d="M12 11a2 2 0 0 1 2 2v6a2 2 0 1 1 -4 0v-6a2 2 0 0 1 2 -2" /></svg>'
    ),
  },
  {
    id: 'extra-bottle',
    name: 'Frasco',
    category: 'Beleza',
    keywords: ['frasco', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M10 5h4v-2a1 1 0 0 0 -1 -1h-2a1 1 0 0 0 -1 1v2" /> <path d="M14 3.5c0 1.626 .507 3.212 1.45 4.537l.05 .07a8.093 8.093 0 0 1 1.5 4.694v6.199a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-6.2c0 -1.682 .524 -3.322 1.5 -4.693l.05 -.07a7.823 7.823 0 0 0 1.45 -4.537" /> <path d="M7 14.803a2.4 2.4 0 0 0 1 -.803a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 1 -.805" /></svg>'
    ),
  },
  {
    id: 'extra-razor-electric',
    name: 'Barbeador elétrico',
    category: 'Beleza',
    keywords: ['barbeador', 'eletrico', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M8 3v2" /> <path d="M12 3v2" /> <path d="M16 3v2" /> <path d="M9 12v6a3 3 0 0 0 6 0v-6h-6" /> <path d="M8 5h8l-1 4h-6l-1 -4" /> <path d="M12 17v1" /></svg>'
    ),
  },
  {
    id: 'extra-face-mask',
    name: 'Máscara facial',
    category: 'Beleza',
    keywords: ['mascara', 'facial', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M5 14.5h-.222c-1.535 0 -2.778 -1.12 -2.778 -2.5s1.243 -2.5 2.778 -2.5h.222" /> <path d="M19 14.5h.222c1.534 0 2.778 -1.12 2.778 -2.5s-1.244 -2.5 -2.778 -2.5h-.222" /> <path d="M9 10h6" /> <path d="M9 14h6" /> <path d="M12.55 18.843l5 -1.429a2 2 0 0 0 1.45 -1.923v-6.981a2 2 0 0 0 -1.45 -1.923l-5 -1.429a2 2 0 0 0 -1.1 0l-5 1.429a2 2 0 0 0 -1.45 1.922v6.982a2 2 0 0 0 1.45 1.923l5 1.429a2 2 0 0 0 1.1 0" /></svg>'
    ),
  },
  {
    id: 'extra-droplet',
    name: 'Gota',
    category: 'Beleza',
    keywords: ['gota', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg('<svg><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7" /></svg>'),
  },
  {
    id: 'extra-brush-off',
    name: 'Pincel riscado',
    category: 'Beleza',
    keywords: ['pincel', 'riscado', 'proibido', 'nao', 'beleza'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M3 17a4 4 0 1 1 4 4h-4v-4" /> <path d="M21 3a16 16 0 0 0 -9.309 4.704m-1.795 2.212a15.993 15.993 0 0 0 -1.696 3.284" /> <path d="M21 3a16 16 0 0 1 -4.697 9.302m-2.195 1.786a15.993 15.993 0 0 1 -3.308 1.712" /> <path d="M3 3l18 18" /></svg>'
    ),
  },
  {
    id: 'extra-scissors-off',
    name: 'Tesoura riscada',
    category: 'Beleza',
    keywords: ['tesoura', 'riscada', 'proibido', 'nao', 'cortar'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M4.432 4.442a3 3 0 1 0 4.114 4.146" /> <path d="M3 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" /> <path d="M8.6 15.4l3.4 -3.4m2 -2l5 -5" /> <path d="M3 3l18 18" /></svg>'
    ),
  },
  {
    id: 'extra-eyeglass-2',
    name: 'Óculos',
    category: 'Beleza',
    keywords: ['oculos', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M8 4h-2l-3 10v2.5" /> <path d="M16 4h2l3 10v2.5" /> <path d="M10 16l4 0" /> <path d="M14 16.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0" /> <path d="M3 16.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0" /></svg>'
    ),
  },
  {
    id: 'extra-eye',
    name: 'Olho',
    category: 'Beleza',
    keywords: ['olho', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /> <circle cx="12" cy="12" r="3" /></svg>'
    ),
  },
  {
    id: 'extra-sunrise',
    name: 'Nascer do sol',
    category: 'Beleza',
    keywords: ['nascer', 'sol', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 3v6" /> <path d="M16 17a4 4 0 0 0-8 0" /> <path d="m19.07 9.93-1.41 1.41" /> <path d="M2 17h2" /> <path d="M20 17h2" /> <path d="M22 21H2" /> <path d="m4.93 9.93 1.41 1.41" /> <path d="m9 6 3-3 3 3" /></svg>'
    ),
  },
  {
    id: 'extra-hand',
    name: 'Mão',
    category: 'Beleza',
    keywords: ['mao', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" /> <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" /> <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" /> <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" /></svg>'
    ),
  },
  {
    id: 'extra-baby-bottle',
    name: 'Mamadeira',
    category: 'Beleza',
    keywords: ['mamadeira', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M5 10h14" /> <path d="M12 2v2" /> <path d="M12 4a5 5 0 0 1 5 5v11a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-11a5 5 0 0 1 5 -5" /></svg>'
    ),
  },
  {
    id: 'extra-flower',
    name: 'Flor',
    category: 'Beleza',
    keywords: ['flor', 'botao', 'jardim', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="12" cy="12" r="3" /> <path d="M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5" /> <path d="M12 7.5V9" /> <path d="M7.5 12H9" /> <path d="M16.5 12H15" /> <path d="M12 16.5V15" /> <path d="m8 8 1.88 1.88" /> <path d="M14.12 9.88 16 8" /> <path d="m8 16 1.88-1.88" /> <path d="M14.12 14.12 16 16" /></svg>'
    ),
  },
  {
    id: 'extra-flame',
    name: 'Chama',
    category: 'Beleza',
    keywords: ['chama', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg('<svg><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" /></svg>'),
  },
  {
    id: 'extra-sun',
    name: 'Sol',
    category: 'Beleza',
    keywords: ['sol', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="12" cy="12" r="4" /> <path d="M12 2v2" /> <path d="M12 20v2" /> <path d="m4.93 4.93 1.41 1.41" /> <path d="m17.66 17.66 1.41 1.41" /> <path d="M2 12h2" /> <path d="M20 12h2" /> <path d="m6.34 17.66-1.41 1.41" /> <path d="m19.07 4.93-1.41 1.41" /></svg>'
    ),
  },
  {
    id: 'extra-hand-heart',
    name: 'Mão com coração',
    category: 'Beleza',
    keywords: ['mao', 'com', 'coracao', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16" /> <path d="m14.45 13.39 5.05-4.694C20.196 8 21 6.85 21 5.75a2.75 2.75 0 0 0-4.797-1.837.276.276 0 0 1-.406 0A2.75 2.75 0 0 0 11 5.75c0 1.2.802 2.248 1.5 2.946L16 11.95" /> <path d="m2 15 6 6" /> <path d="m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a1 1 0 0 0-2.75-2.91" /></svg>'
    ),
  },
  {
    id: 'extra-flower-2',
    name: 'Flor',
    category: 'Beleza',
    keywords: ['flor', 'beleza', 'cuidado', 'higiene', 'estetica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1" /> <circle cx="12" cy="8" r="2" /> <path d="M12 10v12" /> <path d="M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5" /> <path d="M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5" /></svg>'
    ),
  },
  {
    id: 'extra-sprout',
    name: 'Muda de planta',
    category: 'Plantas',
    keywords: ['muda', 'planta', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3" /> <path d="M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4" /> <path d="M5 21h14" /></svg>'
    ),
  },
  {
    id: 'extra-tree',
    name: 'Árvore',
    category: 'Plantas',
    keywords: ['arvore', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M12 13l-2 -2" /> <path d="M12 12l2 -2" /> <path d="M12 21v-13" /> <path d="M9.824 16a3 3 0 0 1 -2.743 -3.69a3 3 0 0 1 .304 -4.833a3 3 0 0 1 4.615 -3.707a3 3 0 0 1 4.614 3.707a3 3 0 0 1 .305 4.833a3 3 0 0 1 -2.919 3.695h-4l-.176 -.005" /></svg>'
    ),
  },
  {
    id: 'extra-tree-pine',
    name: 'Pinheiro',
    category: 'Plantas',
    keywords: ['pinheiro', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7z" /> <path d="M12 22v-3" /></svg>'
    ),
  },
  {
    id: 'extra-cactus',
    name: 'Cacto',
    category: 'Plantas',
    keywords: ['cacto', 'suculenta', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M6 9v1a3 3 0 0 0 3 3h1" /> <path d="M18 8v5a3 3 0 0 1 -3 3h-1" /> <path d="M10 21v-16a2 2 0 1 1 4 0v16" /> <path d="M7 21h10" /></svg>'
    ),
  },
  {
    id: 'extra-leaf',
    name: 'Folha',
    category: 'Plantas',
    keywords: ['folha', 'vegetal', 'planta', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20" /> <path d="M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13" /></svg>'
    ),
  },
  {
    id: 'extra-seedling',
    name: 'Muda',
    category: 'Plantas',
    keywords: ['muda', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M12 10a6 6 0 0 0 -6 -6h-3v2a6 6 0 0 0 6 6h3" /> <path d="M12 14a6 6 0 0 1 6 -6h3v1a6 6 0 0 1 -6 6h-3" /> <path d="M12 20l0 -10" /></svg>'
    ),
  },
  {
    id: 'extra-shovel',
    name: 'Pá',
    category: 'Plantas',
    keywords: ['jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21.56 4.56a1.5 1.5 0 0 1 0 2.122l-.47.47a3 3 0 0 1-4.212-.03 3 3 0 0 1 0-4.243l.44-.44a1.5 1.5 0 0 1 2.121 0z" /> <path d="M3 22a1 1 0 0 1-1-1v-3.586a1 1 0 0 1 .293-.707l3.355-3.355a1.205 1.205 0 0 1 1.704 0l3.296 3.296a1.205 1.205 0 0 1 0 1.704l-3.355 3.355a1 1 0 0 1-.707.293z" /> <path d="m9 15 7.879-7.878" /></svg>'
    ),
  },
  {
    id: 'extra-apple',
    name: 'Maçã',
    category: 'Plantas',
    keywords: ['maca', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 6.528V3a1 1 0 0 1 1-1" /> <path d="M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21" /></svg>'
    ),
  },
  {
    id: 'extra-grape',
    name: 'Uva',
    category: 'Plantas',
    keywords: ['uva', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M22 5V2l-5.89 5.89" /> <circle cx="16.6" cy="15.89" r="3" /> <circle cx="8.11" cy="7.4" r="3" /> <circle cx="12.35" cy="11.65" r="3" /> <circle cx="13.91" cy="5.85" r="3" /> <circle cx="18.15" cy="10.09" r="3" /> <circle cx="6.56" cy="13.2" r="3" /> <circle cx="10.8" cy="17.44" r="3" /> <circle cx="5" cy="19" r="3" /></svg>'
    ),
  },
  {
    id: 'extra-wheat',
    name: 'Trigo',
    category: 'Plantas',
    keywords: ['trigo', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 22 16 8" /> <path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94" /> <path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94" /> <path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94" /> <path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4" /> <path d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0" /> <path d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0" /> <path d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0" /></svg>'
    ),
  },
  {
    id: 'extra-clover',
    name: 'Trevo',
    category: 'Plantas',
    keywords: ['trevo', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M16.17 7.83 2 22" /> <path d="M4.02 12a2.827 2.827 0 1 1 3.81-4.17A2.827 2.827 0 1 1 12 4.02a2.827 2.827 0 1 1 4.17 3.81A2.827 2.827 0 1 1 19.98 12a2.827 2.827 0 1 1-3.81 4.17A2.827 2.827 0 1 1 12 19.98a2.827 2.827 0 1 1-4.17-3.81A1 1 0 1 1 4 12" /> <path d="m7.83 7.83 8.34 8.34" /></svg>'
    ),
  },
  {
    id: 'extra-rose',
    name: 'Rosa',
    category: 'Plantas',
    keywords: ['rosa', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M17 10h-1a4 4 0 1 1 4-4v.534" /> <path d="M17 6h1a4 4 0 0 1 1.42 7.74l-2.29.87a6 6 0 0 1-5.339-10.68l2.069-1.31" /> <path d="M4.5 17c2.8-.5 4.4 0 5.5.8s1.8 2.2 2.3 3.7c-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2" /> <path d="M9.77 12C4 15 2 22 2 22" /> <circle cx="17" cy="8" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-plant',
    name: 'Planta',
    category: 'Plantas',
    keywords: ['planta', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M7 15h10v4a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-4" /> <path d="M12 9a6 6 0 0 0 -6 -6h-3v2a6 6 0 0 0 6 6h3" /> <path d="M12 11a6 6 0 0 1 6 -6h3v1a6 6 0 0 1 -6 6h-3" /> <path d="M12 15l0 -6" /></svg>'
    ),
  },
  {
    id: 'extra-plant-2',
    name: 'Flor de lótus',
    category: 'Plantas',
    keywords: ['lotus', 'flor', 'folhas', 'jardim', 'natureza'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M2 9a10 10 0 1 0 20 0" /> <path d="M12 19a10 10 0 0 1 10 -10" /> <path d="M2 9a10 10 0 0 1 10 10" /> <path d="M12 4a9.7 9.7 0 0 1 2.99 7.5" /> <path d="M9.01 11.5a9.7 9.7 0 0 1 2.99 -7.5" /></svg>'
    ),
  },
  {
    id: 'extra-leaf-2',
    name: 'Folha',
    category: 'Plantas',
    keywords: ['folha', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M5 21c.5 -4.5 2.5 -8 7 -10" /> <path d="M7.5 15q -3.5 0 -4.5 -6a8.4 8.4 0 0 1 3.438 .402a12 12 0 0 1 -.052 -.793c0 -3.606 3.204 -5.609 3.204 -5.609s2.003 1.252 2.842 3.557q 2.568 -1.557 6.568 -1.557q .396 3.775 -1.557 6.568c2.305 .839 3.557 2.842 3.557 2.842s-3 2.59 -7 2.59c0 1 0 1 .5 3q -6 0 -7 -5" /></svg>'
    ),
  },
  {
    id: 'extra-shovel-pitchforks',
    name: 'Pá e forcado',
    category: 'Plantas',
    keywords: ['forcado', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M5 3h4" /> <path d="M7 3v12" /> <path d="M4 15h6v3a3 3 0 0 1 -6 0v-3" /> <path d="M14 21v-3a3 3 0 0 1 6 0v3" /> <path d="M17 21v-18" /></svg>'
    ),
  },
  {
    id: 'extra-trees',
    name: 'Árvores',
    category: 'Plantas',
    keywords: ['arvores', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0" /> <path d="M7 16v6" /> <path d="M13 19v3" /> <path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5" /></svg>'
    ),
  },
  {
    id: 'extra-mushroom',
    name: 'Cogumelo',
    category: 'Plantas',
    keywords: ['cogumelo', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M20 11.1c0 -4.474 -3.582 -8.1 -8 -8.1s-8 3.626 -8 8.1a.9 .9 0 0 0 .9 .9h14.2a.9 .9 0 0 0 .9 -.9" /> <path d="M10 12v7a2 2 0 1 0 4 0v-7" /></svg>'
    ),
  },
  {
    id: 'extra-teapot',
    name: 'Bule',
    category: 'Plantas',
    keywords: ['bule', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M10.29 3h3.42a2 2 0 0 1 1.988 1.78l1.555 14a2 2 0 0 1 -1.988 2.22h-6.53a2 2 0 0 1 -1.988 -2.22l1.555 -14a2 2 0 0 1 1.988 -1.78" /> <path d="M7.47 12.5l-4.257 -5.019a.899 .899 0 0 1 .69 -1.481h13.09a3 3 0 0 1 3.007 3v3c0 1.657 -1.346 3 -3.007 3" /> <path d="M7 17h10" /></svg>'
    ),
  },
  {
    id: 'extra-garden-cart',
    name: 'Carrinho de jardim',
    category: 'Plantas',
    keywords: ['carrinho', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M15 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0" /> <path d="M6 8v11a1 1 0 0 0 1.806 .591l3.694 -5.091v.055" /> <path d="M6 8h15l-3.5 7l-7.1 -.747a4 4 0 0 1 -3.296 -2.493l-2.853 -7.13a1 1 0 0 0 -.928 -.63h-1.323" /></svg>'
    ),
  },
  {
    id: 'extra-cactus-off',
    name: 'Cacto riscado',
    category: 'Plantas',
    keywords: ['cacto', 'riscado', 'proibido', 'nao', 'planta'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M6 9v1a3 3 0 0 0 3 3h1" /> <path d="M18 8v5a3 3 0 0 1 -.129 .872m-2.014 2a3 3 0 0 1 -.857 .124h-1" /> <path d="M10 21v-11m0 -4v-1a2 2 0 1 1 4 0v5m0 4v7" /> <path d="M7 21h10" /> <path d="M3 3l18 18" /></svg>'
    ),
  },
  {
    id: 'extra-christmas-tree',
    name: 'Árvore de Natal',
    category: 'Plantas',
    keywords: ['arvore', 'natal', 'jardim', 'horta', 'natureza', 'cultivo'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M12 3l4 4l-2 1l4 4l-3 1l4 4h-14l4 -4l-3 -1l4 -4l-2 -1l4 -4" /> <path d="M14 17v3a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-3" /></svg>'
    ),
  },
  {
    id: 'extra-banana',
    name: 'Banana',
    category: 'Cozinha',
    keywords: ['banana', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M4 13c3.5-2 8-2 10 2a5.5 5.5 0 0 1 8 5" /> <path d="M5.15 17.89c5.52-1.52 8.65-6.89 7-12C11.55 4 11.5 2 13 2c3.22 0 5 5.5 5 8 0 6.5-4.2 12-10.49 12C5.11 22 2 22 2 20c0-1.5 1.14-1.55 3.15-2.11" /></svg>'
    ),
  },
  {
    id: 'extra-avocado',
    name: 'Abacate',
    category: 'Cozinha',
    keywords: ['abacate', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M13.465 3.464a5 5 0 0 1 7.07 0 5 5 0 0 1 0 7.072c-1.204 1.203-2.38 2.89-2.614 4.577A8 8 0 1 1 8.886 6.08c1.687-.235 3.375-1.41 4.579-2.615" /> <circle cx="10" cy="14" r="3" /></svg>'
    ),
  },
  {
    id: 'extra-lemon',
    name: 'Limão',
    category: 'Cozinha',
    keywords: ['limao', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M17.536 3.393c3.905 3.906 3.905 10.237 0 14.143c-3.906 3.905 -10.237 3.905 -14.143 0l14.143 -14.143" /> <path d="M5.868 15.06a6.5 6.5 0 0 0 9.193 -9.192" /> <path d="M10.464 10.464l4.597 4.597" /> <path d="M10.464 10.464v6.364" /> <path d="M10.464 10.464h6.364" /></svg>'
    ),
  },
  {
    id: 'extra-cheese',
    name: 'Queijo',
    category: 'Cozinha',
    keywords: ['queijo', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14 11a3 3 0 0 1-6 0 5 5 0 0 1 6 0" /> <path d="M14.292 2.436a1.55 1.55 0 0 1 1.463-.088l.278.13A10.33 10.33 0 0 1 22 11v8a2 2 0 0 1-2 2h-1.75a.28.28 0 0 1-.265-.25 2 2 0 0 0-3.97 0 .28.28 0 0 1-.265.25H4a2 2 0 0 1-2-2v-.75a.28.28 0 0 1 .25-.265 2 2 0 0 0-.046-3.975.21.21 0 0 1-.204-.214v-2.678a2 2 0 0 1 .952-1.703l6.062-3.732a.3.3 0 0 1 .27-.002A2.5 2.5 0 0 0 13 3.5l-.002-.104a.3.3 0 0 1 .122-.24z" /> <path d="M22 11h-8" /> <path d="M8 11H2" /></svg>'
    ),
  },
  {
    id: 'extra-milk',
    name: 'Leite',
    category: 'Cozinha',
    keywords: ['leite', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M8 2h8" /> <path d="M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2" /> <path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0" /></svg>'
    ),
  },
  {
    id: 'extra-salt',
    name: 'Sal',
    category: 'Cozinha',
    keywords: ['sal', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M12 13v.01" /> <path d="M10 16v.01" /> <path d="M14 16v.01" /> <path d="M7.5 8h9l-.281 -2.248a2 2 0 0 0 -1.985 -1.752h-4.468a2 2 0 0 0 -1.986 1.752l-.28 2.248" /> <path d="M7.5 8l-1.612 9.671a2 2 0 0 0 1.973 2.329h8.278a2 2 0 0 0 1.973 -2.329l-1.612 -9.671" /></svg>'
    ),
  },
  {
    id: 'extra-pepper',
    name: 'Pimenta',
    category: 'Cozinha',
    keywords: ['pimenta', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Tabler',
    svg: svg(
      '<svg><path d="M13 11c0 2.21 -2.239 4 -5 4s-5 -1.79 -5 -4a8 8 0 1 0 16 0a3 3 0 0 0 -6 0" /> <path d="M16 8c0 -2 2 -4 4 -4" /></svg>'
    ),
  },
  {
    id: 'extra-soup',
    name: 'Sopa',
    category: 'Cozinha',
    keywords: ['sopa', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11.248 3c.273.1.808.53.747 1.36-.05.83-.938 1.2-.989 2.02-.06.78.333 1.24.727 1.62" /> <path d="M16.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.725 1.62" /> <path d="M19.5 12 22 6" /> <path d="M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12z" /> <path d="M6.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.735 1.62" /> <path d="M7 21h10" /></svg>'
    ),
  },
  {
    id: 'extra-sandwich',
    name: 'Sanduíche',
    category: 'Cozinha',
    keywords: ['sanduiche', 'cozinha', 'alimento', 'despensa', 'receita'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m2.37 11.223 8.372-6.777a2 2 0 0 1 2.516 0l8.371 6.777" /> <path d="M21 15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.25" /> <path d="M3 15a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h9" /> <path d="m6.67 15 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2" /> <rect width="20" height="4" x="2" y="11" rx="1" /></svg>'
    ),
  },
  {
    id: 'extra-archive',
    name: 'Arquivo',
    category: 'Organização',
    keywords: ['arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="20" height="5" x="2" y="3" rx="1" /> <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /> <path d="M10 12h4" /></svg>'
    ),
  },
  {
    id: 'extra-folder',
    name: 'Pasta',
    category: 'Organização',
    keywords: ['pasta', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /></svg>'
    ),
  },
  {
    id: 'extra-folder-open',
    name: 'Pasta aberta',
    category: 'Organização',
    keywords: ['pasta', 'aberta', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" /></svg>'
    ),
  },
  {
    id: 'extra-files',
    name: 'Documentos',
    category: 'Organização',
    keywords: ['documentos', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8" /> <path d="M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z" /> <path d="M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1" /></svg>'
    ),
  },
  {
    id: 'extra-file-box',
    name: 'Caixa de arquivo',
    category: 'Organização',
    keywords: ['caixa', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14 2v5a1 1 0 0 0 1 1h5" /> <path d="M14.692 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.804" /> <path d="M2.264 13.752 7 16.5l4.737-2.748" /> <path d="M2.995 13.014A2 2 0 0 0 2 14.744v3.516a2 2 0 0 0 .996 1.73l3 1.74a2 2 0 0 0 2.008 0l3-1.74A2 2 0 0 0 12 18.26v-3.517a2 2 0 0 0-.995-1.73l-3-1.742a2 2 0 0 0-1.892-.064z" /> <path d="M7 16.5V22" /></svg>'
    ),
  },
  {
    id: 'extra-boxes',
    name: 'Caixas',
    category: 'Organização',
    keywords: ['caixas', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3z" /> <path d="m7 16.5-4.74-2.85" /> <path d="m7 16.5 5-3" /> <path d="M7 16.5v5.17" /> <path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5z" /> <path d="m17 16.5-5-3" /> <path d="m17 16.5 4.74-2.85" /> <path d="M17 16.5v5.17" /> <path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0z" /> <path d="M12 8 7.26 5.15" /> <path d="m12 8 4.74-2.85" /> <path d="M12 13.5V8" /></svg>'
    ),
  },
  {
    id: 'extra-archive-restore',
    name: 'Arquivo restaurado',
    category: 'Organização',
    keywords: ['arquivo', 'restaurado', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 13v8" /> <path d="M20 8v11a2 2 0 0 1-2 2h-2" /> <path d="M4 8v11a2 2 0 0 0 2 2h2" /> <path d="m9 16 3-3 3 3" /> <rect x="2" y="3" width="20" height="5" rx="1" /></svg>'
    ),
  },
  {
    id: 'extra-inbox',
    name: 'Caixa de entrada',
    category: 'Organização',
    keywords: ['caixa', 'entrada', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><polyline points="22 12 16 12 14 15 10 15 8 12 2 12" /> <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11" /></svg>'
    ),
  },
  {
    id: 'extra-tags',
    name: 'Marcadores',
    category: 'Organização',
    keywords: ['marcadores', 'arquivo', 'estoque', 'guardar', 'organizar'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z" /> <path d="M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193" /> <circle cx="10.5" cy="6.5" r=".5" fill="currentColor" /></svg>'
    ),
  },
  {
    id: 'extra-cable',
    name: 'Cabo',
    category: 'Eletrônicos',
    keywords: ['cabo', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M17 19a1 1 0 0 1-1-1v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1z" /> <path d="M17 21v-2" /> <path d="M19 14V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V10" /> <path d="M21 21v-2" /> <path d="M3 5V3" /> <path d="M4 10a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2z" /> <path d="M7 5V3" /></svg>'
    ),
  },
  {
    id: 'extra-plug',
    name: 'Plugue',
    category: 'Eletrônicos',
    keywords: ['plugue', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 22v-5" /> <path d="M15 8V2" /> <path d="M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z" /> <path d="M9 8V2" /></svg>'
    ),
  },
  {
    id: 'extra-usb',
    name: 'USB',
    category: 'Eletrônicos',
    keywords: ['usb', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="10" cy="7" r="1" /> <circle cx="4" cy="20" r="1" /> <path d="M4.7 19.3 19 5" /> <path d="m21 3-3 1 2 2Z" /> <path d="M9.26 7.68 5 12l2 5" /> <path d="m10 14 5 2 3.5-3.5" /> <path d="m18 12 1-1 1 1-1 1Z" /></svg>'
    ),
  },
  {
    id: 'extra-battery',
    name: 'Bateria',
    category: 'Eletrônicos',
    keywords: ['bateria', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg('<svg><path d="M22 14v-4" /> <rect x="2" y="6" width="16" height="12" rx="2" /></svg>'),
  },
  {
    id: 'extra-battery-charging',
    name: 'Bateria carregando',
    category: 'Eletrônicos',
    keywords: ['bateria', 'carregando', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m11 7-3 5h4l-3 5" /> <path d="M14.856 6H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.935" /> <path d="M22 14v-4" /> <path d="M5.14 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.936" /></svg>'
    ),
  },
  {
    id: 'extra-power',
    name: 'Energia',
    category: 'Eletrônicos',
    keywords: ['energia', 'aparelho', 'tecnologia', 'conexao'],
    source: 'Lucide',
    svg: svg('<svg><path d="M12 2v10" /> <path d="M18.4 6.6a9 9 0 1 1-12.77.04" /></svg>'),
  },
  {
    id: 'extra-wifi',
    name: 'Wi-Fi',
    category: 'Eletrônicos',
    keywords: ['wifi', 'rede', 'internet', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 20h.01" /> <path d="M2 8.82a15 15 0 0 1 20 0" /> <path d="M5 12.859a10 10 0 0 1 14 0" /> <path d="M8.5 16.429a5 5 0 0 1 7 0" /></svg>'
    ),
  },
  {
    id: 'extra-bluetooth',
    name: 'Bluetooth',
    category: 'Eletrônicos',
    keywords: ['bluetooth', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg('<svg><path d="m7 7 10 10-5 5V2l5 5L7 17" /></svg>'),
  },
  {
    id: 'extra-headphones',
    name: 'Fones de ouvido',
    category: 'Eletrônicos',
    keywords: ['fones', 'ouvido', 'aparelho', 'tecnologia', 'energia', 'conexao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" /></svg>'
    ),
  },
  {
    id: 'extra-shopping-bag',
    name: 'Sacola de compras',
    category: 'Comércio',
    keywords: ['sacola', 'compras', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M16 10a4 4 0 0 1-8 0" /> <path d="M3.103 6.034h17.794" /> <path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" /></svg>'
    ),
  },
  {
    id: 'extra-shopping-cart',
    name: 'Carrinho de compras',
    category: 'Comércio',
    keywords: ['carrinho', 'compras', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18" /> <path d="M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25" /> <circle cx="18" cy="20" r="2" /> <circle cx="8" cy="20" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-receipt',
    name: 'Nota fiscal',
    category: 'Comércio',
    keywords: ['nota', 'fiscal', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 17V7" /> <path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" /> <path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" /></svg>'
    ),
  },
  {
    id: 'extra-credit-card',
    name: 'Cartão de crédito',
    category: 'Comércio',
    keywords: ['cartao', 'credito', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg('<svg><rect width="20" height="14" x="2" y="5" rx="2" /> <line x1="2" x2="22" y1="10" y2="10" /> <path d="M6 14h2" /></svg>'),
  },
  {
    id: 'extra-banknote',
    name: 'Cédula',
    category: 'Comércio',
    keywords: ['cedula', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="20" height="12" x="2" y="6" rx="2" /> <circle cx="12" cy="12" r="2" /> <path d="M6 12h.01M18 12h.01" /></svg>'
    ),
  },
  {
    id: 'extra-coins',
    name: 'Moedas',
    category: 'Comércio',
    keywords: ['moedas', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" /> <path d="M15 6h1v4" /> <path d="m6.134 14.768.866-.5 2 3.464" /> <circle cx="16" cy="8" r="6" /></svg>'
    ),
  },
  {
    id: 'extra-badge',
    name: 'Selo',
    category: 'Comércio',
    keywords: ['selo', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76" /></svg>'
    ),
  },
  {
    id: 'extra-tag',
    name: 'Marcador',
    category: 'Comércio',
    keywords: ['marcador', 'loja', 'venda', 'produto', 'compra'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" /> <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" /></svg>'
    ),
  },
  {
    id: 'extra-hammer',
    name: 'Martelo',
    category: 'Oficina',
    keywords: ['martelo', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9" /> <path d="m18 15 4-4" /> <path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5" /></svg>'
    ),
  },
  {
    id: 'extra-screwdriver',
    name: 'Chave de fenda',
    category: 'Oficina',
    keywords: ['chave', 'fenda', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M17 7h2.75a1 1 0 0 0 .874-.515l1.25-2.253a1 1 0 0 0-.168-1.194l-.75-.747a1 1 0 0 0-1.041-.233l-2.4 1.318A1 1 0 0 0 17 4.25zl-5 5" /> <path d="M9.648 11.351a1.2 1.2 0 0 1 1.703 0l1.295 1.297a1.2 1.2 0 0 1 0 1.704l-.312.312c-.264.264-.605.43-.94.595a2.5 2.5 0 0 0-1.135 1.136c-.166.335-.332.677-.597.94L5.623 21.38a2.1 2.1 0 0 1-3.462-2.312 2.1 2.1 0 0 1 .46-.688l4.04-4.042c.264-.265.607-.432.943-.597a2.5 2.5 0 0 0 1.136-1.137c.166-.337.333-.68.598-.945z" /></svg>'
    ),
  },
  {
    id: 'extra-wrench',
    name: 'Chave inglesa',
    category: 'Oficina',
    keywords: ['chave', 'inglesa', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" /></svg>'
    ),
  },
  {
    id: 'extra-drill',
    name: 'Furadeira',
    category: 'Oficina',
    keywords: ['furadeira', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M10 18a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a3 3 0 0 1-3-3 1 1 0 0 1 1-1z" /> <path d="M13 10H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1l-.81 3.242a1 1 0 0 1-.97.758H8" /> <path d="M14 4h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-3" /> <path d="M18 6h4" /> <path d="m5 10-2 8" /> <path d="m7 18 2-8" /></svg>'
    ),
  },
  {
    id: 'extra-axe',
    name: 'Machado',
    category: 'Oficina',
    keywords: ['machado', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m14 12-8.381 8.38a1 1 0 0 1-3.001-3L11 9" /> <path d="M15 15.5a.5.5 0 0 0 .5.5A6.5 6.5 0 0 0 22 9.5a.5.5 0 0 0-.5-.5h-1.672a2 2 0 0 1-1.414-.586l-5.062-5.062a1.205 1.205 0 0 0-1.704 0L9.352 5.648a1.205 1.205 0 0 0 0 1.704l5.062 5.062A2 2 0 0 1 15 13.828z" /></svg>'
    ),
  },
  {
    id: 'extra-hard-hat',
    name: 'Capacete de segurança',
    category: 'Oficina',
    keywords: ['capacete', 'seguranca', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5" /> <path d="M14 6a6 6 0 0 1 6 6v3" /> <path d="M4 15v-3a6 6 0 0 1 6-6" /> <rect x="2" y="15" width="20" height="4" rx="1" /></svg>'
    ),
  },
  {
    id: 'extra-toolbox',
    name: 'Caixa de ferramentas',
    category: 'Oficina',
    keywords: ['caixa', 'ferramentas', 'reparo', 'ferramenta', 'conserto', 'manutencao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M16 12v4" /> <path d="M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /> <path d="M17 6a2 2 0 0 1 1.414.586l3 3A2 2 0 0 1 22 11v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 .586-1.414l3-3A2 2 0 0 1 7 6z" /> <path d="M2 14h20" /> <path d="M8 12v4" /></svg>'
    ),
  },
  {
    id: 'extra-bolt',
    name: 'Porca',
    category: 'Oficina',
    keywords: ['porca', 'parafuso', 'rosca', 'sextavada', 'ferragem', 'oficina'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16" /> <circle cx="12" cy="12" r="4" /></svg>'
    ),
  },
  {
    id: 'extra-network',
    name: 'Rede de computadores',
    category: 'Rede',
    keywords: ['rede', 'computadores', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect x="16" y="16" width="6" height="6" rx="1" /> <rect x="2" y="16" width="6" height="6" rx="1" /> <rect x="9" y="2" width="6" height="6" rx="1" /> <path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" /> <path d="M12 12V8" /></svg>'
    ),
  },
  {
    id: 'extra-router',
    name: 'Roteador',
    category: 'Rede',
    keywords: ['roteador', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><rect width="20" height="8" x="2" y="14" rx="2" /> <path d="M6.01 18H6" /> <path d="M10.01 18H10" /> <path d="M15 10v4" /> <path d="M17.84 7.17a4 4 0 0 0-5.66 0" /> <path d="M20.66 4.34a8 8 0 0 0-11.31 0" /></svg>'
    ),
  },
  {
    id: 'extra-antenna',
    name: 'Antena',
    category: 'Rede',
    keywords: ['antena', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 12 7 2" /> <path d="m7 12 5-10" /> <path d="m12 12 5-10" /> <path d="m17 12 5-10" /> <path d="M4.5 7h15" /> <path d="M12 16v6" /></svg>'
    ),
  },
  {
    id: 'extra-radio',
    name: 'Rádio',
    category: 'Rede',
    keywords: ['radio', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M16.247 7.761a6 6 0 0 1 0 8.478" /> <path d="M19.075 4.933a10 10 0 0 1 0 14.134" /> <path d="M4.925 19.067a10 10 0 0 1 0-14.134" /> <path d="M7.753 16.239a6 6 0 0 1 0-8.478" /> <circle cx="12" cy="12" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-satellite',
    name: 'Satélite',
    category: 'Rede',
    keywords: ['satelite', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m13.5 6.5-3.148-3.148a1.205 1.205 0 0 0-1.704 0L6.352 5.648a1.205 1.205 0 0 0 0 1.704L9.5 10.5" /> <path d="M16.5 7.5 19 5" /> <path d="m17.5 10.5 3.148 3.148a1.205 1.205 0 0 1 0 1.704l-2.296 2.296a1.205 1.205 0 0 1-1.704 0L13.5 14.5" /> <path d="M9 21a6 6 0 0 0-6-6" /> <path d="M9.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l4.296-4.296a1.205 1.205 0 0 0 0-1.704l-2.296-2.296a1.205 1.205 0 0 0-1.704 0z" /></svg>'
    ),
  },
  {
    id: 'extra-globe',
    name: 'Globo terrestre',
    category: 'Rede',
    keywords: ['globo', 'terrestre', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="12" cy="12" r="10" /> <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /> <path d="M2 12h20" /></svg>'
    ),
  },
  {
    id: 'extra-link',
    name: 'Ligação',
    category: 'Rede',
    keywords: ['ligacao', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13" /> <path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11" /> <path d="m9 15 6-6" /></svg>'
    ),
  },
  {
    id: 'extra-share-2',
    name: 'Compartilhar',
    category: 'Rede',
    keywords: ['compartilhar', 'conexao', 'internet', 'sinal', 'comunicacao'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="18" cy="5" r="3" /> <circle cx="6" cy="12" r="3" /> <circle cx="18" cy="19" r="3" /> <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" /> <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" /></svg>'
    ),
  },
  {
    id: 'extra-truck',
    name: 'Caminhão',
    category: 'Logística',
    keywords: ['caminhao', 'frete', 'carga', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" /> <path d="M15 18H9" /> <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" /> <circle cx="17" cy="18" r="2" /> <circle cx="7" cy="18" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-package',
    name: 'Pacote',
    category: 'Logística',
    keywords: ['pacote', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" /> <path d="M12 22V12" /> <polyline points="3.29 7 12 12 20.71 7" /> <path d="m7.5 4.27 9 5.15" /></svg>'
    ),
  },
  {
    id: 'extra-package-check',
    name: 'Pacote conferido',
    category: 'Logística',
    keywords: ['pacote', 'conferido', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 22V12" /> <path d="m16 17 2 2 4-4" /> <path d="M21 11.127V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.32-.753" /> <path d="M3.29 7 12 12l8.71-5" /> <path d="m7.5 4.27 8.997 5.148" /></svg>'
    ),
  },
  {
    id: 'extra-package-open',
    name: 'Pacote aberto',
    category: 'Logística',
    keywords: ['pacote', 'aberto', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 22v-9" /> <path d="M15.17 2.21a1.67 1.67 0 0 1 1.63 0L21 4.57a1.93 1.93 0 0 1 0 3.36L8.82 14.79a1.66 1.66 0 0 1-1.64 0L3 12.43a1.93 1.93 0 0 1 0-3.36z" /> <path d="M20 13v3.87a2.06 2.06 0 0 1-1.11 1.83l-6 3.08a1.93 1.93 0 0 1-1.78 0l-6-3.08A2.06 2.06 0 0 1 4 16.87V13" /> <path d="M21 12.43a1.93 1.93 0 0 0 0-3.36L8.83 2.2a1.64 1.64 0 0 0-1.63 0L3 4.57a1.93 1.93 0 0 0 0 3.36l12.18 6.86a1.64 1.64 0 0 0 1.63 0z" /></svg>'
    ),
  },
  {
    id: 'extra-package-search',
    name: 'Pacote em busca',
    category: 'Logística',
    keywords: ['pacote', 'busca', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 22V12" /> <path d="M20.27 18.27 22 20" /> <path d="M21 10.498V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l.98-.559" /> <path d="M3.29 7 12 12l8.71-5" /> <path d="m7.5 4.27 8.997 5.148" /> <circle cx="18.5" cy="16.5" r="2.5" /></svg>'
    ),
  },
  {
    id: 'extra-box',
    name: 'Caixa',
    category: 'Logística',
    keywords: ['caixa', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /> <path d="m3.3 7 8.7 5 8.7-5" /> <path d="M12 22V12" /></svg>'
    ),
  },
  {
    id: 'extra-container',
    name: 'Contêiner',
    category: 'Logística',
    keywords: ['conteiner', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5Z" /> <path d="M10 21.9V14L2.1 9.1" /> <path d="m10 14 11.9-6.9" /> <path d="M14 19.8v-8.1" /> <path d="M18 17.5V9.4" /></svg>'
    ),
  },
  {
    id: 'extra-ship',
    name: 'Navio',
    category: 'Logística',
    keywords: ['navio', 'entrega', 'transporte', 'estoque', 'remessa'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M12 2v2" /> <path d="M12 9.189V13" /> <path d="M19 12V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" /> <path d="M19.38 19A11.6 11.6 0 0 0 21 13l-8.188-3.639a2 2 0 0 0-1.624 0L3 13.001a11.6 11.6 0 0 0 2.81 7.76" /> <path d="M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" /></svg>'
    ),
  },
  {
    id: 'extra-pill',
    name: 'Comprimido',
    category: 'Saúde',
    keywords: ['comprimido', 'remedio', 'tratamento', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg('<svg><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7" /> <path d="m8.5 8.5 7 7" /></svg>'),
  },
  {
    id: 'extra-tablets',
    name: 'Comprimidos',
    category: 'Saúde',
    keywords: ['comprimidos', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg(
      '<svg><circle cx="7" cy="7" r="5" /> <circle cx="17" cy="17" r="5" /> <path d="M12 17h10" /> <path d="m3.46 10.54 7.08-7.08" /></svg>'
    ),
  },
  {
    id: 'extra-capsule',
    name: 'Cápsula',
    category: 'Saúde',
    keywords: ['capsula', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Tabler',
    svg: svg('<svg><path d="M6 9a6 6 0 0 1 6 -6a6 6 0 0 1 6 6v6a6 6 0 0 1 -6 6a6 6 0 0 1 -6 -6l0 -6" /></svg>'),
  },
  {
    id: 'extra-syringe',
    name: 'Seringa',
    category: 'Saúde',
    keywords: ['seringa', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m18 2 4 4" /> <path d="m17 7 3-3" /> <path d="M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5" /> <path d="m9 11 4 4" /> <path d="m5 19-3 3" /> <path d="m14 4 6 6" /></svg>'
    ),
  },
  {
    id: 'extra-thermometer',
    name: 'Termômetro',
    category: 'Saúde',
    keywords: ['termometro', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg('<svg><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0" /></svg>'),
  },
  {
    id: 'extra-stethoscope',
    name: 'Estetoscópio',
    category: 'Saúde',
    keywords: ['estetoscopio', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M11 2v2" /> <path d="M5 2v2" /> <path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" /> <path d="M8 15a6 6 0 0 0 12 0v-3" /> <circle cx="20" cy="10" r="2" /></svg>'
    ),
  },
  {
    id: 'extra-heart-pulse',
    name: 'Batimento cardíaco',
    category: 'Saúde',
    keywords: ['batimento', 'cardiaco', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" /> <path d="M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27" /></svg>'
    ),
  },
  {
    id: 'extra-bandage',
    name: 'Curativo',
    category: 'Saúde',
    keywords: ['curativo', 'saude', 'medicina', 'cuidado', 'clinica'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M10 10.01h.01" /> <path d="M10 14.01h.01" /> <path d="M14 10.01h.01" /> <path d="M14 14.01h.01" /> <path d="M18 6v12" /> <path d="M6 6v12" /> <rect x="2" y="6" width="20" height="12" rx="2" /></svg>'
    ),
  },
  {
    id: 'extra-briefcase',
    name: 'Pasta executiva',
    category: 'Escritório',
    keywords: ['pasta', 'executiva', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg('<svg><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /> <rect width="20" height="14" x="2" y="6" rx="2" /></svg>'),
  },
  {
    id: 'extra-file-spreadsheet',
    name: 'Planilha',
    category: 'Escritório',
    keywords: ['planilha', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /> <path d="M14 2v5a1 1 0 0 0 1 1h5" /> <path d="M8 13h2" /> <path d="M14 13h2" /> <path d="M8 17h2" /> <path d="M14 17h2" /></svg>'
    ),
  },
  {
    id: 'extra-presentation',
    name: 'Apresentação',
    category: 'Escritório',
    keywords: ['apresentacao', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg('<svg><path d="M2 3h20" /> <path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3" /> <path d="m7 21 5-5 5 5" /></svg>'),
  },
  {
    id: 'extra-signature',
    name: 'Assinatura',
    category: 'Escritório',
    keywords: ['assinatura', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="m21 17-2.156-1.868A.5.5 0 0 0 18 15.5v.5a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1c0-2.545-3.991-3.97-8.5-4a1 1 0 0 0 0 5c4.153 0 4.745-11.295 5.708-13.5a2.5 2.5 0 1 1 3.31 3.284" /> <path d="M3 21h18" /></svg>'
    ),
  },
  {
    id: 'extra-stamp',
    name: 'Carimbo',
    category: 'Escritório',
    keywords: ['carimbo', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13" /> <path d="M20 15.5a2.5 2.5 0 0 0-2.5-2.5h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z" /> <path d="M5 22h14" /></svg>'
    ),
  },
  {
    id: 'extra-printer',
    name: 'Impressora',
    category: 'Escritório',
    keywords: ['impressora', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg(
      '<svg><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /> <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" /> <rect x="6" y="14" width="12" height="8" rx="1" /></svg>'
    ),
  },
  {
    id: 'extra-mail',
    name: 'Correio eletrônico',
    category: 'Escritório',
    keywords: ['correio', 'eletronico', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg('<svg><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /> <rect x="2" y="4" width="20" height="16" rx="2" /></svg>'),
  },
  {
    id: 'extra-at-sign',
    name: 'Arroba',
    category: 'Escritório',
    keywords: ['arroba', 'trabalho', 'documento', 'empresa', 'administrativo'],
    source: 'Lucide',
    svg: svg('<svg><circle cx="12" cy="12" r="4" /> <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" /></svg>'),
  },
])
