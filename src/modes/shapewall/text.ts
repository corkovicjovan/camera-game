import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Shape Wall; see src/i18n/index.ts. The voice keeps its English lines in the code. */
export const en = {
  // Shape names on the card
  'shape.rocket': 'Rocket',
  'shape.airplane': 'Airplane',
  'shape.hooray': 'Hooray',
  'shape.handUp': 'Hand up',
  'shape.muscles': 'Muscles',
  'shape.bunny': 'Bunny',
  'shape.star': 'Star',
  'shape.teapot': 'Teapot',
  'shape.planeTurn': 'Plane turn',
  'shape.flamingo': 'Flamingo',
  'shape.superhero': 'Superhero',
  'shape.stretch': 'Stretch',
  'shape.frog': 'Frog',

  // The grade over the head
  'grade.perfect': 'Perfect!',
  'grade.fit': 'You fit!',
  'grade.close': 'So close!',
  'grade.bonk': 'Bonk!',
  holdIt: 'Hold it!',
  almost: 'Almost!',

  // Tips under the grade, for the part that was most off
  'tip.armsUp': 'Arms up more!',
  'tip.armsDown': 'Arms down a bit!',
  'tip.armUp': 'Arm up more!',
  'tip.armDown': 'Arm down a bit!',
  'tip.legsOut': 'Legs out more!',
  'tip.legsIn': 'Legs in a bit!',
  'tip.legOut': 'Leg out more!',
  'tip.legIn': 'Leg in a bit!',
  'tip.leanMore': 'Lean over more!',
  'tip.standStraight': 'Stand up straighter!',

  // Game-over panel
  fits: '{fits} of {walls} walls fit',
  wallMaster: 'Wall master!',
  allDone: 'All walls done!',
  everyWall: 'You fit through every wall!',
  'cheer.tie': 'Super shapes, both of you!',
  'cheer.win': 'Great shapes, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'shape.rocket': 'Raketa',
  'shape.airplane': 'Avion',
  'shape.hooray': 'Ura',
  'shape.handUp': 'Ruka gore',
  'shape.muscles': 'Mišići',
  'shape.bunny': 'Zeka',
  'shape.star': 'Zvezda',
  'shape.teapot': 'Čajnik',
  'shape.planeTurn': 'Avion skreće',
  'shape.flamingo': 'Flamingo',
  'shape.superhero': 'Superheroj',
  'shape.stretch': 'Istezanje',
  'shape.frog': 'Žaba',

  'grade.perfect': 'Savršeno!',
  'grade.fit': 'Prolaziš!',
  'grade.close': 'Skoro!',
  'grade.bonk': 'Bum!',
  holdIt: 'Drži!',
  almost: 'Skoro!',

  'tip.armsUp': 'Ruke više!',
  'tip.armsDown': 'Ruke malo niže!',
  'tip.armUp': 'Ruku više!',
  'tip.armDown': 'Ruku malo niže!',
  'tip.legsOut': 'Noge šire!',
  'tip.legsIn': 'Noge malo uže!',
  'tip.legOut': 'Nogu više u stranu!',
  'tip.legIn': 'Nogu malo unutra!',
  'tip.leanMore': 'Nagni se više!',
  'tip.standStraight': 'Uspravi se!',

  fits: 'Zidovi: {fits} od {walls}',
  wallMaster: 'Zidovi pobeđeni!',
  allDone: 'Svi zidovi gotovi!',
  everyWall: 'Kroz svaki zid, bravo!',
  'cheer.tie': 'Super figure, oboje!',
  'cheer.win': 'Lepe figure, oboje!'
}

export const t = gameText(en, sr)

/** The key of a shape name. */
export type ShapeKey = Extract<keyof typeof en, `shape.${string}`>
