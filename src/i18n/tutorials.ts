import { defineText, type Table, type Translation } from './index.ts'

/**
 * The on-screen text of the game tutorials (src/modes/<id>/tutorial.ts), one key per step:
 * `<game id>.goal`, `.move`, `.tip`. Each English text is the voice line of its step, word for
 * word, so a kid who cannot read hears what the screen shows. The tutorials load with the game,
 * not with the menu, and this table loads with them.
 */
export const en = {
  // Catch the Stars
  'stars.goal': 'Catch the falling stars and hearts with your body.',
  'stars.reach': 'Reach out with your hands, or use your head.',
  'stars.move': 'Step left and right to get under them.',
  'stars.tip': 'Dodge the storm clouds and the red Xs.',
  // Star Rush
  'stars-rush.goal': 'Catch as many stars as you can in 90 seconds.',
  'stars-rush.reach': 'Reach out with your hands, or use your head.',
  'stars-rush.move': 'Step left and right to get under them.',
  'stars-rush.tip': 'When the clock turns red, hurry up!',
  // Window Wipe
  'windowwipe.goal': 'A picture hides behind the foggy window.',
  'windowwipe.move': 'Wipe with your hands in big circles.',
  'windowwipe.tip': 'A grown-up or a friend can wipe too.',
  // Peekaboo
  'peekaboo.goal': 'Hide your face behind your hands.',
  'peekaboo.move': 'Then open your hands and say peekaboo!',
  'peekaboo.tip': 'A friend can play too. The chick finds you one by one.',
  // Funny Faces
  'funnyfaces.goal': 'Listen, and make the funny face.',
  'funnyfaces.move': 'Hold the face for a moment to get a star.',
  'funnyfaces.tip': 'Look at the camera, so it sees your face. A friend can play too!',
  // Show and Find
  'showfind.goal': 'Listen! The voice asks for a thing.',
  'showfind.move': 'Find it in the room and hold it up to the camera.',
  'showfind.tip': 'Put your hand on the arrow to skip a thing.',
  // Feed the Monster
  'feedmonster.goal': 'The monster is hungry!',
  'feedmonster.move': 'Hold a banana, an apple or an orange up to its mouth.',
  'feedmonster.tip': 'The monster eats just for pretend. You keep the fruit!',
  // Magic Playroom
  'playroom.goal': 'Snow, leaves and bubbles play with you.',
  'playroom.move': 'Wiggle, wave and shake your whole body!',
  'playroom.tip': 'Put both hands up for a new place.',
  // Metro Dash
  'runner.goal': 'Run along the train tracks and collect coins.',
  'runner.move': 'Step left or right to change lanes.',
  'runner.tip': 'Jump over hurdles and squat under bars.',
  // Robot Boxing
  'boxing.goal': 'Punch the glowing spots on the robot.',
  'boxing.move': 'Punch with one hand, then the other.',
  'boxing.tip': 'When the robot swings, block or lean away.',
  // Bow Hero
  'archery.goal': 'Shoot arrows at the targets and balloons.',
  'archery.move': 'Hold one arm out, and pull the other hand back to your cheek.',
  'archery.tip': 'Hold still, then let go to shoot!',
  // Puppet Show
  'puppets.goal': 'Your hands are puppets on a little stage.',
  'puppets.move': 'Open and close your hand to eat the snacks.',
  'puppets.tip': 'Do not eat the stinky sock!',
  // Rock Paper Scissors
  'rps.goal': 'Sit close and hold one hand up to the camera.',
  'rps.move': 'Make a fist for rock, a flat hand for paper, or two fingers for scissors.',
  'rps.tip': 'Rock breaks scissors, paper covers rock, scissors cut paper.',
  // Super Slice
  'slice.goal': 'Slice the flying fruit with your hands.',
  'slice.move': 'Swipe fast, like a sword!',
  'slice.tip': 'Do not touch the bombs!',
  // Beat Blocks
  'beatblocks.goal': 'Cut the blocks on the beat of the music.',
  'beatblocks.move': 'Blue circles with your left hand, pink triangles with your right.',
  'beatblocks.tip': 'Swipe the way the arrow points.',
  // Body Bop
  'bodybop.goal': 'Pop the bubbles with the body part they show.',
  'bodybop.move': 'Listen: hand, head, elbow, knee or foot!',
  'bodybop.tip': 'Pop many in a row for double points.',
  // Goalie
  'goalie.goal': 'Stop the balls before they reach the goal.',
  'goalie.move': 'Put a hand, your head or your body on the ring.',
  'goalie.tip': 'Some balls go far, so take a big step!',
  // Space Flap
  'spaceflap.goal': 'Fly the space bird and catch the stars.',
  'spaceflap.move': 'Flap your arms down to fly up.',
  'spaceflap.tip': 'Lean to the side to steer.',
  // Space Flap: Puff
  'spaceflap-puff.goal': 'Fly the space bird and catch the stars.',
  'spaceflap-puff.move': 'Puff your cheeks to fly up. Keep them puffed to glide.',
  'spaceflap-puff.tip': 'Lean to the side to steer.',
  // Toy Hero
  'toyhero.goal': 'Bring your favorite toy. It becomes a game hero!',
  'toyhero.move': 'Hold your toy up high and keep still.',
  'toyhero.tip': 'Keep your toy, and it flies in Space Flap!',
  // Solo Bowling
  'bowling-solo.goal': 'Roll the ball and knock down all the pins.',
  'bowling-solo.move': 'Step left or right to aim.',
  'bowling-solo.tip': 'Swing your arm back and forward to roll.',
  // Sports Day
  'sportsday.goal': 'Win a medal in the long jump and the javelin.',
  'sportsday.move': 'Run on the spot as fast as you can.',
  'sportsday.tip': 'In the yellow zone, jump up or throw your arm up high.',
  // Dance Party
  'dance.goal': 'Copy each move when its card reaches the ring.',
  'dance.move': 'Use your arms and legs, just like the dancer.',
  'dance.tip': 'Some moves are holds, so keep still!',
  // Freeze Dance
  'freeze.goal': 'Dance while the music plays.',
  'freeze.move': 'When the music stops, freeze like a statue!',
  'freeze.tip': 'If you move in the freeze, you lose a heart.',
  // Simon Says
  'simon.goal': 'Simon says a move. Do it and hold it!',
  'simon.move': 'Hold the move until you get a green tick.',
  'simon.tip': 'If Simon did not say it, do not move!',
  // Shape Wall
  'shapewall.goal': 'A wall with a hole comes toward you.',
  'shapewall.move': 'Make the same shape with your body to fit through.',
  'shapewall.tip': 'Parts that turn green fit, so fix the rest.',
  // Balloon Pop
  'duel-solo.goal': 'Pop as many balloons as you can.',
  'duel-solo.move': 'Reach out with your hands, or use your head.',
  'duel-solo.tip': 'Stay away from the spiky balloon!',
  // Keep It Up
  'volley-solo.goal': 'Keep the beach ball up in the air.',
  'volley-solo.move': 'Bump it up with your hands or your head.',
  'volley-solo.tip': 'Do not let it land in the sand!',
  // Copy the Coach
  'mirror-solo.goal': 'Watch the coach strike a pose.',
  'mirror-solo.move': 'Then copy it before the time runs out.',
  'mirror-solo.tip': 'A close copy gives more points.',
  // Race the Clock
  'race-solo.goal': 'Run 100 meters as fast as you can.',
  'race-solo.move': 'Run on the spot, and lift your knees high.',
  'race-solo.tip': 'Jump over the hurdles!',
  // Balloon Battle
  'duel.goal': 'Blue on the left, Pink on the right: pop the balloons on your side.',
  'duel.move': 'Reach out with your hands, or use your head.',
  'duel.tip': 'Balloons in your own color give two points.',
  'duel.tip2': 'Stay away from the spiky balloon!',
  // Rock Paper Scissors Duel
  'rps-duo.goal': 'Sit side by side: Blue on the left, Pink on the right.',
  'rps-duo.move': 'Make a fist for rock, a flat hand for paper, or two fingers for scissors.',
  'rps-duo.tip': 'The first to win three times wins the game.',
  // Beach Volley
  'volley.goal': 'Bump the ball over the net to your friend’s side.',
  'volley.move': 'Bump it up with your hands or your head.',
  'volley.tip': 'If it lands on your side, your friend gets a point.',
  // Copy Cat
  'mirror.goal': 'Take turns: the leader strikes a pose.',
  'mirror.move': 'The other player copies it, fast!',
  'mirror.tip': 'A bold pose gives the leader a bonus point.',
  // Sprint Race
  'race.goal': 'Race your friend to the finish line.',
  'race.move': 'Run on the spot, and lift your knees high.',
  'race.tip': 'Jump over the hurdles!',
  // Bowling Party
  'bowling.goal': 'Take turns, and knock down all the pins.',
  'bowling.move': 'Step left or right to aim.',
  'bowling.tip': 'Swing your arm back and forward to roll.',

  // "I play sitting down" (game/seated): a step's `seated` variant, for the games made for standing
  'stars.move.seated': 'Lean left and right to get under them.',
  'stars-rush.move.seated': 'Lean left and right to get under them.',
  'runner.move.seated': 'Lean left or right to change lanes.',
  'runner.tip.seated': 'Put both hands up to jump, and both hands down to duck.',
  'bodybop.move.seated': 'Listen: hand, head or elbow!',
  'goalie.tip.seated': 'Some balls go wide, so reach out far!',
  'bowling-solo.move.seated': 'Lean left or right to aim.',
  'sportsday.move.seated': 'Pump your arms as fast as you can.',
  'sportsday.tip.seated': 'In the yellow zone, throw both hands up high.',
  'dance.move.seated': 'Use your arms, just like the dancer.',
  'shapewall.move.seated': 'Make the same shape with your arms to fit through.',
  'race-solo.move.seated': 'Pump your arms fast to run.',
  'race-solo.tip.seated': 'Put both hands up to jump the hurdles!',
  'race.move.seated': 'Pump your arms fast to run.',
  'race.tip.seated': 'Put both hands up to jump the hurdles!',
  'bowling.move.seated': 'Lean left or right to aim.'
} satisfies Table

