import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Dance Party; the move names also show in Copy the Coach. See src/i18n/index.ts. */
export const en = {
  // Move names, on the cards and over the dancer
  'pose.rest': 'Get ready!',
  'pose.handsUp': 'Hands up!',
  'pose.tPose': 'T-pose!',
  'pose.star': 'Star jump!',
  'pose.reachUp': 'Reach up!',
  'pose.airplane': 'Airplane!',
  'pose.flamingo': 'Flamingo!',
  'pose.robot': 'Robot!',
  'pose.muscles': 'Muscles!',
  'pose.disco': 'Disco!',
  'pose.squat': 'Squat!',
  'pose.rocket': 'Rocket!',
  'pose.head': 'Hands on head',
  'pose.hips': 'Hands on hips',
  'pose.hero': 'Superhero!',
  'pose.stretch': 'Side stretch',
  yay: 'Yay!',

  // Judgements of a move
  'judge.perfect': 'Perfect!',
  'judge.good': 'Good!',
  'judge.ok': 'OK',
  'judge.miss': 'Miss',

  hold: 'HOLD',
  holdBeats: 'HOLD {n}',
  combo: 'Combo {n}',
  holdIt: 'Hold it!',
  stepBack: 'Step back! Show your legs',
  holdBonus: 'Hold bonus +{n}',
  comboBanner: '{n} combo!',

  // Game-over panel
  'detail.perfect': '{n} Perfect',
  'detail.good': '{n} Good',
  'detail.ok': '{n} OK',
  'detail.bestCombo': 'Best combo {n}',
  'headline.0': 'Keep dancing!',
  'headline.1': 'Nice moves!',
  'headline.2': 'Great dancing!',
  'headline.3': 'Dance star!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'pose.rest': 'Spremi se!',
  'pose.handsUp': 'Ruke gore!',
  'pose.tPose': 'Slovo T!',
  'pose.star': 'Zvezda!',
  'pose.reachUp': 'Ruka gore!',
  'pose.airplane': 'Avion!',
  'pose.flamingo': 'Flamingo!',
  'pose.robot': 'Robot!',
  'pose.muscles': 'Mišići!',
  'pose.disco': 'Disko!',
  'pose.squat': 'Čučni!',
  'pose.rocket': 'Raketa!',
  'pose.head': 'Ruke na glavu',
  'pose.hips': 'Ruke na kukove',
  'pose.hero': 'Superheroj!',
  'pose.stretch': 'Nagni se',
  yay: 'Juhu!',

  'judge.perfect': 'Savršeno!',
  'judge.good': 'Dobro!',
  'judge.ok': 'OK',
  'judge.miss': 'Promašaj',

  hold: 'DRŽI',
  holdBeats: 'DRŽI {n}',
  combo: 'Kombo {n}',
  holdIt: 'Drži!',
  stepBack: 'Odmakni se! Da ti se vide noge',
  holdBonus: 'Bonus za držanje +{n}',
  comboBanner: '{n} kombo!',

  'detail.perfect': 'Savršeno: {n}',
  'detail.good': 'Dobro: {n}',
  'detail.ok': 'OK: {n}',
  'detail.bestCombo': 'Najbolji kombo {n}',
  'headline.0': 'Pleši dalje!',
  'headline.1': 'Lepi pokreti!',
  'headline.2': 'Super ples!',
  'headline.3': 'Zvezda plesa!'
}

export const t = gameText(en, sr)

/** The key of a move name. */
export type PoseKey = Extract<keyof typeof en, `pose.${string}`>
