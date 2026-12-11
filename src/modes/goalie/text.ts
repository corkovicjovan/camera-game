import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Goalie; see src/i18n/index.ts. */
export const en = {
  save: 'Save!',
  savePoints: 'Save! +{n}',
  oops: 'Oops!',
  'hud.combo': { one: '{n} save in a row{bonus}', other: '{n} saves in a row{bonus}' },
  'detail.team': 'Blue {blue} · Pink {pink} saves',
  'detail.solo': '{saves} of {shots} saved · best run {combo}',
  fullTime: 'Full time!',
  greatTeam: 'Great team!',
  superKeeper: 'Super keeper!'
} satisfies Table

export const sr: Translation<typeof en> = {
  save: 'Odbrana!',
  savePoints: 'Odbrana! +{n}',
  oops: 'Ups!',
  'hud.combo': { one: '{n} odbrana zaredom{bonus}', few: '{n} odbrane zaredom{bonus}', other: '{n} odbrana zaredom{bonus}' },
  'detail.team': 'Odbrane: Plavi {blue} · Roze {pink}',
  'detail.solo': 'Odbranjeno {saves} od {shots} · najduži niz {combo}',
  fullTime: 'Kraj utakmice!',
  greatTeam: 'Super tim!',
  superKeeper: 'Super golman!'
}

export const t = gameText(en, sr)
