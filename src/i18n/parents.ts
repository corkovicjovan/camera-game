import { defineText, type Translation } from './index.ts'

/**
 * The text of the "For parents" screen (game/ParentsScreen.ts): only what the code really
 * does (PRIVACY.md). The screen and this table load when a parent opens it, not with the menu
 * (scripts/size-budget.json).
 */
export const en = {
  'parents.title': 'For parents',
  'parents.free': 'The game is free. It has no ads, no accounts and no in-app purchases.',
  'parents.camera': 'The camera picture never leaves this device. The game finds the body in the picture right here, in the browser. Some games also find where the face is, and some read facial expressions (a smile, an open mouth), on this device only. The game does not save or send the face or the expressions, and it does not know who the person is. Some games find everyday things that the kid holds up (a cup, a banana), on this device only, and do not save or send them. It never uses the microphone.',
  'parents.noRecording': 'The game does not record or save pictures, video or sound, and it sends no picture, video or sound anywhere.',
  'parents.shirts': 'With "Paint my shirt" or "Team shirts" on (Settings, Camera look), the game finds the clothes, the hair and the skin in the camera picture, on this device, to color the clothes. These masks stay in memory only, and the game does not save or send them. Both are off at the start.',
  'parents.toy': 'Toy Hero cuts a toy out of the camera picture, on this device. The toy picture stays in memory only, for this visit. The game never saves or sends it, and it is gone when the page closes.',
  'parents.noTracking': 'The game has no analytics, no tracking code, no cookies and no accounts.',
  'parents.saved': 'Settings, best scores, stickers and player profiles stay in this browser only. A profile is a name, a color and two body sizes (no picture). Clear the website data of the browser to delete them.',
  'parents.downloads': 'All files of the game, also the body tracking files, come from the website of the game. Netlify hosts the website and sends the files, as for any other website. The game makes no requests to other sites.',
  'parents.openSource': 'The game is open source (MIT license). Anyone can read the code and see how it works.',
  'parents.source': 'See the code on GitHub',
}

export const sr: Translation<typeof en> = {
  'parents.title': 'Za roditelje',
  'parents.free': 'Igra je besplatna. Nema reklama, naloga ni kupovina u igri.',
  'parents.camera': 'Slika sa kamere nikad ne napušta ovaj uređaj. Igra pronalazi telo na slici ovde, u pregledaču. Neke igre pronalaze i gde je lice, a neke čitaju izraz lica (osmeh, otvorena usta), samo na ovom uređaju. Igra ne čuva i ne šalje lice ni izraz lica, i ne zna ko je osoba. Neke igre pronalaze obične stvari koje dete podigne (šolju, bananu), samo na ovom uređaju, i ne čuvaju ih i ne šalju. Mikrofon se nikad ne koristi.',
  'parents.noRecording': 'Igra ne snima i ne čuva slike, video ni zvuk, i nigde ne šalje sliku, video ni zvuk.',
  'parents.shirts': 'Kad je uključeno „Oboji mi majicu“ ili „Timske majice“ (Podešavanja, izgled Kamera), igra pronalazi odeću, kosu i kožu na slici kamere, na ovom uređaju, da oboji odeću. Ove maske ostaju samo u memoriji, i igra ih ne čuva i ne šalje. Na početku su obe isključene.',
  'parents.toy': 'Igračka heroj iseče igračku iz slike kamere, na ovom uređaju. Slika igračke ostaje samo u memoriji, za ovu posetu. Igra je nikad ne čuva i ne šalje, i ona nestaje kad se stranica zatvori.',
  'parents.noTracking': 'Igra nema analitiku, kod za praćenje, kolačiće ni naloge.',
  'parents.saved': 'Podešavanja, najbolji rezultati, nalepnice i profili igrača ostaju samo u ovom pregledaču. Profil je ime, boja i dve mere tela (bez slike). Obrišite podatke sajta u pregledaču da ih izbrišete.',
  'parents.downloads': 'Sve datoteke igre, i datoteke za praćenje tela, dolaze sa sajta igre. Sajt je na Netlify-ju, koji šalje datoteke kao za svaki drugi sajt. Igra ne šalje nijedan zahtev drugim sajtovima.',
  'parents.openSource': 'Igra je otvorenog koda (MIT licenca). Svako može da pročita kod i vidi kako radi.',
  'parents.source': 'Pogledaj kod na GitHub-u',
}

export const parentsText = defineText(en, sr)

export type ParentsKey = keyof typeof en
