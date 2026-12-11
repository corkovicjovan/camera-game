import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Copy Cat and Copy the Coach; see src/i18n/index.ts. The move names are in src/modes/dance/text.ts. */
export const en = {
  'grade.great': 'Great!',
  'grade.good': 'Good!',
  'grade.try': 'Try again!',
  freeze: 'Freeze!',
  'banner.pose': '{name}: strike a pose!',
  'banner.copy': '{name}: copy {leader}!',
  'banner.watch': 'Watch the coach!',
  'banner.yourTurn': 'Your turn: copy!',
  'away.solo': 'Come back!',
  'away.turn': '{name}, it’s your turn!',

  // Game-over panel
  greats: { one: '{n} great copy', other: '{n} great copies' },
  wellDone: 'Well done!',
  'cheer.tie': 'Perfect copy cats!',
  'cheer.win': 'Great posing, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'grade.great': 'Super!',
  'grade.good': 'Dobro!',
  'grade.try': 'Probaj opet!',
  freeze: 'Stani!',
  'banner.pose': '{name}: napravi pozu!',
  'banner.copy': '{name}: ponovi pozu!',
  'banner.watch': 'Gledaj trenera!',
  'banner.yourTurn': 'Ti si na redu: ponovi!',
  'away.solo': 'Vrati se!',
  'away.turn': 'Na redu: {name}!',

  greats: { one: '{n} super poza', few: '{n} super poze', other: '{n} super poza' },
  wellDone: 'Bravo!',
  'cheer.tie': 'Savršeni imitatori!',
  'cheer.win': 'Super poze, oboje!'
}

export const t = gameText(en, sr)
