import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Simon Says; see src/i18n/index.ts. The Serbian game is "Jakov kaže". */
export const en = {
  simonSays: 'Simon says:',
  'move.hands-up': 'Hands up!',
  'move.head': 'Hands on your head!',
  'move.plane': 'Arms out like a plane!',
  'move.victory': 'Make a V with your arms!',
  'move.knees': 'Touch your knees!',
  'move.squat': 'Squat down low!',
  'move.step-left': 'Step to the left!',
  'move.step-right': 'Step to the right!',
  'move.jump': 'Jump!',
  'move.tree': 'Tree pose!',
  oops: 'Oops!',
  out: 'OUT',
  round: 'Move {n} of {total}',
  faster: 'Faster!',
  gotIt: 'You got it!',
  everyoneGotIt: 'Everybody got it!',
  didntSay: 'Simon didn’t say!',
  goodListening: 'Good listening!',
  missed: 'Next one!',
  streak: { one: 'Best streak: {n} move', other: 'Best streak: {n} moves' },
  madeIt: 'You made it!',
  superListening: 'Super listening!',
  greatListening: 'Great listening, everyone!',
  bestListener: 'Best listener in the room!'
} satisfies Table

export const sr: Translation<typeof en> = {
  simonSays: 'Jakov kaže:',
  'move.hands-up': 'Ruke gore!',
  'move.head': 'Ruke na glavu!',
  'move.plane': 'Raširi ruke kao avion!',
  'move.victory': 'Napravi V rukama!',
  'move.knees': 'Dodirni kolena!',
  'move.squat': 'Čučni dole!',
  'move.step-left': 'Korak ulevo!',
  'move.step-right': 'Korak udesno!',
  'move.jump': 'Skoči!',
  'move.tree': 'Poza drveta!',
  oops: 'Ups!',
  out: 'VAN',
  round: 'Pokret {n} od {total}',
  faster: 'Brže!',
  gotIt: 'Bravo!',
  everyoneGotIt: 'Svi su uspeli!',
  didntSay: 'Jakov to nije rekao!',
  goodListening: 'Dobro slušaš!',
  missed: 'Sledeći!',
  streak: {
    one: 'Najduži niz: {n} pokret',
    few: 'Najduži niz: {n} pokreta',
    other: 'Najduži niz: {n} pokreta'
  },
  madeIt: 'Uspeh!',
  superListening: 'Super slušaš!',
  greatListening: 'Svi super slušate!',
  bestListener: 'Najbolje sluša u sobi!'
}

export const t = gameText(en, sr)
