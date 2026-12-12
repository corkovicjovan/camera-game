import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Rock Paper Scissors; see src/i18n/index.ts. Serbian: "Kamen, papir, makaze". */
export const en = {
  'throw.rock': 'Rock',
  'throw.paper': 'Paper',
  'throw.scissors': 'Scissors',
  // The count, one word per beat
  'beat.0': 'Rock!',
  'beat.1': 'Paper!',
  'beat.2': 'Scissors!',
  'beat.3': 'Shoot!',
  'beats.rock': 'Rock breaks scissors',
  'beats.paper': 'Paper covers rock',
  'beats.scissors': 'Scissors cut paper',
  you: 'You',
  robot: 'Robot',
  showHand: 'Show me your hand!',
  makeThrow: 'Rock, paper or scissors?',
  sitClose: 'Sit close, hand up near the camera',
  youWin: 'You win!',
  robotWins: 'Robot wins!',
  point: 'Point for {name}!',
  tie: 'Same! Again!',
  firstTo: 'First to 3 wins',
  score: 'You {you} : {robot} Robot',
  streak: 'Wins in a row: {n}',
  beatRobot: 'You beat the robot!',
  robotWon: 'The robot wins!',
  greatGame: 'Great game, both of you!'
} satisfies Table

export const sr: Translation<typeof en> = {
  'throw.rock': 'Kamen',
  'throw.paper': 'Papir',
  'throw.scissors': 'Makaze',
  'beat.0': 'Kamen!',
  'beat.1': 'Papir!',
  'beat.2': 'Makaze!',
  'beat.3': 'Sad!',
  'beats.rock': 'Kamen lomi makaze',
  'beats.paper': 'Papir pokriva kamen',
  'beats.scissors': 'Makaze seku papir',
  you: 'Ti',
  robot: 'Robot',
  showHand: 'Pokaži mi ruku!',
  makeThrow: 'Kamen, papir ili makaze?',
  sitClose: 'Sedi blizu, ruka gore kod kamere',
  youWin: 'Pobeda!',
  robotWins: 'Robot je dobio!',
  point: 'Poen za: {name}!',
  tie: 'Isto! Opet!',
  firstTo: 'Ko prvi dobije 3',
  score: 'Ti {you} : {robot} Robot',
  streak: 'Pobede zaredom: {n}',
  beatRobot: 'Robot je pobeđen!',
  robotWon: 'Robot je pobedio!',
  greatGame: 'Bravo za oboje!'
}

export const t = gameText(en, sr)
