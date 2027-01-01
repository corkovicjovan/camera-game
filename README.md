# Camera Games

Free camera games for kids: move your body to play, no controllers needed. Pose tracking runs in your browser, and the camera image never leaves your device.

## [Play now: https://camera-game.dropapp.net](https://camera-game.dropapp.net)

[![Camera Games: a smiling star, a robot, balloons and a rainbow](public/og-image.jpg)](https://camera-game.dropapp.net)

- 36 games for ages 3+
- 1 to 6 players with Party mode
- Works on a phone, a laptop or a TV
- English and Serbian
- Private: runs in the browser and sends nothing; no ads, no sign-up
- Open source, MIT license

---

A collection of fun, camera-based games for kids that use body tracking and pose detection. Move your body to play - no controllers needed!

**100% Free & Private** - No ads, no payments, no tracking. All processing happens locally in your browser.

## Games

The menu is a toy theater stage. The games hang as posters in rows, one row for each kind of game: Move and catch, Dance and music, Sports, Run, jump and fly, Play together (the 2-player games) and Little ones. The rows are in `src/game/menuGroups.ts`. A new game that is in no row shows in a last row, "More games". On a touch screen, a row that is wider than the screen scrolls sideways. With a mouse, the row wraps. Each poster shows a picture, the name, a short how-to (on screens with room for it) and your best score. The start screen of each game shows the how-to again.

The menu always shows all games. The difficulty does not change the menu. Each poster has three badges:

- Age: 🎂 3+, 5+ or 7+. This is the youngest age that the game suits.
- Players: 👤 1 (alone), 👥 2 (two players together) or 👥 1–2 (alone, and friends can join).
- Body: ✋ Hands only (you can sit close), 💪 Arms only (little room), 🕺 Whole body (room to step) or 🦘 Jumping (running or jumping on the spot, the most room).

Each game sets these values in its `meta.ts` (`age`, `playerCount` and `body`). A parent can turn on the menu filter in Settings (see [Settings](#settings)). Then the menu shows only the games that fit, and a bar under the sign shows the filter, for example "Filter on: 5+ · 1 player · Show all". A tap on the bar, or a hand held on it, turns the filter off.

1 player: Catch the Stars, Star Rush, Window Wipe, Peekaboo (a friend can join), Funny Faces (a friend can join), Show and Find (a friend can help), Feed the Monster, Magic Playroom (friends can join), Metro Dash, Robot Boxing, Bow Hero, Puppet Show, Super Slice, Beat Blocks, Body Bop, Goalie (a friend can join), Space Flap, Space Flap: Puff, Toy Hero, Solo Bowling, Sports Day, Dance Party, Freeze Dance, Simon Says (friends can join), Shape Wall (a friend can join), Balloon Pop, Keep It Up, Copy the Coach, Race the Clock, Rock Paper Scissors.
2 players: Balloon Battle, Beach Volley, Copy Cat, Sprint Race, Bowling Party, Rock Paper Scissors Duel.

Each 2-player game has a solo version for a kid who plays alone: Balloon Pop (Balloon Battle), Keep It Up (Beach Volley), Copy the Coach (Copy Cat), Race the Clock (Sprint Race), Solo Bowling (Bowling Party) and Rock Paper Scissors (Rock Paper Scissors Duel). A solo version is a separate card in the 1-player group, so it keeps its own best score.

Every game saves a best score in the browser, one for each player and each difficulty (see [Players](#players) and [Difficulty](#difficulty)). For Sprint Race and Race the Clock, the best is the lowest time. For Beach Volley, the best is the longest rally, because both players make a rally together. For the other 2-player games, the best is the score of the winner.

### Catch the Stars
Catch falling stars, hearts and power-ups with either hand, your head or your body down to your hips. The rings on your hands flash when you catch something. Storm clouds and red Xs break your combo only if they hit your head or body. Size and falling speed scale with the screen. Pausing keeps your remaining power-up time. Catch many in a row for a combo. Each catch gives 1 point, and the number that pops up is the number that the score gets. Power-ups help: a magnet pulls stars to you, a shield blocks one bad catch, slow motion slows everything down, and 2x doubles your points. Every 10 points is a new level, also when a 2x catch jumps over the 10. Things fall faster at each level, up to a top speed. The game has no end. Press Back when you are done.

### Star Rush
Catch the Stars with a clock: catch as many stars as you can in 90 seconds. The clock in the top-left corner turns red in the last 10 seconds, and it ticks in the last 5. Star Rush saves its own best score. Your stars depend on your score: 10, 25 and 45 points.

### Window Wipe
Made for the youngest players, ages 3 to 5. Fog or mud covers the window, and a picture hides behind it. Wipe the window with your hands and arms. Each hand is a sponge, and big arm circles clean the most. When the window is clean enough, the rest of the dirt melts away and the voice names the picture: a puppy, a robot, a fish and more. A round has 5 pictures. The game has no fail and no timer. If a kid stops wiping, the picture shows by itself after a short time. A grown-up or a friend can wipe too.

### Peekaboo
Made for the youngest players, ages 3 to 5. A chick plays peekaboo with the kid. The kid hides the face behind the hands. The chick loses the kid, says "Where did you go?" and looks all around. The kid opens the hands, and the chick finds them: it laughs, stars fly out of the kid's face, and a surprise pops up (a puppy, balloons, the cats or falling hearts). The stars at the top count the peekaboos: 5 on Easy, 6 on Normal and 8 on Hard. The game has no fail, no timer and no best score. If the kid does not hide, the chick asks again after a while.

A second kid can join. Then the chick plays with each kid in turn, says the name of the kid ("Pink, hide your face!"), and an arrow in the color of the kid shows over the head. If one kid walks away, the chick plays with the other one.

The game uses the pose model and the MediaPipe face model (see [Tracking Performance](#tracking-performance)). Hiding means: the camera sees the kid, at least one hand (Easy) or both hands (Normal, Hard) are at the face, and the face model finds no face. A kid who walks out of the picture is not hiding. The hide must last 0.35 to 0.6 s (by level), so a face that the model misses for a frame or two does not count. The kid is found when the face shows for 0.15 s, or when the hands are away from the face for 0.7 s, also if the face model does not find the face (for example in bad light). The numbers are in `src/modes/peekaboo/levels.ts` and `src/modes/peekaboo/PeekabooState.ts`.

### Funny Faces
Made for the youngest players, ages 3 and up. Simon Says with faces ("Smešna lica" in Serbian). A cartoon face at the top and the voice ask for a face: open your mouth, a big smile, puff your cheeks, close your eyes, or eyebrows up. Hard also asks for a surprised face (mouth open and eyebrows up). A kid who holds the face for a short time (0.3 s on Easy, 0.5 s on Normal, 0.7 s on Hard) gets a star. A ring around the face of the kid fills while the kid holds the face. A game has 5, 7 or 9 faces (by level). The game has no fail. If nobody makes a face in 9 to 12 s, the voice says "Let's try another face!" and the game goes on. A face waits while nobody is in view. A second kid can join. Then each kid gets a star for each face, and the next face comes when both made it.

The game starts with a calm face of 2.5 s ("Look at me with a calm face"). The game takes the calm face of each kid as the neutral face. Then glasses or hair over the face do not make a face count by themselves. The game reads the face with the MediaPipe Face Landmarker and its blendshapes (see [Tracking Performance](#tracking-performance)). A blendshape is a 0 to 1 score for one part of an expression, for example `jawOpen` or `cheekPuff`. The thresholds of all face games are in one table, `RISE` in `src/pose/expressions.ts`: how far each score must rise above the neutral face. The faces are in `src/modes/funnyfaces/moves.ts`, and the numbers of each level are in `src/modes/funnyfaces/levels.ts`. The model has no score for a tongue, so the game does not ask for one.

### Show and Find
Made for the youngest players, ages 3 and up ("Pokaži i nađi" in Serbian). The voice asks for an everyday thing: "Find a cup!". The kid finds it in the room, brings it and holds it up to the camera. A frame shows around the thing and fills while the kid holds it. Then confetti flies, and the thing becomes a sticker in the row at the top. A game asks for 4, 5 or 6 things (by level), each one once. The game asks only for things in reach: the voice says "Look around the room for a cup!", never another room. The game has no fail and no best score. If the thing does not come in 60, 45 or 40 s (by level), the voice says "Let's find something else!" and asks for the next thing. A hand held for 1.5 s on the skip arrow beside the head skips a thing. Finding and skipping count only after Go and the request. A second kid can help: the thing counts in the hands of either kid.

The game asks for 7 things, all labels of the COCO data set that the object model knows: a cup, a book, a teddy bear, a banana, an apple, an orange and a ball (`sports ball`). The list is `OBJECT_LABELS` in `src/pose/objects.ts`, with the reason for each thing. The game never asks for a knife, a fork, scissors, a glass or a bottle (sharp, or glass that can break), a bat or a racket, or a heavy thing such as a backpack or a chair. A thing counts when its score is at least 0.35, 0.4 or 0.45 (by level), it shows for 0.4, 0.6 or 0.8 s, and a hand of a kid is at it (or it is big in the picture, held close to the camera). So a cup that stands on a table in the back of the room does not count. A kid who holds up another thing of the list hears its name once ("That is a banana! Find a cup!"). The numbers are in `src/modes/showfind/levels.ts` and `src/modes/showfind/ShowFindState.ts`.

### Feed the Monster
Made for the youngest players, ages 3 and up ("Nahrani čudovište" in Serbian). A friendly green monster stands beside the kid and opens its mouth wide. The kid holds a real banana, apple or orange up to the mouth (a dashed ring shows where). The monster chomps, says "Yum yum! Thank you!" and a fruit sticker fills a place at the top. The monster eats only for pretend, so the kid keeps the fruit. The kid takes the fruit away, and the monster asks for more. It is full after 4, 5 or 6 bites (by level). The mouth is at the height of the shoulders, two shoulder widths to the side, so a stretched arm reaches it without a step. The fruit counts when the object model finds it with a score of at least 0.35 to 0.45 and it stays at the mouth for 0.3 to 0.5 s (by level). If no fruit comes, the monster asks again every 25 s. A kid who holds a fruit away from the mouth for 2.5 s hears "Bring it to my mouth!". The numbers are in `src/modes/feedmonster/levels.ts` and `src/modes/feedmonster/MonsterState.ts`.

### Magic Playroom
Made for the youngest players, ages 3 to 6. The game has no score, no fail and no end. Three painted scenes play with your body. In the snow park, snow falls and piles up on your head, shoulders and arms. Shake, and the snow flies off. In the forest, leaves fall and your hands blow them away. Your feet kick up the leaves on the floor. Hold a hand still, and a butterfly lands on it. In space, bubbles float up, and each bubble sings a note when you pop it with any part of your body. Your hands leave a trail of stars. A new scene comes every 60 seconds, or when someone holds both hands up over the head. Up to 4 kids can play together, or 6 in [Party Mode](#party-mode). Press Back when you are done. The game has no score and no Easy or Hard on purpose, because it is free play for the youngest kids.

### Metro Dash
A train-track runner through a 3D candy land. Step left or right to change between three lanes. Jump over hurdles, squat under bars, and run up ramps onto train roofs. Collect coins and power-ups: magnet, 2x score, super sneakers and a shield. The first three obstacles are practice and cost nothing. After that, each bump costs a heart and a friendly puppy chases you for a few seconds. When all three hearts are gone, the puppy catches you and the run ends.

The land changes every 1000 m: the candy city, then the beach, then the snow, then the city again. Each land has its own painted sky, ground color and buildings along the street. The painted land sits on the horizon, and its colors run on into the ground. The buildings and the train fronts are pictures in `public/art/runner/` (see [ART.md](ART.md)). They grow as they come closer. The game draws only the ones on the screen, and it uses a smaller copy of a picture for a far building.

Each run has three missions, for example "Collect 50 coins", "Jump 8 hurdles" or "Ride 2 trains". A card shows them before the run starts, and small counters show them during the run. A mission counts within one run. When you finish one, a chime plays, the voice says "Mission done!", and the mission pays coins. The next run brings a new mission in its place. The goals get bigger after every three missions. Each difficulty keeps its own missions, and Easy gets smaller goals and no bar missions.

Every coin you collect goes into your coin bank. Between runs, the 👕 Shop button at the bottom of the screen opens the runner shop. Buy and wear a costume (cat ears, cape, crown, space helmet) and a glow color for your runner. In Camera and Shadow mode, the costume sits on your own head or shoulders. In Avatar mode, the robot wears it. The browser saves the coins, the costumes and the missions.

Arms only is for small rooms and phones, where the camera does not see your feet. Lean to the side to change lanes, put both hands up to jump, and put both hands down (or bend down) to duck. Turn it on with the 🙌 Arms only button between runs. It also turns on by itself when the camera does not see your ankles for 3 seconds, and off again when it sees them for 4 seconds. A tap on the button turns it off and stops the automatic switch until the page loads again.

### Robot Boxing
Box three robots, one after the other, in a first-person ring. Punch the glowing spots on the robot. When a robot winds up a punch, block with both gloves up in front of your face or lean to the side to dodge. Every 5 hits in a row charge a power punch. Knock out all three robots to become the Champion. The round lasts 75 seconds; the clock stops while a robot is knocked out or walks in.

### Bow Hero
Archery with your body. Hold one arm out to the side as the bow. Bring the other hand to it, then pull that hand back to your cheek to draw. Only the pull hand counts for the draw, so you can move the bow arm to aim and keep the full draw. Hold the draw still: "Let go!" shows when a full draw is steady. Then snap the hand back or drop it to shoot. The arrow goes where the reticle was just before you let go. When you nock an arrow, the reticle starts on the main target of the round. Then it moves with the bow arm: raise or lower the arm to aim up or down, and move the hand in or out (or step) to aim left or right. Hit targets (moving ones give 3 extra points), balloons (gold ones give 15) and the apple on the scarecrow. Watch the wind. A game has 10 rounds of 3 arrows. Each round gives 20 seconds of aiming time, and the clock stops while arrows fly. When the time runs out, the game goes on to the next round.

### Puppet Show
Each hand is a sock puppet on a little theater stage: a dragon, a monster, a frog and a cat. Hold your hand like a sock puppet, with the thumb below the fingers, or with the palm to the camera. Open and close the hand to open and close the mouth. Snacks float and fly across the stage: open wide, then close your hand on a snack to eat it. Eat snacks in a row for a combo. The gold star gives 5 points, and the cat loves fish. On Normal and Hard, do not eat the stinky sock: the puppet turns green and says "Bleh!". Puppets talk when you open and close their mouths, and they grow a little as they eat. Friends can join: every hand the camera sees becomes a puppet (up to 4), and all snacks count for the same score. You can sit close to the screen for this game. A round lasts 70 seconds.

### Super Slice
Swipe your hands through the air to slice the flying fruit. A hand cuts only when it moves fast, so a still hand is safe. Slice several fruits in one swipe for a combo. Do not touch the bombs. A bomb costs a heart, and after the first 20 seconds a dropped fruit costs a heart too. Slice a power-up for a fruit party or slow motion. The round ends when all three hearts are gone.

### Beat Blocks
Blocks fly toward you on the beat of the music. Each block has an arrow. Swipe the blue blocks with your left hand and the pink blocks with your right hand, in the way that the arrow points. A dashed box shows where the next block arrives. A cut close to the beat is Perfect (10 points), a little early or late is Good (6 points). Every 8 cuts in a row raise the multiplier, up to 4x. The wrong hand or the wrong way only makes the block wobble. The song starts slow, with down and up swipes only. Then all four ways come, then faster blocks, then blocks for both hands at once. The song lasts about 70 seconds, and a new round has a new mix of blocks. Your stars depend on how many blocks you cut.

### Body Bop
The game calls a body part: "Hand!", "Head!", "Elbow!", "Knee!" or "Foot!". Bubbles with a picture of that part appear around you. Pop each bubble with that body part. The called part has a colored ring on your body in the color of its bubbles. Another body part does not pop the bubble: it only wobbles. The round starts with hands and head. Elbows, knees and feet join later, but only when the camera can see them. From the fifth pop in a row on, each pop gives 2 points. A bubble that waits too long floats away and ends the row. A round lasts 45 seconds.

### Goalie
You look over the shoulder of a kicker at a goal. You stand in that goal and face the kicker, as the camera sees you. When you move to your right, you move to the right in the goal, as in a mirror. The kicker runs up and kicks one ball at a time toward you. The ball starts big at the kicker's foot and gets smaller as it flies to the goal. Its shadow on the grass shows how high it flies. During the run-up, the kicker runs in from one side and turns and leans to the side the ball will go. On Easy this shows from the start of the run-up, on Hard only just before the kick. A ring on the goal shows where the ball will arrive. A dashed circle closes in on the ring while the ball comes. Put a hand, your head or your body on the ring when the ball arrives to save it. The first ball goes to your chest. Then the balls go to zones all over the goal: the left and right side, high and low in the middle, straight at you, and on Normal and Hard the four corners. Each zone comes about as often as the others, and never 3 times in a row. A ball goes as far as you can reach: the game measures your arms on the camera, and the level sets how far you must step, jump or bend. On Easy you reach every ball with one arm or a small step. On Hard a corner needs a big step, a jump or a deep bend. After 28 seconds (20 on Hard), curve balls come. Two kids each get their own mix of zones. The balls get faster through the round. From the fifth save in a row on, each save gives 2 points. A round lasts 60 seconds. A friend can join at any time: the two kids then take turns in the goal. Only the kid whose turn it is shows in the goal, and only that kid can save the ball. The ring and the halo of each kid have the color of that kid (Blue or Pink). The saves of both kids count for one team score. On Easy, saving at least 80% of five or more shots earns three stars, even below 20 points.

### Space Flap
You are a rocket bird in space. Flap both arms down to fly up. Hold your arms out to the side to glide down slowly. Lean to a side, or step to it, to steer. The wings of the bird copy your arms. Catch the stars that float in from the right. A big star with a rainbow ring gives 3 points. A space rock makes the bird dizzy for a moment and ends your row of stars, but it never ends the game. Every 20 seconds a new level brings more stars and rocks. If the bird sits on the ground for a while, the game shows "Flap your arms!". A round lasts 60 seconds.

### Space Flap: Puff
Space Flap, played with the face: a separate menu card next to Space Flap, with its own best score. Puff your cheeks (or blow with round lips) to fly up. Each new puff is one flap. Keep the cheeks puffed to glide. Lean to steer, as in Space Flap. The arms move only the wings of the bird. The countdown before the round is the calm face of the kid (see [Funny Faces](#funny-faces)). The code is in `src/modes/spaceflap/puff.ts`. Space Flap itself still flies with the arms.

### Toy Hero
The kid holds a favorite toy up high, and the toy becomes a game hero. The game takes the point just above the raised hand from the pose. With both hands up close together, it takes the point above the middle of the hands. A grown-up can also tap the toy on the screen. While the toy stays put, a ring fills and the voice counts "Hold still! Two, one". Then the game cuts the toy out of one camera picture with the MediaPipe Interactive Segmenter (see [Tracking Performance](#tracking-performance)). It trims the hand and the arm off below the wrist line, when enough of the toy stays. The toy pops up with light rays, confetti and a "Wow!". If the model finds no toy, the voice asks to try again.

A panel then shows the toy with three buttons: "Keep it", "Try again" and "More games". Both hands up (after the hands went down once) press "Keep it". "Keep it" starts Space Flap, where the toy flies as the bird, with the wings of the bird. Space Flap: Puff flies it too. While a toy is kept, the menu shows a green "My toy" button. It opens the "My toy" screen: the toy, a switch "My toy in the games" (on after "Keep it"), "Make a new toy" and "Forget my toy". Without a toy, the games look as before. The round has no score and no sticker.

The toy is a camera picture. It stays in memory only, for this visit (`src/game/toyBox.ts`). The game never saves or sends it, and it is gone when the page closes. The code is in `src/modes/toyhero/`, `src/segmentation/toyMask.ts` (the point above the hand and the hand trim) and `src/segmentation/ToySegmenter.ts` (the model).

### Solo Bowling
One player bowls 5 frames alone, for a best score. It plays like Bowling Party (see below): step left or right to aim, then swing your arm back and forward to roll the ball.

### Sports Day
Two track events, with two tries each. In the long jump, run on the spot: the faster you step, the faster you run. When you get to the yellow zone, the game says "Jump!". Jump up, and the jumper flies into the sand pit. The closer to the white board you jump, the longer the jump counts. In the javelin, run on the spot again, and in the yellow zone swing one arm up over your head fast to throw. Your run speed and your arm speed make the throw longer. Flags show the distances for a bronze, a silver and a gold medal. If you do not jump or throw, the game does a small hop or throw at the line. The game saves your best distance in each event. The score is the best long jump and the best throw added together, in meters. Your stars depend on your medals.

### Dance Party
A dancer shows a move, and a card with the move slides toward a ring. Copy the pose with your arms and legs when the card reaches the ring, on the beat. The game says Perfect, Good or OK, and colors your body parts green when they match. Some moves are holds: keep the pose for extra points. The moves come faster as the song goes on, and the round ends with the song. Your stars depend on how well you matched the moves.

Each round plays a different routine. Most rounds get a new mix of the 20 moves, in the same four parts: arm moves every 4 beats, balance holds, arm moves every 2 beats, and a mixed finale. About one round in four plays the classic routine, but never two rounds in a row.

### Freeze Dance
Dance while the music plays. When the music stops, freeze! The game measures how fast your body points move. On Easy you keep your hearts. On Normal and Hard, if you move during the freeze, you lose a heart, the game shows "MOVED!" on you, and your body glows red. Each freeze you hold gives 25 points, and dancing to the music gives points too. If you stand still while the music plays, the game tells you to dance. Each round, the music gets faster, the dance gets shorter, and the freeze gets longer. Friends can join: the camera follows up to 4 dancers, or 6 in [Party Mode](#party-mode), each with a color, a name and 3 hearts. The game ends after 10 freezes, or when everybody is out of hearts. Your stars depend on how many freezes you held.

### Simon Says
The game calls a move, and everybody in front of the camera does it. The moves are: hands up, hands on your head, arms out like a plane, a V with both arms up, touch your knees, squat down, step to the left, step to the right, jump, and the tree pose (stand on one leg with the hands together above the head). A coach figure and a card show the move, and the voice says it. Do the move and hold it until the ring over your head is full. Then you get a green tick. If you do not do the move in time, you get a soft "Oops!". The game gets a little faster with each move, and the voice says "Faster!" every 5 moves. A game has 20 moves.

On Normal and Hard, some moves come without "Simon says" (about one in four on Normal, one in three on Hard, never two in a row and never in the first two moves). Do not do these moves! A player who does one loses a heart. A missed "Simon says" move also costs a heart. On Easy, every move is a "Simon says" move, and nobody loses a heart.

Alone, your score is your longest row of right moves. The game ends when your hearts are gone or after 20 moves. Friends can join: the camera follows up to 4 players (`MAX_PLAYERS` in `src/modes/simon/meta.ts`), or 6 in [Party Mode](#party-mode), each with a color, a name and 3 hearts. A player without hearts is out until the next game, but still sees the moves. The last player in wins. Players who go out on the same move, or who are still in after 20 moves, share the win. On Easy, the player with the most right moves wins. A player who steps out of the picture and comes back keeps their place, as in Freeze Dance.

### Shape Wall
A foam wall comes down a long hall toward you. It has a hole in the shape of a body: a rocket, an airplane, a star, a flamingo and more. A card shows the shape, and the voice says it. Make the same shape with your body before the wall arrives, and you fit through the hole. A stick figure of the shape sits on your body: each part turns green when you match it. The game counts 3-2-1 before the wall arrives. A perfect fit gives 3 points, a fit 2, and "So close!" 1, with a tip such as "Arm up more!". If you do not fit, the soft wall bonks you and you get a tip for the next one. A round has 8 walls. The first walls are easy shapes with only the arms. Then come bent arms, a lean and the legs, and the walls come faster. A friend can join: two kids stand side by side, and each one gets a hole in the same wall. The best score is saved.

### Balloon Pop
The solo version of Balloon Battle. You have the whole screen. Pop balloons with your hands or your head: blue balloons give 2 points, other colors 1 point and gold balloons 5 points. A spiky balloon stuns you, so avoid it. The round lasts 60 seconds. In the last 10 seconds more and faster balloons come.

### Keep It Up
The solo version of Beach Volley, with no net. Bump the beach ball up with your hands or your head, and do not let it land in the sand. The game counts your hits in a row. When the ball lands, the count starts again. The round lasts 60 seconds, and your score is the most hits in a row.

### Copy the Coach
The solo version of Copy Cat. A cartoon coach from Dance Party shows a pose on the beat. Then you have 4 seconds to copy it. A close copy gives more points: 3 for great and 2 for good. The coach shows 8 poses, a new mix each round.

### Race the Clock
The solo version of Sprint Race: 100 m alone against the clock. Run on the spot and jump over the hurdles, as in Sprint Race. After your first finished run, a see-through runner shows your best run so far. Beat it for a new best time. The best time and its runner are saved in the browser.

### Balloon Battle (2 players)
Two players stand side by side: Blue on the left, Pink on the right. Pop balloons on your own side with your hands or your head. Your own color gives 2 points, other balloons 1 point and gold balloons 5 points. On Normal and Hard an ice balloon freezes the other player for 3 seconds. More ice cannot extend that freeze. A spiky balloon stuns you, so avoid it. Easy has neither ice nor spikes. After 60 seconds the player with more points wins. In the last 10 seconds more and faster balloons come.

### Beach Volley (2 players)
Blue on the left, Pink on the right, a net in the middle. Bump the beach ball over the net with your hands or your head. If nobody touches the serve, nobody scores and the other player serves next. Otherwise, when the ball lands on your side, the other player gets a point. After a long rally a party ball joins in. The first to 7 points wins, or the one with more points after 90 seconds.

### Copy Cat (2 players)
Players take turns. The leader strikes a pose on the beat, then the other player has 4 seconds to copy it. A close copy gives more points, and a bold leader pose gives a bonus point. Each player leads 5 times; then the one with more points wins.

### Sprint Race (2 players)
A 100 m race side by side. Run on the spot: lift your knees, and the faster you step, the faster you run. Pumping your arms also works when the camera cannot see your legs. Jump over the hurdles; tripping on one slows you down. The first over the finish line wins.

### Rock Paper Scissors
Play against the robot of Robot Boxing. Sit close to the screen and hold one hand up near the camera. The game counts "Rock! Paper! Scissors! Shoot!". On "Shoot!", show your hand: a fist is rock, a flat open hand is paper, and two fingers in a V are scissors. Hold the hand still for a moment. Then the robot shows its hand, and the voice says who won and why ("Paper covers rock!"). The robot picks at random when the count starts, before it can see your hand, and it shows its pick only after your hand is in. A tie is thrown again. The first to win 3 throws wins the game (best of 5). Your score is the number of games you won against the robot in a row, and the game saves your best row.

If the camera sees no hand, the game says "Show me your hand!". If it sees a hand but no rock, paper or scissors, it says "Make a rock, paper or scissors!". The gesture model needs a big, clear hand, so this is a sit-close game. On Easy, the count is slow, the kid has 4 s to show the hand, and big pictures of the three hands with their names show at the bottom. The picture of the hand that the camera sees lights up. The numbers for each level are in `src/modes/rps/levels.ts`.

### Rock Paper Scissors Duel (2 players)
The same game for two kids who sit side by side: Blue on the left half of the screen, Pink on the right half. Each kid holds up one hand. A tick shows when a throw is in, and both throws show at the same time, so nobody can copy. The first to win 3 throws wins.

### Bowling Party (2 players)
Players take turns, 5 frames each. Step left or right to aim, then swing your arm back and forward, like a real bowling throw, to roll the ball. The ball goes when the arm starts to swing forward. A swing of about 30 degrees is enough. A faster and bigger swing rolls faster, measured against your own swing from the calibration. Waving or scratching does not throw. A gentle roll helps after 20 seconds of aiming in view. If the bowler leaves, aiming pauses. Tap Skip turn to give the remaining rolls of that frame zero pins, or come back to continue. Bumpers help in the first 2 frames and after a gutter ball. The higher score after 5 frames wins.

## Features

- **Body Tracking** - Uses MediaPipe pose detection to track your movement
- **Body Silhouette** - See yourself in the game with real-time body segmentation
- **Kid-Friendly** - Large collision zones, forgiving jump timing, fun celebrations
- **Offline Support** - Works as a PWA, install it on your device
- **No Data Collection** - Everything runs locally, camera feed never leaves your device. See [Privacy](#privacy)
- **Players, Stickers and a Daily Challenge** - Each player has a name, a color, best scores and a sticker book, saved only on the device
- **App Tour** - A short tour with a voice shows how to use the app. It opens on the first visit, and the ❓ Help button opens it again
- **Game Tutorials** - Each game has a tutorial of 2 to 4 short steps with a voice, a picture or a move of the coach figure. It opens at the first start of the game, and the ❓ button opens it again while the game looks for the players

## Privacy

The camera picture never leaves the device. The game finds the body in the picture in the browser and does not save or send a picture, a video or a sound. The game makes no requests to other sites: it serves every file itself, also the MediaPipe WASM and the models. It has no tracking, no analytics, no cookies and no accounts. Netlify hosts the website and serves its files, like any web host.

The headers in `netlify.toml` tell the browser to block requests to other sites. `npm run build` ends with a privacy check (`scripts/privacy-check.mjs`) that fails on a URL to another site, on a telemetry host, and when `@mediapipe/tasks-vision` is not pinned to one exact 0.10.x version. [PRIVACY.md](PRIVACY.md) lists every request of the game and the privacy rules for new features.

## Quick Start

```bash
# Clone the repository
git clone https://github.com/corkovicjovan/camera-game.git
cd camera-game

# Install dependencies
npm install

# Start development server
npm run dev
```

Open `http://localhost:5173` in your browser and allow camera access.

### Start Test

Run `npm test` for the unit tests: the settings store (`scripts/settings.test.mjs`), the screen stack of the Back navigation (`scripts/nav.test.mjs`, with a fake browser history), the menu filter with the badge values of every game (`scripts/menu.test.mjs`), and the wait before the hands can restart a round (`scripts/ready.test.mjs`). They take less than a second and need no browser.

Run `npm run smoke` before you open a pull request. It builds the app and loads it in headless Chrome with the sound off and a fresh profile. Then it reloads the page, as a returning visit. The test fails when the menu shows no game cards within 15 s, or when the page has an uncaught error or an unhandled promise rejection. No game starts, and the test takes a few seconds. If Chrome is not in `/Applications`, set `CHROME` to the path of the browser binary.

Run `npm run check:layout` after you change the cards that show before a game starts: the phone setup guide, the rotate card, the camera card and "How do you want to look?". It builds the app and opens these cards in headless Chrome with the sound off, in English and in Serbian, at seven screen sizes from 320x568 to 1920x1080. The check fails when a card is outside the screen, when the screen scrolls, when a title, button or note is outside its card, or when a button label wraps or is cut off. The setup guide is long, so on a phone held upright it can scroll. The check saves a screenshot of each card in `layout-shots/`. Set `OUT` for another folder, or `SIZES` (for example `SIZES=320x568,844x390`) to check only some sizes. It is not part of `npm test` or the build.

`npm run build` ends with a size budget check (`scripts/size-budget.mjs`, also `npm run size` after a build). The limits are in `scripts/size-budget.json`. The build fails when the entry JS or CSS that the menu waits for grows over its gzip limit, when another JS chunk does, when one picture is over its limit (a small menu card has a lower limit), or when the precache of the service worker grows over its limit. To raise a limit, change it in that file and say why in the pull request. After the size budget, the build runs the privacy check (`scripts/privacy-check.mjs`, also `npm run privacy`), see [PRIVACY.md](PRIVACY.md).

Run `npm run check:game -- <game id>` after `npm run build` to check that a game draws its world, for example `npm run check:game -- runner` for Metro Dash. The game id is the `data-mode` of its menu card, and you can give more than one id. The check starts each game in headless Chrome with the sound off and simulated players (`?sim=auto`). It looks at the lower middle of the game picture after 3 s of play, and again after 3 s of slow frames (about 20 frames a second, as on a hot laptop). The check fails when that area is one flat color, or when the page has an uncaught error. Before the round, the check makes sure that the tutorial of the game opens by itself, that the round does not start under it, and that Skip closes it. After the looks, the check waits up to 45 s of play for the main action of the game: arrows shot in Bow Hero, punches landed in Robot Boxing, great copies in Copy the Coach, a long jump of 2.5 m or more in Sports Day, and so on. Each game gives this count in `window.progress` (see `src/modes/progress.ts`). The check fails when the simulated players never do the main action, so a game whose main move the simulator cannot do is found. One game takes about 15 to 30 s. Set `SHOT` to a folder to save a screenshot of the tutorial, of each look and of the main action (`<id>-tutorial.png`, `<id>.png`, `<id>-slow.png` and `<id>-main.png`). Set `LOOK` to `camera`, `shadow` or `avatar` to play in that display mode.

## Controls

| Action | How to Do It |
|--------|-------------|
| Catch (Stars) | Reach with either hand or move your head or body under a star |
| Wipe (Window Wipe) | Move your hands and arms over the window, like with a sponge |
| Hide and peek (Peekaboo) | Cover your face with your hands, then open them |
| Make a face (Funny Faces) | Make the face that the voice asks for, and hold it for a moment |
| Show a thing (Show and Find) | Hold the thing that the voice asks for up to the camera. Skip: a hand on the arrow beside your head |
| Feed (Feed the Monster) | Hold a banana, an apple or an orange up to the mouth of the monster |
| Puff (Space Flap: Puff) | Puff your cheeks to fly up, keep them puffed to glide, lean to steer |
| Change lane (Metro Dash) | Step left or right. Arms only: lean to the side |
| Jump (Metro Dash) | Jump up, or raise both hands above your head |
| Duck (Metro Dash) | Squat down. Arms only: both hands down, or bend down |
| Punch (Robot Boxing) | Punch a glowing spot on the robot |
| Block / dodge (Robot Boxing) | Both gloves up in front of your face, or lean to the side |
| Draw and shoot (Bow Hero) | Hold one arm out as the bow, pull the other hand back to your cheek to draw, hold still, then snap it back or drop it to shoot |
| Chomp (Puppet Show) | Open your hand wide, then close the thumb on the fingers when a snack is in the puppet's mouth |
| Throw (Rock Paper Scissors) | On "Shoot!", show a fist (rock), a flat hand (paper) or a V with two fingers (scissors), and hold it still |
| Slice (Super Slice) | Swipe a hand fast through the fruit |
| Pop (Body Bop) | Touch a bubble with the body part that the game calls and the bubble shows |
| Swipe (Beat Blocks) | Swipe a blue block with the left hand and a pink block with the right hand, in the way of its arrow |
| Run, jump and throw (Sports Day) | Run on the spot, then jump up, or swing one arm up over your head fast |
| Play (Magic Playroom) | Move, shake, hold out a still hand, or pop bubbles; both hands up for a new scene |
| Save (Goalie) | Put a hand, your head or your body on the ring when the ball arrives |
| Fly (Space Flap) | Flap both arms down to fly up, hold them out to glide, lean or step to steer |
| Dance (Dance Party) | Copy the pose on the card when it reaches the ring |
| Dance and freeze (Freeze Dance) | Dance while the music plays; stand still as a statue when it stops |
| Do as Simon says (Simon Says) | Do the move and hold it; do not move when the call has no "Simon says" |
| Fit through (Shape Wall) | Make the shape on the card with your body before the wall arrives |
| Pop (Balloon Battle) | Touch a balloon on your side with a hand or your head |
| Hit the ball (Beach Volley) | Bump the ball over the net with a hand or your head |
| Lead / copy (Copy Cat) | Strike a pose when you lead; copy your friend's pose when you follow |
| Copy (Copy the Coach) | Copy the pose of the coach |
| Pop (Balloon Pop) | Touch a balloon with a hand or your head |
| Keep up (Keep It Up) | Bump the ball up with a hand or your head |
| Run (Sprint Race, Race the Clock) | Run on the spot with high knees, or pump your arms; jump over hurdles |
| Aim and roll (Bowling Party) | Step left or right to aim, then swing a straight arm back and forward to roll |
| Go back | Press the Back button in the top-left corner, the browser Back button or the Android back gesture, or press `Escape`. Each screen but the menu has the Back button |
| Leave a game | Press Back. During a round, the game stands still and asks "Leave the game?". Yes goes to the menu. No, or Back again, goes on with the game after 3-2-1. On the game-over panel, Back goes to the menu at once |
| Pause and quick settings | Tap the toy gear in the bottom bar, or press `P`. Without touch: raise one hand above your shoulder and hold it on the gear for 1.2 s. Back closes the quick settings, and the game goes on |
| Play again | Put both hands straight up over your head and hold them still for 1.5 s (after the wait of [Hands-Free Play](#hands-free-play)), or press `Enter` on the game-over panel |
| Press a button without touch | Raise one hand above your shoulder: a hand cursor shows. Hold it on a big button for 1.2 s |
| Debug mode | Press `D` to see collision boxes. The key works only in development (`npm run dev`) or with `?debug` in the URL |
| Sound on/off | Press `M`, or use the speaker button. The browser saves the choice |
| How to use the app | Tap ❓ Help in the bottom bar of the menu. The tour also opens by itself on the first visit (see [App Tour](#app-tour)) |
| How to play a game | While the game looks for the players, tap ❓ in the bottom bar, or hold the hand cursor on it. The tutorial also opens by itself at the first start of each game (see [Game Tutorials](#game-tutorials)) |
| Settings | Tap the ⚙️ Settings button on the menu (see [Settings](#settings)) |
| Voice coach on/off, volume | Use the Sound section of Settings |
| Camera, Shadow or Avatar look | Use the Look section of Settings, or the quick settings during a game |
| Robot costume (Avatar) | Use the Look section of Settings, with Avatar chosen |
| Change the player | Tap the player button (a colored dot and a name) in the bottom bar of the menu |
| Sticker book | Tap ⭐ Stickers in the bottom bar of the menu, or hold the hand cursor on ⭐ Stickers on the game-over panel or in the game list |
| Menu filter | Turn it on in the Games section of Settings. Tap "Show all" on the menu to turn it off |
| Daily challenge | Tap the challenge card on the menu to start its game |

## Playing on a Phone

Put the phone upright on a table or a shelf, at about waist height, and step two big steps back. Turn the phone sideways for games with more than one person and for games with wide arm moves: a phone in portrait shows only about 60 % of the width of the camera view. Before such a game, a phone in portrait shows a "Turn your phone sideways" card. The card asks for 2-player games, for games that friends can join (`maxPeople`), and for games whose `meta.ts` sets `wideArms` (Bow Hero, Beat Blocks, Body Bop, Dance Party, Balloon Pop, Copy the Coach, Super Slice, Space Flap and Keep It Up). The game starts when you turn the phone, or when you tap "Play upright". The rule is in `src/game/rotate.ts`.

- The screen stays on while a game runs (Screen Wake Lock API). On the menu, the phone can lock as usual.
- If the game goes to the background (a call, another app), it pauses. When you come back, it counts 3-2-1 again before play goes on.

### When a Kid Walks Away

- Nobody in view for 1.5 s: the round stands still in every game, with its clock, its music and everything that moves, and the game says "Come back!". When a kid is back, "Ready…" shows for a second, then "Go!", and the round goes on from the same place. Two games wait in their own way: Metro Dash slows down by itself, and in Toy Hero a grown-up can tap the toy with nobody in view.
- One of two kids away in Balloon Battle, Beach Volley or Sprint Race: the clock and the score run only while the camera sees both kids (a gap of half a second is fine). In Balloon Battle and Beach Volley the other kid pops and hits on for fun; in Sprint Race nobody moves on. The game calls only the missing kid ("▲ Pink: Come back!"). When both are there for a moment, "Ready… Go!" starts them together: new balloons, a new serve, or a run from rest at the same meters. Copy Cat and Bowling Party wait for the kid whose turn it is.
- Rock Paper Scissors Duel starts when the camera sees a hand on each side.
- Everybody gone during 3-2-1: no "Go!". The game waits, and counts again when a kid is back.
- A pause costs nothing. All games read one clock (`playClock` in `src/game/playClock.ts`), which stands still in every pause, so a freeze, a Simon move and a power-up keep the time they had left. The music goes on from the place where it stopped, on the beat of Dance Party and Beat Blocks. The first pose after a stop is only a new starting point (`Seen` in `src/game/playClock.ts`): no step, jump or cut comes from it, and a move that the kid holds, a drawn arrow and the lane stay.
- The first time a game starts, a card says why the game needs the camera. Then the browser asks for the permission. The camera picture stays on the device.
- If the camera is blocked, the panel shows the steps to allow it again for iPhone, Android or a computer, and a "Try again" button.
- If the camera does not start after 10 seconds, the panel shows "Try again". While the camera starts, the Back button is always there.
- The buttons stay out of the notch and the home bar. The game does not vibrate, because the phone stands on a table or a stand.
- The first start on a phone shows a short "Set up your phone" guide. The menu button "📱 How to set up the phone" shows it again.
- The shared model code (the MediaPipe WASM, about 3 MB compressed) starts to download at the first tap or key press, not with the menu. This keeps the first menu fast on a slow network, and a visit that only looks does not download it. The menu shows the progress. The models of a game load when a game is picked, with what that game needs: the pose model (6 MB) only for games that find people, the hand model only for hand games, and so on. Each model is built once for its first game and stays for the visit. If a model still downloads, the start screen shows a progress bar.
- On Android, a tap on a game opens the game in fullscreen, and a game that asks to turn the phone also turns the screen sideways. iPhone Safari has no fullscreen for web pages. Add the game to the home screen (Share, then Add to Home Screen) to play without the browser bars.
- If you turn the phone while the game looks for the players, the camera starts again with the new shape. During play, the camera does not change.

## Settings

The bottom bar of the menu has the ⚙️ Settings and ❓ Help buttons on the left, and the player button and ⭐ Stickers on the right. On a phone, Help and Stickers show only their icon, and on a narrow phone Settings does too. The bar is see-through, so the stage shows through it. The Settings screen has seven sections, each with a picture or an icon. Each choice applies at once, and the browser saves it.

- Language / Jezik: English or Srpski for the text on the screen and the voice coach (see [On-screen Text](#on-screen-text)).
- Look: Camera, Shadow or Avatar, each with a preview picture. With Avatar chosen, the robot costumes show below. With Camera chosen, "Paint my shirt" and "Team shirts" show below (see [Paint My Shirt](#paint-my-shirt)).
- Sound: sound on or off, the music volume, the voice coach on or off, and the voice volume. A press on a volume button plays a short bit of music or a voice line at the new volume.
- Camera: the front or the back camera, the mirror, Lite and Room setup. The camera choice shows only on a device with two cameras. Some browsers list one camera only until the camera started once.
- Games: the difficulty (Easy, Normal, Hard, see [Difficulty](#difficulty)), the menu filter and, on a laptop or a desktop, Party mode (see [Party Mode](#party-mode)). The filter is off by default, and then the menu shows all games. When a parent turns it on, they pick the age of the kids (3+, 5+ or 7+) and 1 or 2 players. The menu then shows only the games for that age or younger that take that many players. A game for 1–2 players fits both. "Show all" on the menu turns the filter off and keeps the age and the players for the next time.
- Play your way: "I play sitting down", "Calm effects", "Bigger text" and the "For parents" screen (see [Play Your Way](#play-your-way)).
- Players: the player switch.

Mirror on (the default) shows the picture like a mirror: you step right, and you move right on the screen. Mirror off shows the room as the camera sees it, for example with the back camera. With mirror off, the camera picture is turned before the models read it, so the game still hits the body where the screen shows it.

The camera choices apply from the next camera start. The camera is off on the menu, so they apply to the next game or Room setup. The choices of the Settings screen without their own store are in `src/game/settings.ts`, in the browser key `camera-game-settings`.

During a game, the toy gear in the bottom bar opens the quick settings: the look (Camera, Shadow, Avatar), sound on or off, Go on, More games and Menu. The game stands still while the panel shows. A tap opens it. Without touch, raise one hand above your shoulder, with the other hand down, and hold it on the gear for 1.2 s. The gear fills while you hold. Two raised hands never open it, and the gear sits in the bottom bar, away from the play area. In Puppet Show the hands are the puppets, so there only a tap opens it.

## Play Your Way

The section "Play your way" of Settings helps more kids play. The code is in `src/game/access.ts` and `src/game/seated.ts`. The three switches are off by default, and the browser saves them with the other settings.

- I play sitting down: for kids in a wheelchair and kids who must sit. The games then need only the head, the arms and the hands. See [Seated Play](#seated-play).
- Calm effects: for kids who are sensitive to motion or flashes. The screen does not shake, flashes have a quarter of their strength (`flashAlpha`), confetti and bursts have fewer particles (`particles`), and nothing on the menu moves by itself (the CSS class `calm`). Some games also skip their own fast camera moves. When the device asks for less motion (`prefers-reduced-motion`), calm effects are always on. With or without calm effects, nothing flashes more than 3 times a second.
- Bigger text: the text of the menu, the panels and Settings is 25 % bigger (the CSS variable `--text`), and so is the HUD of each game (`textScale`, included in `hudScale`).
- For parents: a short screen, in English and Serbian, on what the game does with the camera and the data (`src/game/ParentsScreen.ts`). The camera picture stays on the device, the game records and sends nothing, it has no ads, no accounts, no analytics and no cookies, and the code is open source. Each line states only what the code does. When the code changes, change the line.

Color-blind players: each player has a color and a shape (`src/renderer/playerMarks.ts`): Blue circle, Pink triangle, Green square, Orange diamond. A game that tells players apart by color also draws the shape, for example on the balloons of Balloon Battle and on the blocks of Beat Blocks. `npm test` makes sure that the four player colors stay apart for protanopia and deuteranopia (`scripts/colors.test.mjs`).

### Seated Play

Each game says in its `meta.ts` how it plays from a chair (`seated`):

- `'chair'`: the game needs only the upper body. It plays the same from a chair.
- `'adapted'`: the game is made for standing. With "I play sitting down" on, the menu shows a 🧍 "Needs standing" badge on it, and the game swaps each move of the legs for a move of the upper body. The game reads the switch in `reset()` from `ModeContext.seated`.

With the switch on, the find hint, the "nobody" hint, the edge hints and the calibration say "sit" and "move" instead of "stand" and "step". The edge hints judge the distance as for an arms game, so a seated kid does not need to show the feet. A tutorial step about steps, jumps or the legs has a `seated` variant with its own text and voice line. `npm test` makes sure that no seated tutorial step asks to step, jump, squat or use the legs.

| Game | Seated | What changes when seated |
|------|--------|--------------------------|
| Catch the Stars, Star Rush | adapted | The catcher follows a lean of the shoulders, with extra gain: a lean of about 0.6 torso lengths reaches an edge. |
| Window Wipe | chair | Nothing. The auto-reveal helps a kid who cannot reach the corners. |
| Peekaboo | chair | Nothing. |
| Funny Faces | chair | Nothing. The game reads the face only. |
| Show and Find, Feed the Monster | chair | Nothing. The kid holds the thing up with the arms. |
| Magic Playroom | chair | Nothing. The hands can make every effect. |
| Metro Dash | adapted | Arms mode for the whole round: lean to change lanes, both hands up to jump, both hands down to duck. The hints and missions say "Hands up!" and "Hands down!". |
| Robot Boxing | chair | Nothing. Block or lean away with the upper body. |
| Bow Hero | chair | Nothing. |
| Puppet Show | chair | Nothing. |
| Rock Paper Scissors, Rock Paper Scissors Duel | chair | Nothing. |
| Super Slice | chair | Nothing. |
| Beat Blocks | chair | Nothing. When the camera does not see the hips, the body size comes from the shoulders. |
| Body Bop | adapted | Only hand, head and elbow bubbles, nearer to the body. Knees and feet never count. |
| Goalie | adapted | No step, jump or deep bend: every ball is within arm reach. Low balls come to the lap. |
| Space Flap | chair | The lean steers with more gain, so a small lean from a chair reaches the edge. |
| Space Flap: Puff | chair | The lean steers with more gain, as in Space Flap. The face flies the bird, so a kid who cannot move the arms can play. |
| Solo Bowling, Bowling Party | adapted | Aim with a lean of the shoulders. A smaller and slower arm swing from the lap rolls the ball. |
| Sports Day | adapted | Run by pumping the arms. In the long jump, both hands up in the yellow zone. The javelin is the same. The voice says "Pump your arms" and "Hands up!". |
| Dance Party | adapted | A routine of arm moves only (no squat, flamingo, rocket or star jump). Only the arms count. |
| Freeze Dance | chair | Nothing. Moving arms count as dancing, and sitting still counts as frozen. |
| Simon Says | adapted | Only the moves of the upper body: hands up, hands on your head, the plane and the V. |
| Shape Wall | adapted | No Star, Flamingo or Frog walls. Only the arms count, and no tip asks for the legs. |
| Balloon Pop, Balloon Battle | chair | The balloons rise within arm reach of each kid. |
| Keep It Up, Beach Volley | chair | Each ball comes down within the reach of the kid who plays it. |
| Copy the Coach, Copy Cat | adapted | Only the arms count. The coach picks poses whose arms differ, never leg poses. |
| Race the Clock, Sprint Race | adapted | Run by pumping the arms. The knees do not count. Both hands up over the head is a jump. |

`npm run check:game` plays a game with the switches on when `SEATED=1`, `CALM=1` or `BIG=1` is set.

## Hands-Free Play

The ❓ Help tour of the menu shows these moves with the coach figure (see [App Tour](#app-tour)).

The player stands 2 to 3 m from the screen, so the game-over panel and the pause panel work without touch.

- Hands up: put both hands straight up over your head on the game-over panel and hold them still. The Play again button fills, and after 1.5 s the next round starts. If the hands move a lot (a flap or a wave), or go out wide to the sides, the fill starts again. So arms that flap at the sides do not start a round. On the pause panel, hands up goes on with the game.
- Wait after a round: when the game-over panel opens, the hands press nothing for 2.5 s. Then they press nothing until they were down (below the shoulders) for 0.7 s without a break. So a child who still flaps or cheers does not start the next round at once. A small ring before "Hands up to play again" fills in yellow during the wait, pulses while the hands must go down, and turns green when the hands can play. A tap or `Enter` works at once. The code is in `src/game/readyGate.ts`.
- Hand cursor: raise one hand above your shoulder. A cursor with a hand shows on the screen. Move the hand in the space above your shoulders: a hand at shoulder height points at the bottom of the screen, a hand high up points at the top. Hold the cursor on a big button for 1.2 s. The ring on the cursor fills, a soft tick sounds, and the button is pressed.
- More games: on the game-over panel and the pause panel, "More games" opens a short list of the 4 games played last. Hold the cursor on a game to start it. "All games" opens the full menu. On the full menu, the camera is off.
- Sticker book: on the game-over panel and in the short game list, hold the cursor on "⭐ Stickers". To close the book, hold the cursor on "Close", or put both hands up for 1.5 s. The panel from before comes back.
- Display mode: while the game looks for the players, and on the game-over panel, big buttons at the bottom of the screen switch between Camera, Shadow and Avatar. They stand on the bottom bar, so they do not cover the score and the other numbers that each game shows at the top. On the pause panel (the quick settings), the same three looks are big picture buttons. Hold the cursor on one, or tap it. The view changes at once, and the voice says the mode.
- Game tutorial: while the game looks for the players, hold the cursor on ❓ in the bottom bar. The tutorial of the game opens. Hold the cursor on Skip to close it.
- Back: on the quick settings, the game-over panel, the short game list, the sticker book and the "Leave the game?" question, hold the cursor on Back in the top-left corner. While the game looks for the players, the cursor does not press Back, so a kid who walks into the picture with a raised hand stays in the game. On "Leave the game?", both hands up means No.
- Thumbs up: in games that use hands (Puppet Show, Rock Paper Scissors), hold a thumbs up for 0.5 s. On the game-over panel, it presses Play again. On "Leave the game?", it means Yes. The button fills while you hold. The hint and the voice say "Thumbs up to play again" in these games. The hand cursor and hands up still work. The other games do not load the hand model, so there a thumbs up does nothing. The hold time is `THUMB_UP_MS` in `src/pose/gestures.ts`.

While the game looks for the players, it shows the game scene and a dashed body outline for each player. Each kid gets one outline of their own. In a game that friends can join, there is one outline per kid and an empty one for a friend. Such a game starts when no new kid came for 2 s, and at most 6 s after the first kid was there and the how-to line and the tutorial were over (`src/game/friends.ts`). A small figure in the background, with a torso under 45 % of the biggest one, does not make the wait longer. Known limit: a person in the background can still take a free place. The whole camera picture does not show here. In Camera mode, a player shows as the cut-out as soon as the camera finds them. The head, the hands and the feet of an outline turn green when the camera sees them. When the camera sees nobody for 2.5 s, the hint says "I can’t see you yet. Stand in front of the camera."

## Voice Coach

A voice reads the how-to line of a game when it starts, says the "come back" hints and the first of the edge hints of [Edge Hints](#edge-hints), counts 3-2-1, says "Go!" and reads the game-over line. Freeze Dance also says "Dance!", "Freeze!" and who moved. Kids who cannot read yet get the same help as the text hints.

Each line is a recorded MP3 file, so the voice sounds the same on every device. The English files are in `public/voice/en/`, and the Serbian files are in `public/voice/sr/`. The voice speaks the language of the screen: on a Serbian screen it plays the Serbian recording of the line. If a line has no Serbian recording, the game plays the English one. The game loads a file the first time it needs it (about 10 to 20 kB). Some lines have two or three recordings with different words, for example "Great try!", "Nice try!" and "So close! Great try!". The game plays one of them at random, but not the one it played last time. The service worker keeps each file after it played once, so the line also plays offline. On an English screen, if a line has no recording, or a file does not load (for example offline before the line played once), the game uses the speech synthesis of the browser for that line. It uses only an English voice of the device. A network voice would send the text to a server, so without a device voice the line is not spoken. On a Serbian screen, the game never uses the speech synthesis: such a line is not spoken.

The coach voices are synthetic. Text-to-speech models made them on a developer computer: [ZONOS3-Mini](https://huggingface.co/Zyphra/ZONOS3-Mini) for English (the voice Savannah) and [StyleTTS2-76M Serbian](https://huggingface.co/adlinga/styletts2-76m-serbian) for Serbian (the voice dragana). No person recorded these lines. `VOICE-CREDITS.md` names the models, their licenses and the credit of the Serbian voice dataset.

The voice says one line at a time: a new line waits until the line before it ends, and only the newest waiting line is kept. The music plays quieter while the voice speaks. The voice is silent while the sound is muted. The Sound section of Settings turns it off and sets its volume, and the browser saves these choices. When the voice is on, the first countdown of a game waits until the how-to line ends.

The first tap on a game card turns on the sound. iPhones and iPads play sound only after a tap. On an iPhone, the game sound also plays when the ringer switch is on silent (Safari 16.4 and newer).

A game speaks its own hints through `voice.say(text)` in its `ModeContext` (see `src/audio/Voice.ts`). The voice finds the recording by this text.

### Add or Change a Voice Line

All spoken lines are in `scripts/voice/lines.tsv`, one row per recording. The columns are separated by a tab:

| Column | Meaning |
|--------|---------|
| `id` | Stable name of the recording, for example `over.great_try.2`. Do not reuse an old id. |
| `key` | The text that the game passes to `voice.say()`. Case and an end `.`, `!` or `?` do not count. `{n}` matches any number. |
| `text` | What the English voice says. If this column is empty, the voice says the key. |
| `emotion` | How the line sounds: `happy`, `excited`, `surprised`, `calm`, `gentle`, `encouraging` or `neutral`. `EMOTIONS` at the top of `scripts/voice/generate.py` gives the controls of each emotion. |
| `take` | Optional. A whole number. Raise it to make the line again with another seed when a recording sounds wrong. |

Rows with the same key are variants of one line. The game also plays a text of several sentences ("Game over. Great try!") as one recording per part.

`scripts/voice/lines.sr.tsv` has the Serbian text of each row, under the same id: the columns `id`, `text` and `take`. The Serbian text follows the Serbian screen text of the line. Write numbers as words, and write English names as they sound in Serbian ("Bit bloks" for Beat Blocks).

You record the files once on your computer. The build and the browser never run the models. You need an Apple Silicon Mac, `uv`, git and ffmpeg (`brew install uv ffmpeg`).

1. Set up the models once: `scripts/voice/setup.sh all`. It puts the models and their Python environments in `~/.cache/camera-game-voice-pilot` (set `VOICE_CACHE` for another folder). It downloads about 4 GB.
2. Add or change a row in `scripts/voice/lines.tsv`, and its Serbian row in `scripts/voice/lines.sr.tsv`.
3. Run `npm run voice -- en` and `npm run voice -- sr`. Each run records only the new and changed rows of its language, one model at a time. It deletes the files that no row uses, and it writes the manifest of the language: `src/audio/voiceLines.generated.ts` (English) or `src/audio/voiceLines.sr.generated.ts` (Serbian). The English run starts the ZONOS3 server on `127.0.0.1:1919` and stops it at the end. Each row has a fixed seed. When a take ends on its last sample (the speech was cut), has a silence over 1.5 s, is almost silent or is much longer than its text, the script makes it again with the next seed. It lists these rows at the end.
4. Optional: run `python3 scripts/voice/listen.py en` (or `sr`). Whisper transcribes the files and lists the lines that it hears with other words. Listen to each one. If it sounds wrong, raise its `take` and run step 3 again.
5. Run `npm run voice:check`. It makes sure that every row has its English and its Serbian file, made from the current text and settings. It decodes each file and fails when the file does not end in silence, has a silence over 1.5 s inside, or has a peak outside 0.8 to 1.0. It also reads the code (`scripts/voice/spoken.mjs`) and finds every text that a `voice.say()` call can say, including the title, how-to, find hint, headline and cheer of each game. The check fails for each such text that has no recording, and it names the text and the file. It also fails when it cannot work out the text of a call. Then write the text as a string, a `const`, or a list or object of strings in the code.
6. Commit `scripts/voice/lines.tsv`, `scripts/voice/lines.sr.tsv`, `public/voice/` and the two manifests.

To change a voice for all lines, edit `ENGLISH`, `EMOTIONS` or `SERBIAN` at the top of `scripts/voice/generate.py`, then run `npm run voice -- en` or `sr` again. To hear a change before you make it, record a few lines to another folder: `npm run voice -- en --ids count.go,over.great_try --out /tmp/try`.

The English voice is Savannah, a default voice of ZONOS3-Mini, in reference mode (the model reads the codes of her reference clip before the text) with the quantized edit backbone `backbone-ptq-edit.gguf` and LACI, the alignment guard of the model against run-on speech. The Serbian voice is the preset `dragana` of StyleTTS2-76M Serbian. It has no emotion control, so the `emotion` column applies to English only.

## Music

The menu and most games play recorded music loops from `public/music/`. All files are CC0 or public domain. `MUSIC-CREDITS.md` names the title, the author, the source, the license and the changes of each file. Settings shows a short credits line with a link to that file.

`src/audio/music.ts` maps the menu and each game to a loop by its mood: menu, calm, upbeat, dance, sports, final round, space and underwater. After a good round, a short win jingle plays and then the win loop. Dance Party, Freeze Dance and Beat Blocks keep the music that `src/audio/AudioManager.ts` makes in code, because their moves follow its beat.

The files load only when they are needed. The menu loop loads after the first tap, because browsers play sound only after a tap. The loop of a game, the win loop and the win jingles load when the game starts. Until a file is ready, and when it cannot load, the music made in code plays. The service worker keeps each file after it played once (the `music` runtime cache), so it also plays offline. The music is not in the precache, so an update does not download it again. The music volume and the mute of Settings apply to the files, and the music plays quieter while the voice speaks.

Each loop is an MP3 file, mono, 44.1 kHz, 64 kbit/s, at -16 LUFS. MP3 plays in every browser that the game supports, also in old iOS Safari. Mono keeps the files small and halves the memory of a decoded loop. A file holds a quarter second of the loop end before the loop and a quarter second of the loop start after it. The game loops between these two points with Web Audio, so the loop has no gap, also in a browser that keeps the silence that an MP3 encoder adds at the start.

### Change the Music

1. Download the source files into one folder. Do not add them to the repo.
2. Add or change an entry in `scripts/music/tracks.mjs`: the source file and its SHA-256, the title, the author, the license, the source link, and the loop points. The comments at the top of the file say how to find loop points that have no click.
3. Run `MUSIC_SOURCES=/path/to/the/folder npm run music`. The script needs ffmpeg. It writes the files to `public/music/` with a hash in each name, and it writes `src/audio/musicFiles.generated.ts` and `MUSIC-CREDITS.md`. It prints a table with the length, the size, the bitrate and the loudness of each file.
4. To give a game another loop, change its line in `src/audio/music.ts`.
5. Run `npm run music:check`. It fails when a file in `public/music/` has no row in `MUSIC-CREDITS.md`, when a license is not CC0, public domain or CC BY 4.0, when a game has no line in `src/audio/music.ts`, when a file is over 700 KB, or when all music together is over 5 MB. `npm run build` runs it first, so a file without a credit stops the deploy.
6. Commit `scripts/music/tracks.mjs`, `public/music/`, `src/audio/musicFiles.generated.ts` and `MUSIC-CREDITS.md`.

## On-screen Text

All text on the screen is in English and in Serbian (Latin script). The player picks the language in Settings, under "Language / Jezik". The first time, the game uses Serbian when the first language of the browser is `sr`, `hr`, `bs` or `sh`, and English for any other. The browser saves the choice in the key `camera-game-lang`. A new choice changes the text at once, without a reload. The voice coach speaks the language of the screen (see [Voice Coach](#voice-coach)).

The text is in tables of keys, never in the code:

- `src/i18n/en.ts` and `src/i18n/sr.ts`: the menu, Settings, the panels and the words that all games share (player names, "Game over", "It’s a tie!").
- `src/modes/<id>/text.ts`: the text of one game, an `en` and an `sr` table. This text loads with the code of the game.
- `src/i18n/modes.ts`: the Serbian title, how-to and find hint of each game. The English text is in the `meta.ts` of the game, because the voice reads it from there.

`t(key, params)` gives the text in the language of the screen. The shell uses `t` from `src/i18n`. A game uses the `t` from its own `text.ts`, which also knows the shared keys.

### Add a Text

1. Add a key with its English text to the English table: `'hud.level': 'Level {n}'`. `{n}` is a param. For a word that changes with a number, use a plural: `{ one: '{n} star', other: '{n} stars' }`.
2. Add the same key with its Serbian text to the Serbian table. A Serbian plural has three forms: `one` (1, 21, 31), `few` (2 to 4, 22 to 24) and `other` (0, 5 to 20, 25): `{ one: '{n} zvezda', few: '{n} zvezde', other: '{n} zvezda' }`. Use short, friendly words for kids. Serbian past tense has a male and a female form, so use the present tense, a command or a noun ("Bravo!", not "Uspeo si!").
3. In the code, call `t('hud.level', { n: level })` at the moment the text shows. Do not call `t` when a module loads: the language can change later. A table of labels holds keys, not text. A number with decimals goes through `formatNumber(value, digits)`, which writes "38,4" in Serbian.
4. A text that the voice also says stays in English in the `voice.say()` call. The screen shows the `t` text. The headline and cheer of a round result have both: `headline: { say: 'Time’s up!', text: t('result.timesUp') }`.
5. Run `npm test`. TypeScript and `scripts/i18n.test.mjs` fail when a key is missing in one language. The test also runs `scripts/i18n-leftovers.mjs`, which lists each English text in `src/` that is outside the tables. Text for developers only (a debug overlay) gets the comment `// i18n-ignore` on its line or the line above.

## Display Modes

The first time a game starts, a card asks "How do you want to look?" with a big button per mode: "See me" (Camera), Shadow and Avatar. The Look section of Settings, and the quick settings during a game, set how the games show the players. **Camera** (the default) shows the player cut out of the camera picture, over the game scene. The whole camera picture (the room) shows only in the room setup, so you can see the room and frame it. **Shadow** shows each player as a filled, colored silhouette, and no camera picture shows anywhere: not in the games, not behind Puppet Show and not in the room setup. The camera still watches your moves in all modes. The browser saves the choice, and `?display=shadow` picks a mode for one page load. Games draw the players with `drawPlayer` from `src/renderer/player.ts`, so a new mode is one entry in that file.

In **Camera** and **Shadow**, the scene lights the top of the thin glow, not the player's skin or hair. When both ankles are visible, a soft shadow remembers each player's standing height. It stays on the floor and gets smaller and lighter when the player jumps. Metro Dash draws a shadow on the track even in Arms mode so the player can judge jumps without seeing their feet.

In Balloon Battle, Beach Volley, Sprint Race, Goalie and Bowling Party, a hand can reach across the middle without changing player color or ending up in the other lane. With two MediaPipe masks, the renderer matches each mask to the game's player by tracker ID. In Balloon Battle and Beach Volley the glow follows the same side changes as the hand rings. A brief miss keeps the IDs with the last picture. The player shapes still tell the kids apart without color. Without both masks (including Lite, Avatar and the stick-figure simulator), the games keep their old cut between the players. A real camera can still lose a hand hidden behind another player.

**Avatar** shows each player as a robot that copies the moves. No camera picture shows anywhere, as in Shadow mode. The robot is a 2D rig: the robot parts in `public/art/avatars/robot/` turn at the shoulders, elbows, wrists, hips, knees and ankles of the player, and the head follows the nose and the ears. The joints sit on the pose points of the player, so the robot has the size and the place of the player, and the games hit the robot where they hit the player. The motion is smoothed. A part that the camera does not see goes to a calm idle pose after 0.3 s, for example the legs in close play. In 2-player games, each robot has a halo in the player color (Blue, Pink). Avatar mode does not need the silhouettes of the players, so the pose model does not make them. This saves the mask work on every camera frame, which helps most on phones. In Avatar mode, the Look section of Settings puts a costume on the robot: a cape, cat ears, a crown or a space helmet. The browser saves the costume with the display mode in `camera-game-display`, and `?costume=crown` picks one for one page load. The rig is in `src/renderer/avatar.ts`.

### Paint My Shirt

Two switches of the Camera look in Settings, both off by default:

- **Paint my shirt** paints the clothes of the kids in every game: plain, stars, stripes or a rainbow, in red, yellow, green, blue, purple or pink (the rainbow has its own colors). Skin, face and hair keep the camera picture.
- **Team shirts** paints the clothes of each kid in their player color, Blue or Pink, in Balloon Battle and Beach Volley (`teamShirts` in their `meta.ts`). There the kids see their team at a glance, also when they cross. A team color wins over "Paint my shirt".

The MediaPipe Image Segmenter with the Selfie Multiclass model finds the clothes (see [Tracking Performance](#tracking-performance)). It gives one mask for the whole picture, with six classes: background, hair, body skin, face skin, clothes and others. The pose masks of the same model run split the clothes per person (`splitClothes` in `src/segmentation/clothesSplit.ts`), and the middle of each person's clothes finds their tracker id and so their player color (`ownerIds`). Every frame paints the last clothes on the new cut-out, with 70 % paint, so the folds and the light still show, and only inside the body (`src/segmentation/ClothesPainter.ts`). The paint is a few frames old, so in a fast move it lags behind the shirt a little.

The paint needs the masks of the full profile: with Lite on, or in Shadow and Avatar mode, the model does not load or run. The masks stay in memory only (PRIVACY.md).

## Calibration

Bow Hero, Solo Bowling and Bowling Party read the body sizes of each player. Before the first round, a short calibration runs. A card at the top of the screen shows a stick figure, the step and a bar that fills while you hold the move. The voice coach says each step.

1. Arms out like a T: the arm length, the "level" arm of the player, and the body shape.
2. Reach up high (Bow Hero): a second arm length, with no arm turned toward the camera.
3. Swing one arm forward and back (bowling): the widest swing and the hanging arm.

The game keeps the sizes for this browser session. When the same player starts a game again, the game knows the player by body shape (torso and head size against the shoulder width). It shows "Welcome back!" and runs only the steps that the new game needs. "New player" on that card measures again. "Skip" uses average sizes. A step that nobody does in 20 seconds keeps the average sizes. "Play again" uses the same sizes and does not calibrate. The player profiles use the same body shape to pick the player (see [Players](#players)).

Bow Hero uses the arm length and the level arm for the aim and the full draw. The bowling games use the swing size: a small swing of a small kid rolls as hard as a big swing of an adult. The code is in `src/pose/calibration.ts` (the measures) and `src/game/CalibrationWizard.ts` (the card). A game asks for steps with `calibration` in its `ModeInfo` (`meta.ts`) and gets the result in `calibrated(bodies)`.

## Difficulty

Three buttons in the Games section of Settings set the difficulty: 👶 **Easy**, 🧒 **Normal** and 🧑 **Hard**. Before, these were the age presets Little, Big kid and Grown-up. Normal is the default, and it plays the games as they were before the difficulty choice. Easy makes the games slower and the targets bigger. It gives more time, and it removes the ways to fail where the game allows. Hard makes the games faster and harder. The difficulty does not change which games the menu shows. Each game reads the difficulty from `ModeContext.level` (`0`, `1` or `2`) at the start of each round. The numbers of each game are in one table, `src/modes/<game>/levels.ts`. Magic Playroom has no score and nothing to fail, so it plays the same at every difficulty. The browser saves the choice, and `?level=0` picks a difficulty for one page load. Each difficulty keeps its own best score, so a small kid does not play against the best score of a parent. The saved keys still use the old names (`little`, `grownup`), so the scores from before the rename stay.

## Players

The player button on the menu shows who plays: a colored dot and a name. Tap it to open "Who is playing?". Tap a player to change to that player. A grown-up adds a player with "+ New player", types a name and picks a color. The ✏️ button changes the name or the color, or removes the player and the scores of that player. The first player has no name until someone types one, and the screen calls it "Player". Each player has their own best scores, stickers and daily challenges. The 2-player games save the scores and the stickers for the player who is chosen on the menu.

The camera knows a player again by body shape. A 1-player game looks at the player for about one second before the countdown. It measures the torso length and the head width against the shoulder width (`bodyShape` in `src/pose/calibration.ts`). The first time a player plays, the chosen player learns this shape. Later, the game compares the shape with the shapes of all players (`matchProfile`). If the shape fits another player, that player plays now. Then a banner says "Welcome back, Mia!", and the voice welcomes the player before the countdown. If the shape fits two players, the chosen player wins. Kids with a similar build can get mixed up. Then change the player on the menu, or use "Learn the body shape again" in the ✏️ form.

The voice can say only recorded names: Mia, Emma, Olivia, Ava, Sofia, Lily, Ella, Zoe, Anna, Lena, Sara, Nina, Mila, Luna, Eva, Noah, Liam, Leo, Luka, Max, Sam, Ben, Tom, Jack, Oliver, Lucas, Adam, Alex, David, Marko, Mom, Mum, Mama, Dad, Papa, Grandma and Grandpa. The name field suggests these names. For any other name, the voice says "Welcome back!" and the banner shows the name. The game never sends a typed name to the speech synthesis of the browser. To add a name, add it to `WELCOME_LINES` in `src/game/profiles.ts` and a `profile.welcome.<name>` row to `scripts/voice/lines.tsv` and `lines.sr.tsv`, then run `npm run voice -- en` and `npm run voice -- sr`.

The game saves no picture and no camera image. A player profile holds the name, the color and two numbers for the body shape. All of it stays in `localStorage` on the device. The best scores of the first player stay under the old key `camera-game-stats`, so the scores from before the profiles stay. The code is in `src/game/profiles.ts` and `src/game/ProfilePanel.ts`.

### Sticker Book

Each game gives a sticker for its stars: bronze for 1 star, silver for 2 and gold for 3. The stars come from the thresholds of each game, the same stars as on the game-over panel. The sticker book keeps the best sticker of each game, one for each player and each difficulty. Catch the Stars has no end, so it gives its stars from the score when you press Back: 10, 25 and 45 points for Normal, 8, 20 and 35 for Easy, and 15, 35 and 60 for Hard. Magic Playroom has no score, and the book shows it as free play. A new or better sticker shows on the game-over panel, and the voice says "New sticker!".

The book shows all games with the best sticker at the current difficulty, and the number of stars of the player. Open it with ⭐ Stickers in the bottom bar of the menu, on the game-over panel or in the short game list. The code is in `src/game/stickers.ts`.

### Daily Challenge

A card on the menu shows one game and one target for the day, for example "Catch 40 stars" or "Get a strike in bowling". The game picks the challenge from the date on the device, so it needs no server. The days go through the list of challenges in a fixed order, and two days in a row never have the same game. The target depends on the age preset. Tap the card to start the game. When a round meets the target, the game-over panel shows "Daily challenge done!", the voice says so, and the player gets a gold sticker in the book. Each player can do the challenge once a day. The list is in `src/game/daily.ts`.

## Play Without a Camera

Add `?sim` to the address, for example `http://localhost:5173/?sim`. Stick figures play instead of people, and no models load. Use it to try changes quickly.

| Player | Move | Jump | Squat | Hands |
|--------|------|------|-------|-------|
| 1 | ← → | ↑ | ↓ (hold) | Mouse moves the right hand. Hold Shift to move the left hand. |
| 2 | J L | I | K (hold) | – |

Players 3 and 4 have no keys. Games that look for more than 2 people (Freeze Dance, Simon Says) also get players 3 and 4. They stand outside the picture, and Freeze Dance ignores people outside the picture.

With `?sim=auto`, the stick figures move by themselves. In the browser console, `sim.people[0]` holds player 1; change its fields to set a pose.

Some games need a main move that the usual sway and wave do not make. With `?sim=auto`, the stick figures make it in these games (`MOVES` in `src/vision/SimVision.ts`):

| Game | Move of the stick figure |
|------|--------------------------|
| Bow Hero | Holds the left arm out as the bow, nocks with the right hand, pulls it back to the cheek, holds still and drops it to shoot. |
| Robot Boxing | Punches the face and the body of the robot, left and right in turn. The glove comes toward the camera (`leftPush`, `rightPush`). |
| Solo Bowling, Bowling Party | On its turn, swings the right arm back and then forward through the bottom. |
| Freeze Dance | Dances, and holds still while the music stops. |
| Copy the Coach, Copy Cat | Takes the frozen pose of the coach or the leader on its turn to copy (`pose`). |
| Sports Day | Runs on the spot with the knees up (`leftKnee`, `rightKnee`), then jumps or throws in the last meters before the line. |
| Toy Hero | Holds the right hand up high and still. The simulator "cuts" a brown plush bear head at the point above the hand. A click on the screen works as the tap of a grown-up. |

Games that use hands (Puppet Show) get two simulated hands. The mouse moves hand 1; hold the mouse button or Space to close its mouth. W A S D move hand 2; hold Q to close its mouth. In the console, `sim.hands[i]` holds hand i: `x` and `y` (0-1), `open` (0 closed to 1 wide open), `tilt` (radians), `palm: true` for a palm facing the camera, and `side: 'Left'` or `'Right'`. Add a hand with `sim.hands.push({ x: 0.3, y: 0.3, open: 1, tilt: 0 })`. Hold 1, 2, 3 or 4 to give hand 1 a fist, an open palm, a V (Victory) or a thumbs up, as the gesture model names them. In the console, `sim.hands[i].gesture = 'Victory'` does the same. With `?sim=auto`, the hands show a fist, an open palm and a V in turn, so Rock Paper Scissors plays by itself. In Puppet Show, `puppets` holds the game, for example `puppets.time = 69000` ends the round soon.

Games that use faces (Peekaboo) get a face on each stick figure. When both wrists of a figure are at its face, the face is hidden, as hands in front of a real face hide it. Hold H to put the hands of player 1 on the face. With `?sim=auto`, each figure in Peekaboo hides its face for 2 s and then peeks out, so the game plays by itself. In the console, `peekaboo` holds the game rules.

Games that find things (Show and Find, Feed the Monster) get no picture of a thing. While O is held, player 1 holds up the thing that the game asks for, in the right hand (move it with the mouse). In Feed the Monster the thing is a banana at the mouth of the monster. With `?sim=auto`, the thing shows for 3 s of every 6 s. In the console, `showfind` and `feedmonster` hold the game rules.

Games that read expressions (Funny Faces, Space Flap: Puff) also get blendshape scores on each face, a calm face by default. Hold 5 (mouth open), 6 (smile), 7 (puff), 8 (eyes closed) or 9 (eyebrows up) to give player 1 that face. In the console, `sim.people[i].face` holds the scores of figure i, for example `{ jawOpen: 0.8 }`. With `?sim=auto`, each figure in Funny Faces makes the face asked a moment after the ask, and the figure in Space Flap: Puff puffs about once a second. In the console, `funnyfaces` holds the rules of Funny Faces.

In `?sim`, the calibration steps work with the stick figure: set `sim.people[0].leftArm` and `rightArm` to `Math.PI / 2` for the T, to `Math.PI` to reach up, and change `rightArm` back and forth to swing.

In Freeze Dance, `freeze` holds the game: `freeze.phase` (`'dance'`, `'freeze'`, `'result'` or `'over'`) and `freeze.players` (lives, points, motion and wobble of each player). For example, `freeze.players[0].lives = 1` ends the game at the next move.

In Shape Wall, `shapewall` holds the game: `shapewall.shape` (the shape of the wall now), `shapewall.phase` (`'preview'`, `'approach'` or `'result'`) and `shapewall.players` (points and fit of each player). The simulator brings two stick figures. For one player, run `sim.people.splice(1)` before the countdown. Set `leftArm` and `rightArm` of a stick figure to match the shape, for example `Math.PI` for the Rocket.

In Beat Blocks, `beatblocks` holds the game: `beatblocks.blocks` (each block with its beat, hand, way and state), `beatblocks.score` and `beatblocks.combo`. In Sports Day, `sportsday` holds the game: `sportsday.phase` (`'ready'`, `'run'`, `'air'`, `'result'` or `'ceremony'`), `sportsday.event` and `sportsday.results`. In Magic Playroom, `playroom.scene` is the scene that plays (0 snow, 1 forest, 2 space). Set `playroom.sceneAt = playroom.clock - 60000` to go to the next scene.

In Dance Party, `dance` holds the game. `dance.routine.name` is `'classic'` or `'mix'`, and `dance.routine.key` lists the moves of the round. To check 2000 routines in a row without a browser, run:

```bash
npx esbuild --bundle --platform=node scripts/dance-sim/routines.ts --outfile=/tmp/dance.mjs && node /tmp/dance.mjs
```

To check the Catch the Stars score, popup, milestone, catch zone and Star Rush clock without a browser, run:

```bash
npx esbuild --bundle --platform=node scripts/stars-sim/score.ts --outfile=/tmp/stars.mjs && node /tmp/stars.mjs
```

To play every game from the menu to the game-over panel with `?sim=auto`, start `npx vite preview` and run `node scripts/games-sim.mjs <address> <screenshot folder>`. The script plays Star Rush to its end, and it plays Dance Party twice and makes sure that the two routines are different. Set `DISPLAY_MODE=avatar` (or `shadow`) to play in another display mode, and `COSTUME=crown` to dress the robot. To play at another difficulty, set `LEVEL=0` (Easy) or `LEVEL=2` (Hard), for example `LEVEL=0 node scripts/games-sim.mjs http://localhost:5231 /tmp/shots stars-rush runner`.

## Room Setup and Zoom

In a big room, kids stand far from the camera and look small. The **Room setup** button in the Camera section of Settings opens the room setup: a live camera picture where the bright frame is what the game shows on this screen. Zoom up to 2.5x, move the frame with the arrows or by dragging, or leave **Auto fit** on. Auto fit frames the players (head to feet, both players in 2-player games) while the game waits for them, with room to move, then keeps the view still for the round. From the countdown to the end of the round the view never changes, because the games would take that for a move of the kid. On the game-over panel the view follows the players again, so the next round fits where they stand now. A game that friends can join plays at exactly 1x, so the camera sees a friend who comes from the side, and so does a running or jumping game (`body: 'jump'`). The setting is saved in the browser.

The games fill the screen with the view (a cover fit). When the screen has another shape than the camera picture, the screen cuts off a part of the view: on a phone held upright, about 20 % on each side. So the bright frame of the room setup has the shape of the screen, and auto fit makes the players fit in the part that the screen shows, not only in the view (in games with `customView`, in the whole view). Auto fit frames only the players: in a 1-player game the person nearest to the camera, not a grown-up on the sofa. The find guide turns the head, the hands and the feet green only when the screen shows them. The code is in `src/vision/screenRect.ts` and `src/vision/Framing.ts`.

In a 1-player game, the game draws only the player during a round (the calibration, the countdown and play), in every display mode. Other people show before the round starts, so a kid can see who the camera found.

The zoom happens before the pose model runs, so far players look bigger to the model. Games need no changes: the view always has the shape of the camera picture. A camera that can zoom by itself does part of the zoom. Software cannot show more than the camera's widest view: if you do not fit at 1x, step back. In `?sim`, set `sim.people[0].size = 0.5` to make a player stand farther away.

## Edge Hints

During play, the shell tells a kid when the camera is about to lose them. The rules look at the whole camera picture, not at the zoomed view of auto fit or the part that this screen shows: a kid who is in the picture does nothing wrong (see [Room Setup and Zoom](#room-setup-and-zoom)). With a zoom set by hand, the rules look at that view.

| Hint | When |
|------|------|
| Step left, Step right | The body is partly out of the picture: a shoulder or the nose is past a side edge, and the body middle is in the outer 12 % of the width. The direction is the kid's own: with the mirror on, a kid at the left screen edge steps right. |
| Step back | The nose is above the top edge, and the camera is sure of it (visibility 0.5 or more), or sure of both shoulders in the top quarter. In a zoomed view the top edge of the screen counts, since the view stays for the round. A big body alone is no reason. |
| Come closer | The torso is shorter than 9 % of the screen height (12 % in arms games), in the zoomed view. |
| Hands in the picture | A wrist is more than 2 % past an edge of the picture. |
| Move apart | Two players stand nearer than 1.4 shoulder widths. |

A hint shows when its condition holds for 1.4 s. It shows for 3 s at most, and it goes away when the kid fixes it. The shell shows at most one new hint every 6 s, never during the countdown or "Go!", and the "Come back" hint goes first. Only the first hint of a round has words: the screen shows it, and the voice says it. Later hints of the round are a small arrow (or a hand) in the color of the kid. With more kids in view, the words name the kid ("▲ Pink: Step back"), and the voice stays silent, since it has no line with a name for them.

A game can ask for quiet (`quiet` in `ModeInstance`): then no hint shows. Freeze Dance does it in the freeze, Simon Says from the call to the end of the move, and Copy Cat, Copy the Coach and Shape Wall while a kid makes or copies a pose, and Bowling while a kid aims. Hands-only games get no hints at all.

A colored half circle at the screen edge marks a head, a hand or a foot of a player that is out of the screen (feet only in games that judge the legs or the feet: `feet` in `meta.ts`, for Simon Says, Shape Wall, Copy Cat, Copy the Coach and Body Bop). Games that draw the player in a place of their own, not over the whole screen, set `customView` in `meta.ts` (Bow Hero, Robot Boxing, the bowling games, Dance Party, Goalie, the race games, Metro Dash, Sports Day and the star games). For them the hints use the whole view, and the edge markers do not show. In Avatar mode, an arm or a leg that reaches out of the camera picture points to that edge, instead of dropping to the idle pose.

All thresholds are named constants in `src/game/edgeTuning.ts`. They come from the code and `?sim`, not from a test with a real phone. Tune them there after a test with kids and a phone. The rules are in `src/game/edgeHints.ts`, and `npm test` runs `scripts/edges.test.mjs`, `scripts/framing.test.mjs` and `scripts/shell.test.mjs` (the real shell with synthetic kids).

[TESTING.md](TESTING.md) is a 30-minute test with a real phone and kids. It lists the numbers to collect and the constant that each number changes.

## Tracking Performance

One pose model runs on every camera frame (about 30 times a second). It also makes the players' silhouettes, so no second model runs. The points are matched to the same person from frame to frame and lightly smoothed. On slow devices the loop skips camera frames so the game still draws smoothly. The models may use at most 60% of each camera frame, and the loop never skips more than 3 frames in a row. The loop is in `src/vision/VisionLoop.ts`.

Add `?stats` to the address to see pose rate, time per frame and delay on screen. `?model=full` tries the bigger pose model, and `?people=2` looks for two people in any game.

### Party Mode

Party mode is for 5 or 6 kids in front of a laptop or a computer on a TV. Its switch, "Party mode (5 or 6 kids, laptop or TV)", is in the Games section of Settings. It is off by default. The switch shows only on a device whose main pointer is not a finger (not a phone or a tablet) and that gives a WebGL2 context (`partyFits` in `src/vision/party.ts`).

With Party mode on, Simon Says, Freeze Dance and Magic Playroom let up to 6 kids play (`PARTY_PEOPLE`). The cost of the MediaPipe pose model grows with each person, so these games then run MoveNet MultiPose Lightning instead (`src/pose/MoveNet.ts`, Google, Apache-2.0). One run of MoveNet finds up to 6 people, and more people cost no more time. Google gives 24 FPS on an iPhone 12 and 8 FPS on a Pixel 5 in the browser, so Party mode is for laptops only. A game that asks for more than 4 people (`MEDIAPIPE_MAX_PEOPLE`) gets MoveNet. All other games keep MediaPipe.

MoveNet runs with TensorFlow.js and its WebGL backend, in the vision worker, or on the main thread where the worker cannot run. TF.js and the model load only when the first Party game starts: about 180 kB (gzip) of code in `/tfjs/` and 9.6 MB of model files in `public/models/movenet/`. The service worker keeps them in runtime caches, not in the precache. While they load, the game already runs with MediaPipe and 4 people, and then it changes to MoveNet. If MoveNet cannot load (no WebGL2 in the worker, no network), the game stays on MediaPipe with 4 people.

MoveNet gives 17 points per person (nose, eyes, ears, shoulders, elbows, wrists, hips, knees, ankles) and no silhouettes. `src/pose/moveNetPoints.ts` puts them on the 33 MediaPipe points, so the game rules, the tracker and the drawing stay the same. The finger, heel, toe and mouth points are guessed from the forearm, the shin and the face. No move of the three games needs a finger or a toe: Simon Says reads the wrists, knees, ankles, hips and nose, Freeze Dance reads the speed of the body points, and Magic Playroom uses the guessed hand and foot points only as hit areas. So no move is left out. Without silhouettes the players are drawn from their points, as in the Lite profile: Shadow mode draws the figure, Camera mode cuts the kids out of the camera picture with the figure, and Avatar mode is the same. Each kid has a color and a shape (players 5 and 6 are Purple ★ and Yellow ⬢). Simon Says and Freeze Dance show them over each head, and Magic Playroom marks each head in Party mode. The voice has no recorded lines with the names Purple and Yellow, so for these two players it says a line without the name ("You moved!", "Keep dancing!", "You win!") or no line. The tracker reads the shirt color from the torso box. The `?stats` line `people found by` shows `movenet multipose on webgl` when MoveNet runs.

### Lite Profile for Slow Phones

The Lite profile makes each frame cheaper. The pose model looks only for the players, not for one spare person. It makes no silhouettes (the cut-out of the players), and the camera sends a picture 480 pixels wide. The display modes then work without silhouettes. Shadow mode draws a figure from the 33 body points. Camera mode cuts the players out of the camera picture with that figure. The edge is soft, and the figure follows the body less closely than a silhouette. Avatar mode needs no silhouette. The figure cut-out takes about 0.14 ms per frame. We measured this with `?stats` in headless Chrome on an Apple silicon Mac, with a video of one person as the camera. In the full profile, the pose model takes about 14 to 16 ms per frame with silhouettes. In Lite, it takes about 10 to 13 ms.

Lite turns on by itself when the device is slow. That is the case when the pose model runs on the CPU (the GPU could not start), or when the pose rate stays under 15 Hz for 8 seconds while the loop skips camera frames. The change applies at the next game start, so a running round does not change. The browser saves the finding, so the next visit starts in Lite. Room setup and the Camera section of Settings have a "Lite" switch, and a choice by hand stays. The `?stats` line "Lite profile" shows the state and the reason, and `numPoses` shows how many people the model looks for. Add `?lite=1` or `?lite=0` to the address to force it for one page load. The code is in `src/vision/lite.ts`.

Games that use faces (Peekaboo) also run the MediaPipe face model (BlazeFace short range, `src/pose/FaceDetector.ts`). This model is made for faces near a selfie camera, so a small kid 1 to 2 m away has too small a face for it. Thus the game cuts the head of each person out of the picture of the pose model first, with the nose, the ears and the shoulders: a square of 3 head widths, drawn 192 pixels wide (`headCrop` in `src/pose/faces.ts`). Then the model runs on each head cut. So each face belongs to a person, and a person who walks out has no face. Only these games download and run the face model. The faces stay in memory (see PRIVACY.md). The cost of the face model was not measured on a device yet.

Games that read expressions (Funny Faces, Space Flap: Puff) run the MediaPipe Face Landmarker instead (`src/pose/FaceLandmarker.ts`, 3.8 MB). It gives 478 face points and 52 blendshape scores per face (`outputFaceBlendshapes`). Its own face finder is also BlazeFace short range, so it uses the same head cut, drawn 256 pixels wide (the input size of its face point model). To keep the frame time low, the model looks at one head per camera frame. With two kids, it looks at each head in turn, so each face is new every second frame, and a frame costs one run, not two. A face older than 250 ms is dropped. The `?stats` line "faces" shows the model, the delegate and the time per frame. Add `?face=cpu` to run the model on the CPU, to compare: the blendshapes can be slow on the GPU of some Android phones. The cost was not measured on a device yet.

Games that find things (Show and Find, Feed the Monster) also run the MediaPipe Object Detector with EfficientDet-Lite0, int8 (`src/pose/ObjectDetector.ts`, 4.6 MB). It knows the 80 labels of the COCO data set, and the game asks it only for the 7 things of `OBJECT_LABELS` in `src/pose/objects.ts` (`categoryAllowlist`). It runs on the whole view as an optional job, apart from the points: in the worker, after the points of the frame went back, so the moves never wait for it. It runs at most a quarter of the time, every 100 to 200 ms (`objectInterval` in `src/vision/visionPath.ts`): about 9 times a second on a laptop, and at least 5 times a second on a slow phone, so a hold of a thing (which survives a 450 ms gap) never starves. The things reach the game with the next points. Camera frames that wait for an object run do not count as dropped, and do not make the Lite check find the device slow. Only these games download and run it. The `?stats` line "objects" shows the delegate, the time per run, the runs per second and the camera frames that waited.

"Paint my shirt" and "Team shirts" run the MediaPipe Image Segmenter (`src/segmentation/ClothesSegmenter.ts`) with the Selfie Multiclass model (`selfie_multiclass_256x256.tflite`, 16 MB, Apache-2.0), in the worker or on the main thread. It is slow: about 70 ms on the GPU of a Pixel 6 and about 220 ms on a CPU (Google's numbers). So it never runs on every frame: at most on every 4th model run (`CLOTHES_EVERY` in `src/segmentation/clothes.ts`), and after a run of t ms it waits 2 t, so it takes at most a third of the model time (`ClothesRate`). On a Pixel 6 GPU that is about 4 to 5 times a second, and the pose rate drops by about a fifth (estimate). The model runs before the pose model on the same picture, so the split gets the pose masks of the same frame. It loads only when one of the two switches is on, the look is Camera and Lite is off, and it does not hold up the start: until it is there, nothing is painted. The `?stats` line "clothes" shows the delegate and the time per run. The cost was not measured on a device yet.

Toy Hero runs the MediaPipe Interactive Segmenter (`src/segmentation/ToySegmenter.ts`) with the MagicTouch model (`magic_touch.tflite`, 6.2 MB, Apache-2.0). This model works with the old Interactive Segmenter API of `@mediapipe/tasks-vision` 0.10.x. Version 1.4.0 removed that API. The model gets one point on the toy and cuts out the thing at that point. It runs once per toy on one picture of the view, not on every frame, behind the "Hold still" count. It runs on the CPU, in the worker or on the main thread, like the other models. Google measured 208 ms on the CPU and 581 ms on the GPU of a Pixel 10 for one cut. The model loads when Toy Hero starts, without holding up the start, and only Toy Hero downloads it. The time on a phone was not measured yet.

Games that use hands (Puppet Show, Rock Paper Scissors) also run the MediaPipe hand model on the same picture as the pose model, so hand points and body points match. The hand model is the MediaPipe Gesture Recognizer. It gives the same 21 hand points and hand side as the MediaPipe Hand Landmarker, and also a gesture for each hand, for example `Closed_Fist`, `Open_Palm`, `Victory` or `Thumb_Up` (`src/pose/gestures.ts`). Only these games download and run it; the `?stats` line "hands off" shows that it does not run in the other games. Puppet Show needs only hands, so it does not run the pose model. In Camera mode, it cuts the hands out of the camera picture with shapes drawn from the hand points, and shows them behind the puppets over the forest scene, not the room. We measured this with a two-hands video in headless Chrome on an Apple silicon Mac: the hand model alone takes about 13.5 ms per frame for up to 4 hands (10.5 ms for up to 2) and runs at 30 Hz. With the pose model next to it (`?people=1`), one frame takes about 22 ms, so the loop skips every second frame and both run at about 16 Hz. These numbers are from the Hand Landmarker, before the swap to the Gesture Recognizer. The model file of the Gesture Recognizer holds the same hand landmark model (the same SHA-256), the same hand detector (its file differs only in 2 bytes of a packed metadata file), and a small gesture classifier. Google gives 0 to 9 ms more per frame on a Pixel 6 for the gesture step. It is not measured in this game yet.

To measure with a video file instead of a camera (a 640x480 or 640x360 `.y4m` file, made with ffmpeg):

```bash
node scripts/bench/vision.mjs http://localhost:5173/ /tmp/two-people.y4m 2
```

## Project Structure

```
src/
├── assets/sprites/ # Game art, rendered in Blender
├── audio/          # Sound effects, music and the voice coach
├── camera/         # Camera access and video handling
├── game/           # Menu, countdown, game over, saved scores, players, stickers, daily challenge, tours
├── modes/          # One folder per game: meta.ts (menu card), index.ts (game code), tutorial.ts
│   ├── stars/      # Catch the Stars
│   ├── stars-rush/ # Star Rush: the 90 s menu entry of Catch the Stars
│   ├── windowwipe/ # Window Wipe
│   ├── peekaboo/   # Peekaboo: hide behind your hands, the chick finds you
│   ├── funnyfaces/ # Funny Faces: make the face the voice asks for
│   ├── showfind/   # Show and Find: hold up the thing the voice asks for
│   ├── feedmonster/ # Feed the Monster: hold a real fruit up to the mouth of the monster
│   ├── playroom/   # Magic Playroom
│   ├── runner/     # Metro Dash
│   ├── boxing/     # Robot Boxing
│   ├── archery/    # Bow Hero
│   ├── puppets/    # Puppet Show
│   ├── slice/      # Super Slice
│   ├── bodybop/    # Body Bop
│   ├── goalie/     # Goalie
│   ├── spaceflap/  # Space Flap, and Space Flap: Puff (puff.ts)
│   ├── spaceflap-puff/ # The menu card of Space Flap: Puff
│   ├── toyhero/    # Toy Hero: cut out the kid's toy, then it flies in Space Flap
│   ├── beatblocks/ # Beat Blocks
│   ├── sportsday/  # Sports Day
│   ├── dance/      # Dance Party
│   ├── freeze/     # Freeze Dance
│   ├── simon/      # Simon Says
│   ├── shapewall/  # Shape Wall
│   ├── duel/       # Balloon Battle (2 players) and Balloon Pop
│   ├── volley/     # Beach Volley (2 players) and Keep It Up
│   ├── mirror/     # Copy Cat (2 players) and Copy the Coach
│   ├── race/       # Sprint Race (2 players) and Race the Clock
│   ├── bowling/    # Bowling Party (2 players) and Solo Bowling
│   ├── rps/        # Rock Paper Scissors (against the robot) and Rock Paper Scissors Duel
│   ├── rps-duo/    # The 2-player card of Rock Paper Scissors
│   └── *-solo/     # Solo versions: a menu card, and the solo mode of its game
├── pose/           # MediaPipe pose detection (up to 2 people), hand detection, face detection and face expressions
├── renderer/       # Shared drawing helpers
├── segmentation/   # Body silhouette extraction, the toy cut of Toy Hero, and the clothes paint
├── vision/         # Camera + models, and the camera-free simulator
├── main.ts         # Entry point
└── styles.css      # Styling
scripts/blender/    # Script that builds and renders the game art
scripts/voice/      # Spoken lines and the script that records them
public/voice/       # Recorded voice lines (MP3), en/ and sr/
```

## Add a Game

1. Make a folder `src/modes/<name>/`.
2. In `src/modes/<name>/meta.ts`, export `meta`, a `ModeInfo` (see `src/modes/types.ts`). It holds the menu card and what the shell needs before the game runs. The `id` is the folder name. The menu finds the folder by itself. Set the three badge values: `age` (3, 5 or 7), `playerCount` (1, 2 or `'1-2'`) and `body` (`'hands'`, `'arms'`, `'body'` or `'jump'`). `npm test` makes sure that `playerCount` agrees with `players`, `maxPeople` and `hands`. Set `wideArms: true` when the arms reach far out to the sides: a phone held upright then asks to turn sideways (see [Playing on a Phone](#playing-on-a-phone)). Set `feet: true` when the game judges the legs or the feet and draws the players over the whole screen: the shell then marks a foot that is out of the screen. Set `customView: true` when the game does not draw the players over the whole screen with `coverRect` (see [Edge Hints](#edge-hints)).
3. In `src/modes/<name>/index.ts`, export `mode`, a `ModeDefinition` with the `create` function of the game.
4. Put new art in `src/assets/sprites/<sprite>.webp`. The file name is the sprite name. List each sprite that the game draws in `sprites` in `meta.ts`. In development, the console shows an error for a sprite that is not in the list.
5. Use `audio.tone()` and `audio.noise()` for new sounds.
6. Add `src/modes/<name>/levels.ts` with the numbers of the game for each difficulty: one row per number, `[Easy, Normal, Hard]` (see `src/modes/stars/levels.ts`). In `reset()`, read `context.level` and take that column with `atLevel` from `src/game/level.ts`.
7. Add `src/modes/<name>/text.ts` with the on-screen text of the game in English and Serbian (see [Add a Text](#add-a-text)), and the Serbian title and how-to in `src/i18n/modes.ts`.
8. Add `src/modes/<name>/tutorial.ts` with the tutorial of the game (see [Add a Game Tutorial](#add-a-game-tutorial)). `npm test` fails for a game without one.
9. Run `npm run voice:check`. It lists each text of the new game that the voice cannot say yet: the intro ("<title>. <description>"), the find hint, the headline and cheer of the game-over panel, and each `voice.say()` text. Add a row for each to `scripts/voice/lines.tsv` and `lines.sr.tsv`, then run `npm run voice -- en`, `npm run voice -- sr` and `npm run voice:check` again (see [Add or Change a Voice Line](#add-or-change-a-voice-line)). Commit the new MP3 files and the two manifests with the game.

The game gets the pose of each player (33 body points, see `LM` in `src/pose/PoseDetector.ts`) and the cut-out camera image. A game that sets `hands` also gets the hands (21 points each, see `HAND` in `src/pose/HandDetector.ts`), and with `needs: 'hands'` it starts as soon as the camera sees a hand. A game that sets `maxPeople` gets up to that many people, so friends can join, but it starts when the camera sees `players` and no new kid came for 2 s. The shell does the menu, the camera, the 3-2-1 countdown, the back button and the game-over panel, and the voice coach says the shell hints. A game says its own hints with `voice.say`.

A game takes the time from the `now` of `update`, `onPose` and `render`, or from `playClock.now()`, never from `performance.now()`: then it stands still in a pause. A game that measures moves with code of its own (not `src/game/hitPoints.ts`) also marks each pose in a `Seen`, and makes no move from the first pose after a stop.

A game needs no Back code: the shell owns the Back button. A game that opens a panel of its own, such as the Metro Dash shop, makes the panel a screen (see [Back Navigation](#back-navigation)).

The menu loads only the `meta.ts` files. The build puts the code of each game in a file of its own. When a player starts a game, the shell loads that file and decodes the sprites of the game, while the start screen shows. Do not import game code from `meta.ts`, because the menu would then load it too.

The shell saves the `score` of each round as the best score of the game when it is higher. If the score is a time, set `scoreIsTime` in the `ModeInfo`: the lowest time is then the best, and the menu shows it as "38.4 s". A round result with `record: false` is not saved as a best score. To add a solo version of a game, export a second `ModeDefinition` from the game folder. Then give it a folder of its own, such as `src/modes/race-solo/`, with its own `meta.ts` and an `index.ts` that exports the second `ModeDefinition` as `mode` (see `src/modes/bowling-solo/`).

## Back Navigation

`src/game/nav.ts` owns the screen stack. The menu is the bottom screen. Each screen above it has an entry in the browser history. Thus the browser Back button and the Android back gesture go back one screen. The Back button in the top-left corner and the `Escape` key do the same. A reload starts on the menu.

To add a screen:

1. When the screen opens, call `nav.push({ name: 'my-screen' })`, then show the screen.
2. For each way back on the screen (Done, Close, Cancel), call `nav.back()`. Do not show the screen below yourself, and do not add a Back button of your own.
3. If the screen started something (a camera, a timer, music), give it `leave()`. The stack calls `leave()` when the screen closes, by Back or by `nav.home()`.
4. If a screen must draw itself again when the screen above it closes, give it `show()`. For example, Settings shows the new player name after the player list closes.
5. If Back must do something else first, give the screen `back()`. Return `true` to stay on the screen. A game returns `true` and asks "Leave the game?". The quick settings panel resumes the game in `back()`, then closes.

Use `nav.home()` to go to the menu from any screen, for example "All games". Use `nav.close(screen)` to close a screen that went away by itself, for example the runner shop when a run starts. Do not call `history.pushState` or `history.back` yourself. A panel over a game panel (quick settings, game-over) uses `pushPanel` in `src/game/Game.ts`. On Back, it brings the panel from before back as it was.

## App Tour

The app tour shows how to use the app in nine short steps. Each step shows one sentence and the voice says it. A spotlight (a hole of light in a dark veil) shows the part of the screen that the step explains. The steps:

1. Where to put the phone or the laptop, and how far to stand. Spotlight: the setup tip on the menu.
2. Tap a poster to pick a game. Spotlight: the first poster.
3. In a game, hold one hand still on a button to press it, and put both hands up to play again. The coach figure of Dance Party shows the two moves.
4. Back, or the Back button of the browser, goes back and leaves a game. Spotlight: the Back button.
5. During a game, the gear opens the quick settings. The card shows the gear.
6. Settings: the look (Camera, Shadow, Avatar), the sound, the camera, the difficulty and the menu filter. Spotlight: Settings.
7. The player button and the sticker book. Spotlight: both buttons.
8. Today's challenge. Spotlight: the challenge card.
9. The question mark opens the tour again. Spotlight: Help.

Next, Back and Skip move through the tour. A tap or the hand cursor presses them. Skip, Done on the last step, the Back button in the corner, the browser Back button and `Escape` close the tour. The tour opens by itself once, on the first visit to the menu, before any game asks for the camera. The browser saves the key `camera-game-tour-app` when the tour opens. On a phone, the phone setup guide then opens by itself only on a later visit, because the first step of the tour says the same. The ❓ Help button in the bottom bar of the menu opens the tour at any time.

The code:

- `src/game/tour.ts`: the step type, the step order, the place of the spotlight and the card, and the "seen" flag. It needs no browser, so `scripts/tour.test.mjs` tests it.
- `src/game/TourView.ts`: `openTour(tour, host)` shows a tour as a screen of `nav.ts`. While it shows, the hand cursor presses only the buttons of the tour.
- `src/game/appTour.ts`: the step list of the app tour.
- `src/game/tutorials.ts`: loads the tutorial of a game (see [Game Tutorials](#game-tutorials)).

### Tour Steps

Each step of a tour has:

- `text`: the key of the sentence on the screen, in a text table (see [Add a Text](#add-a-text)).
- `say`: the English line that the voice says. Add a row for it to `scripts/voice/lines.tsv` and `lines.sr.tsv`, then run `npm run voice -- en` and `npm run voice -- sr` (see [Add or Change a Voice Line](#add-or-change-a-voice-line)).
- `target` (optional): a CSS selector of the part of the screen that the step explains. One spotlight goes around all matches that show. If no match shows, the card stands in the middle of the screen.
- `demo` (optional): what the card shows above the sentence. There are three kinds:
  - `{ poses: ['hands-up', 'step-l'] }`: the coach figure moves into each pose in turn. A pose is a pose of `src/modes/dance/poses.ts` or a move of `COACH_MOVES` in `src/game/tour.ts`. `COACH_MOVES` holds the moves that no dance game uses, for example a side step, a punch, a bow draw and a bowling swing. They are not in `poses.ts`, because Copy the Coach picks its poses from all poses there.
  - `{ art: 'settings/quick-button.webp', icon: '⚙️' }`: a picture of `public/art`, with an emoji when the picture cannot load.
  - `{ icons: ['🖐️', '✊'] }`: emojis that show in turn, like a small flip book. With reduced motion, all emojis show at once.

A tour with `auto: true` goes on by itself. Each step stays until its voice line ends, then 0.9 s more, and at least 3.5 s in all (`autoStepMs` in `src/game/tour.ts`). After the last step, the tour closes. Next, Back and Skip still work, and Skip is a big pink button.

`openTour(tour, host, onClose)` opens a tour. `onClose` runs after the tour closes, in any way.

## Game Tutorials

Each game has a tutorial of 2 to 4 short steps: the goal, the main move, and a tip. Many players are 3 to 10 years old and cannot read. Thus each step has one sentence that the voice says and the screen shows, in English or Serbian, and a picture or a move. The picture is the poster of the game, an object of the game or a few emojis. The coach figure of Dance Party shows the moves.

- The tutorial opens by itself at the first start of each game on the device, when the game looks for the players. The browser saves the key `camera-game-tour-<game id>`, for example `camera-game-tour-stars`, when the tutorial opens.
- While the game looks for the players, the bottom bar shows ❓. A tap on it, or the hand cursor held on it for 1.2 s, opens the tutorial again.
- The tutorial goes on by itself and closes after its last step. No tutorial takes more than 20 s. Skip, the Back button in the corner, the browser Back button and `Escape` close it at any time.
- While the tutorial shows, the round does not start, the find hints are silent, and the display mode buttons are hidden. When it closes, the game looks for the players as before.

The code:

- `src/modes/<id>/tutorial.ts`: the step list of the game, `TUTORIAL`.
- `src/i18n/tutorials.ts`: the text of all tutorial steps, in English and Serbian. The English text of a step is its voice line, word for word.
- `src/game/tutorials.ts`: loads the tutorial of a game when the game starts. Each tutorial is a small file of its own, so the menu does not load them.
- `src/game/Game.ts` (`openTutorial`): opens the tutorial and holds the round while it shows.

### Add a Game Tutorial

1. Add the step texts to `src/i18n/tutorials.ts`, in English and in Serbian. Name the keys `<game id>.goal`, `<game id>.move` and `<game id>.tip`. Keep each sentence short: about 10 words.
2. Write `src/modes/<id>/tutorial.ts`: `export const TUTORIAL: Tour<TutorialKey> = { id: '<id>', t: tutorialText, auto: true, steps: [...] }`. The `id` must be the game id. The `say` of each step is its English text, word for word. Give each step a `demo` (see [Tour Steps](#tour-steps)).
3. Add a row to `scripts/voice/lines.tsv` for each new sentence, with the id `tutorial.<game>.<step>`. Add its Serbian text to `scripts/voice/lines.sr.tsv`. A sentence that another tutorial says already needs no new row. Then run `npm run voice -- en` and `npm run voice -- sr`.
4. Run `npm test` and `npm run voice:check`. `scripts/tutorials.test.mjs` makes sure that each game has a tutorial of 2 to 4 steps, that each step has its text in English and Serbian, a recorded voice line and a demo that exists, and that no tutorial takes more than 20 s.

## Game Art

The objects and the hills are 3D models rendered to WebP images. A Blender script makes all of them from basic shapes, so you do not need any model files. To make the images again, run:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/blender/render_sprites.py
```

To make only some images again, add their names after `--`, for example `-- star heart`. A game adds its own art in `scripts/blender/sprites_<game>.py`; the script finds these files by itself.

The app icon, the launch screens, the menu backgrounds, the scenes and the avatar robot in `public/art/` come from an AI image model. [ART.md](ART.md) has the style guide, the prompts, the steps to make them again and the license notes.

The menu shows the painted background and card pictures, and each game with a scene picture shows it behind the game (`src/game/art.ts`). A picture loads when a screen first needs it; until then, and offline before it is in the cache, the game draws its own background.

## Tech Stack

- **TypeScript** - Type-safe development
- **Vite** - Fast build tooling
- **MediaPipe** - Pose detection and body segmentation
- **PWA** - Offline support with vite-plugin-pwa

## Browser Support

Works best in modern browsers with WebGL support:
- Chrome/Edge (recommended)
- Firefox
- Safari (iOS 14.5+)

Camera access requires HTTPS in production.

## Deployment

### Netlify (Recommended)

1. Push to GitHub
2. Connect repo to Netlify
3. Build command: `npm run build`
4. Publish directory: `dist`

### Manual

```bash
npm run build
# Deploy the 'dist' folder to any static host
```

### Updates

A push to `main` makes Netlify build and publish a new version. The service worker (the part of the app that keeps the files for offline play) finds the new version when the app opens, every 30 minutes, when the app comes back to the screen, and when a player goes back to the menu. It downloads the new code in the background. When the new code is ready and the player is on the menu, the app shows "New games!" for a second and reloads itself. During a game, the app waits until the player goes back to the menu. Players do not need a hard reload. The code is in `src/updates.ts`.

The service worker keeps the code file of each game too, so all games start offline. A tab can still run the old version when another tab switched to the new one, or when there is no service worker. If such a tab cannot load the code of a game, it goes to the menu, shows "New games!" and reloads once. A second failure within a minute, or a failure offline without the service worker, shows the error panel instead (`src/game/Game.ts`, `gameLoadFailed`).

The big MediaPipe files (the WASM and the models) stay in their own caches, so an update does not download them again. The game serves them itself: `vite.config.ts` copies the WASM of the installed package to `/mediapipe/<version>/wasm/`, and the models are in `public/models/` (listed in `scripts/models.mjs`). Their paths hold a version number. To use a new model, add it at a new path. Do not change a file at an old path, because the cache keeps the first file that it gets for that path.

The first service worker also takes control of the page that installed it (`clientsClaim`). A game that a player starts before that moment loads its models and pictures outside the service worker. When the game starts, `cacheLoadedFiles` in `src/updates.ts` asks the service worker to put these files in its caches, so the game also starts offline later.

`netlify.toml` tells browsers to check `index.html`, `sw.js` and the web manifest on each load. Files in `/assets/`, `/voice/` and `/music/` have a hash in the name, and files in `/mediapipe/` and `/models/` have a version in the path, so browsers keep them for a year.

## License

MIT License, see [LICENSE](LICENSE). Feel free to use, modify, and share!

The MIT license covers the code only. Each music file in `public/music/` keeps its own license, see [MUSIC-CREDITS.md](MUSIC-CREDITS.md). The voice coach files in `public/voice/` are synthetic. [VOICE-CREDITS.md](VOICE-CREDITS.md) names the models that made them (ZONOS3-Mini, StyleTTS2-76M Serbian), their licenses and the credit of the Serbian voice dataset (CC BY 4.0). The MediaPipe WASM and model files that the game serves are under the Apache License 2.0, see [public/licenses/mediapipe/](public/licenses/mediapipe/NOTICE.txt).

## Related Projects

- [Puzzle Game](https://github.com/corkovicjovan/puzzle-game) - Kid-friendly puzzle game with custom images