export const sr: Translation<typeof en> = {
  // Catch the Stars
  'stars.goal': 'Hvataj zvezde i srca koja padaju svojim telom.',
  'stars.reach': 'Pruži ruke ili udari glavom.',
  'stars.move': 'Koračaj levo i desno da staneš ispod njih.',
  'stars.tip': 'Izbegavaj olujne oblake i crvene iksove.',
  // Star Rush
  'stars-rush.goal': 'Uhvati što više zvezda za 90 sekundi.',
  'stars-rush.reach': 'Pruži ruke ili udari glavom.',
  'stars-rush.move': 'Koračaj levo i desno da staneš ispod njih.',
  'stars-rush.tip': 'Kad sat pocrveni, požuri!',
  // Window Wipe
  'windowwipe.goal': 'Iza zamagljenog prozora krije se slika.',
  'windowwipe.move': 'Briši rukama u velikim krugovima.',
  'windowwipe.tip': 'I odrasli ili drugar mogu da brišu.',
  // Ku-ku
  'peekaboo.goal': 'Sakrij lice iza ruku.',
  'peekaboo.move': 'Onda otvori ruke i reci: ku-ku!',
  'peekaboo.tip': 'I drugar može da se igra. Pile vas nalazi jedno po jedno.',
  // Smešna lica
  'funnyfaces.goal': 'Slušaj, pa napravi smešno lice.',
  'funnyfaces.move': 'Zadrži lice malo, pa dobijaš zvezdu.',
  'funnyfaces.tip': 'Gledaj u kameru da ti vidi lice. I drugar može da se igra!',
  // Pokaži i nađi
  'showfind.goal': 'Slušaj! Glas traži jednu stvar.',
  'showfind.move': 'Nađi je u sobi i podigni je pred kameru.',
  'showfind.tip': 'Stavi ruku na strelicu da preskočiš stvar.',
  // Nahrani čudovište
  'feedmonster.goal': 'Čudovište je gladno!',
  'feedmonster.move': 'Prinesi mu bananu, jabuku ili pomorandžu ustima.',
  'feedmonster.tip': 'Čudovište jede samo kao. Voće ostaje tebi!',
  // Magic Playroom
  'playroom.goal': 'Sneg, lišće i mehurići se igraju s tobom.',
  'playroom.move': 'Mrdaj se, mahaj i tresi celo telo!',
  'playroom.tip': 'Podigni obe ruke za novo mesto.',
  // Metro Dash
  'runner.goal': 'Trči po šinama i skupljaj novčiće.',
  'runner.move': 'Zakorači levo ili desno da promeniš traku.',
  'runner.tip': 'Preskači prepreke i čučni ispod šipki.',
  // Robot Boxing
  'boxing.goal': 'Udaraj svetle tačke na robotu.',
  'boxing.move': 'Udaraj jednom, pa drugom rukom.',
  'boxing.tip': 'Kad robot zamahne, blokiraj ili se skloni.',
  // Bow Hero
  'archery.goal': 'Gađaj strelama mete i balone.',
  'archery.move': 'Ispruži jednu ruku, a drugu povuci do obraza.',
  'archery.tip': 'Budi miran, pa pusti da strela poleti!',
  // Puppet Show
  'puppets.goal': 'Tvoje ruke su lutke na maloj sceni.',
  'puppets.move': 'Otvaraj i zatvaraj šaku da pojedeš grickalice.',
  'puppets.tip': 'Ne jedi smrdljivu čarapu!',
  // Kamen, papir, makaze
  'rps.goal': 'Sedi blizu i podigni jednu ruku ka kameri.',
  'rps.move': 'Pesnica je kamen, ravna šaka je papir, dva prsta su makaze.',
  'rps.tip': 'Kamen lomi makaze, papir pokriva kamen, makaze seku papir.',
  // Super Slice
  'slice.goal': 'Seci voće koje leti rukama.',
  'slice.move': 'Zamahni brzo, kao mačem!',
  'slice.tip': 'Ne diraj bombe!',
  // Beat Blocks
  'beatblocks.goal': 'Seci blokove u ritmu muzike.',
  'beatblocks.move': 'Plave krugove levom rukom, roze trouglove desnom.',
  'beatblocks.tip': 'Zamahni na stranu na koju pokazuje strelica.',
  // Body Bop
  'bodybop.goal': 'Probuši mehuriće delom tela koji je na njima.',
  'bodybop.move': 'Slušaj: ruka, glava, lakat, koleno ili stopalo!',
  'bodybop.tip': 'Probuši više zaredom za duple poene.',
  // Goalie
  'goalie.goal': 'Zaustavi lopte pre nego što uđu u gol.',
  'goalie.move': 'Stavi ruku, glavu ili telo na krug.',
  'goalie.tip': 'Neke lopte idu daleko, zato napravi veliki korak!',
  // Space Flap
  'spaceflap.goal': 'Leti svemirskom pticom i hvataj zvezde.',
  'spaceflap.move': 'Mahni rukama nadole da poletiš.',
  'spaceflap.tip': 'Nagni se u stranu da skreneš.',
  // Svemirski let: duvaj
  'spaceflap-puff.goal': 'Leti svemirskom pticom i hvataj zvezde.',
  'spaceflap-puff.move': 'Naduvaj obraze da poletiš. Drži ih naduvane da lebdiš.',
  'spaceflap-puff.tip': 'Nagni se u stranu da skreneš.',
  // Igračka heroj
  'toyhero.goal': 'Donesi omiljenu igračku. Ona postaje heroj igre!',
  'toyhero.move': 'Podigni igračku visoko i ne mrdaj.',
  'toyhero.tip': 'Zadrži igračku, i ona leti u Svemirskom letu!',
  // Solo Bowling
  'bowling-solo.goal': 'Zakotrljaj kuglu i obori sve čunjeve.',
  'bowling-solo.move': 'Zakorači levo ili desno da naciljaš.',
  'bowling-solo.tip': 'Zamahni rukom nazad i napred da zakotrljaš.',
  // Sports Day
  'sportsday.goal': 'Osvoji medalju u skoku udalj i bacanju koplja.',
  'sportsday.move': 'Trči u mestu što brže možeš.',
  'sportsday.tip': 'U žutoj zoni skoči ili baci rukom visoko.',
  // Dance Party
  'dance.goal': 'Ponovi pokret kad njegova kartica stigne do kruga.',
  'dance.move': 'Koristi ruke i noge, baš kao plesač.',
  'dance.tip': 'Neke pokrete treba zadržati, zato budi miran!',
  // Freeze Dance
  'freeze.goal': 'Pleši dok muzika svira.',
  'freeze.move': 'Kad muzika stane, ukoči se kao kip!',
  'freeze.tip': 'Ako se pomeriš dok si kip, gubiš srce.',
  // Jakov kaže
  'simon.goal': 'Jakov kaže pokret. Uradi ga i zadrži!',
  'simon.move': 'Drži pokret dok ne dobiješ zelenu kvačicu.',
  'simon.tip': 'Ako Jakov to nije rekao, ne mrdaj!',
  // Shape Wall
  'shapewall.goal': 'Zid sa rupom ide ka tebi.',
  'shapewall.move': 'Napravi isti oblik telom da prođeš kroz rupu.',
  'shapewall.tip': 'Delovi koji pozelene su dobri, popravi ostale.',
  // Balloon Pop
  'duel-solo.goal': 'Probuši što više balona.',
  'duel-solo.move': 'Pruži ruke ili udari glavom.',
  'duel-solo.tip': 'Čuvaj se bodljikavog balona!',
  // Keep It Up
  'volley-solo.goal': 'Drži loptu za plažu u vazduhu.',
  'volley-solo.move': 'Odbij je nagore rukama ili glavom.',
  'volley-solo.tip': 'Ne daj joj da padne u pesak!',
  // Copy the Coach
  'mirror-solo.goal': 'Gledaj kako trener pozira.',
  'mirror-solo.move': 'Onda ponovi pozu pre nego što istekne vreme.',
  'mirror-solo.tip': 'Što bolja kopija, to više poena.',
  // Race the Clock
  'race-solo.goal': 'Pretrči 100 metara što brže možeš.',
  'race-solo.move': 'Trči u mestu i diži kolena visoko.',
  'race-solo.tip': 'Preskači prepone!',
  // Balloon Battle
  'duel.goal': 'Plavi levo, Roze desno: bušite balone na svojoj strani.',
  'duel.move': 'Pruži ruke ili udari glavom.',
  'duel.tip': 'Baloni tvoje boje nose dva poena.',
  'duel.tip2': 'Čuvaj se bodljikavog balona!',
  // Dvoboj: kamen, papir, makaze
  'rps-duo.goal': 'Sedite jedno pored drugog: Plavi levo, Roze desno.',
  'rps-duo.move': 'Pesnica je kamen, ravna šaka je papir, dva prsta su makaze.',
  'rps-duo.tip': 'Ko prvi pobedi tri puta, dobija igru.',
  // Beach Volley
  'volley.goal': 'Prebaci loptu preko mreže na drugarovu stranu.',
  'volley.move': 'Odbij je nagore rukama ili glavom.',
  'volley.tip': 'Ako padne na tvoju stranu, drugar dobija poen.',
  // Copy Cat
  'mirror.goal': 'Smenjujte se: vođa napravi pozu.',
  'mirror.move': 'Drugi igrač brzo ponovi pozu!',
  'mirror.tip': 'Smela poza donosi vođi poen više.',
  // Sprint Race
  'race.goal': 'Trkaj se sa drugarom do cilja.',
  'race.move': 'Trči u mestu i diži kolena visoko.',
  'race.tip': 'Preskači prepone!',
  // Bowling Party
  'bowling.goal': 'Smenjujte se i oborite sve čunjeve.',
  'bowling.move': 'Zakorači levo ili desno da naciljaš.',
  'bowling.tip': 'Zamahni rukom nazad i napred da zakotrljaš.',

  'stars.move.seated': 'Nagni se levo i desno da budeš ispod njih.',
  'stars-rush.move.seated': 'Nagni se levo i desno da budeš ispod njih.',
  'runner.move.seated': 'Nagni se levo ili desno da promeniš traku.',
  'runner.tip.seated': 'Podigni obe ruke za skok, a spusti obe ruke da se sagneš.',
  'bodybop.move.seated': 'Slušaj: ruka, glava ili lakat!',
  'goalie.tip.seated': 'Neke lopte idu u stranu, zato se ispruži daleko!',
  'bowling-solo.move.seated': 'Nagni se levo ili desno da naciljaš.',
  'sportsday.move.seated': 'Maši rukama kao da trčiš, što brže možeš.',
  'sportsday.tip.seated': 'U žutoj zoni podigni obe ruke visoko.',
  'dance.move.seated': 'Koristi ruke, baš kao plesač.',
  'shapewall.move.seated': 'Napravi isti oblik rukama da prođeš kroz rupu.',
  'race-solo.move.seated': 'Maši rukama brzo da trčiš.',
  'race-solo.tip.seated': 'Podigni obe ruke da preskočiš prepone!',
  'race.move.seated': 'Maši rukama brzo da trčiš.',
  'race.tip.seated': 'Podigni obe ruke da preskočiš prepone!',
  'bowling.move.seated': 'Nagni se levo ili desno da naciljaš.'
}

export type TutorialKey = keyof typeof en

export const tutorialText = defineText(en, sr)
