import { gameText, type Table, type Translation } from '../../i18n/index.ts'

/** On-screen text of Feed the Monster; see src/i18n/index.ts. Serbian: "Nahrani čudovište". */
export const en = {
  hungry: 'I am hungry!',
  more: 'More, please!',
  closer: 'Bring it to my mouth!',
  yum: 'Yum yum!',
  fruits: 'A banana, an apple or an orange',
  detail: { one: '{n} bite', other: '{n} bites' },
  headline: 'My tummy is full!',
  cheer: 'Thank you for the yummy food!'
} satisfies Table

export const sr: Translation<typeof en> = {
  hungry: 'Gladno sam!',
  more: 'Još, molim te!',
  closer: 'Prinesi je mojim ustima!',
  yum: 'Njam njam!',
  fruits: 'Banana, jabuka ili pomorandža',
  detail: { one: '{n} zalogaj', few: '{n} zalogaja', other: '{n} zalogaja' },
  headline: 'Stomak mi je pun!',
  cheer: 'Hvala na ukusnoj hrani!'
}

export const t = gameText(en, sr)
