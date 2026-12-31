# Real-phone test with kids

This test takes about 30 minutes. It checks what the simulator (`?sim`) cannot check: a real phone, a real camera and real kids. Each step gives an ID, for example P1. Write the result in the [results table](#results) under that ID. The last column of the table names the file and the constant that the number changes.

## What you need

- One iPhone and, if possible, one mid-range Android phone.
- A laptop, to read this page and to fill in the table.
- One or two kids. A grown-up for Part 2, step 6. Three or four kids for Part 2, steps 10 and 11, if you can.
- For Party mode (Part 2, step 18), if you can: 5 or 6 kids, a laptop and a computer on a TV, each with a webcam.
- 3 m of free floor, a tape measure and some tape.
- A stopwatch (a phone timer is fine) for Part 4.

## Before you start

1. Put the phone sideways on a table or a stand, about 1 m above the floor.
2. Measure from the phone and put tape on the floor at 1.0, 1.5, 2.0, 2.5 and 3.0 m.
3. On the iPhone, set the ring switch to ring (not silent) and turn the volume up.
4. On each phone, set Auto-Lock (or Screen timeout) to 30 seconds.

`?stats` at the end of the address shows a box of numbers on the screen. Read these lines:

- `vision: worker · draw 59.8 fps`: the first line. `worker` means that the models run on a second thread (a Web Worker). `main` means that they run on the main thread, with the reason in brackets. `draw` is the number of frames that the page draws per second.
- `pose lite on GPU`: it shows if the pose model runs on the GPU or the CPU.
- `pose 29.8 Hz`: the pose rate, poses per second.
- `work 12.3 ms (p95 18.0)`: the time per camera frame, and the slowest 5 %.
- `Lite profile off (auto)`: the state of the Lite profile, and why.
- `camera settings wb continuous · exposure +0.33 EV (to +1.00) · blur off`: the camera settings that the browser accepted. `none` means that the browser offers none of them.

The numbers count from the moment the page loads. Thus reload the page before each reading.

## Part 1: the phone (10 minutes)

Do Part 1 on each phone. One kid plays.

1. Open `https://camera-game.dropapp.net/?stats&lite=0` in Safari (iPhone) or Chrome (Android). Allow the camera.
2. Tap Settings (or Skip, if the tour opens). Make sure that the menu music starts after this first tap (P9).
3. In Settings, set Look to Camera. Reload the page.
4. Start Catch the Stars. Play for 1 minute. Write the first two lines, the pose rate and the work time (P1).
5. Do steps 3 and 4 again with Look set to Shadow (P2) and to Avatar (P3).
6. Open `https://camera-game.dropapp.net/?stats&lite=1`. Set Look to Camera. Play Catch the Stars for 1 minute. Write the same numbers (P4).
7. Open `https://camera-game.dropapp.net/?stats`. Play Catch the Stars in Camera for 5 minutes. Do not touch the phone.
8. During step 7, make sure that the screen stays on (P8).
9. After 5 minutes, write the `Lite profile` line (P5) and the pose rate (P6). Touch the back of the phone: cool, warm or hot (P7).
10. Add the game to the home screen. iPhone: Share, then Add to Home Screen. Android: the Chrome menu, then Add to Home screen or Install app.
11. Open the game from the new icon. Make sure that it opens without the browser bars, that the camera works and that a game starts (P10).
12. Worker against main thread (P11). Open `https://camera-game.dropapp.net/?stats&lite=0`. Play Super Slice, Beat Blocks and Robot Boxing for 1 minute each. For each game, write the `draw` number of the first line, the pose rate, and if the game stutters (smooth, small stutter, bad stutter). Then open `https://camera-game.dropapp.net/?stats&lite=0&vision=main` and do the same again. The first line must show `vision: worker` in the first run and `vision: main (?vision=main)` in the second run.

## Part 2: the camera (10 minutes)

Use one phone. Write which phone in the table.

1. Open Settings, then Camera, then Room setup. Turn off Auto fit. Set Zoom to 1x.
2. Set Look to Camera. Start Balloon Pop. The kid stands at 2 m. Look at the edge of the kid. Write "clean", "room shows" (wall or furniture around the kid) or "blocky glow" (C1). Take a screenshot.
3. Look for light on the top edge, unchanged skin and hair, and a soft shadow right under the feet. Jump: the shadow should stay on the ground and get smaller and lighter. Hide an ankle or step close enough that the screen cuts off the feet: no shadow. The kid walks toward the phone and stops for 3 seconds at each tape mark. Write the first mark where "Step back" shows, or "none". Only the first hint of a round has words; later ones are an arrow over the head. Also write the nearest mark where the head and both raised hands still show on the screen (C2).
4. In Room setup, set Zoom to 2x. The kid starts at 1.5 m and walks back, with a stop of 3 seconds at each mark. Write the first mark where "Come closer" shows, or "none". Also write the farthest mark where the kid still pops balloons easily (C3).
5. The kid stands at 1.5 m and holds one hand above the top edge of the screen for 3 seconds. A half circle at the top edge marks the hand. Write "steady", "flickers" or "none" for the half circle, and if "Hands in the picture" shows (C4).
6. A grown-up walks across the room behind the kid, at 3 m. Then the grown-up walks across between the kid and the phone, at 1 m. Write if the game draws the grown-up, and if the game loses the kid or follows the grown-up (C7). If you have time, do this step again with Look set to Avatar.
7. In Room setup, set Zoom to 1x and turn on Auto fit.
8. Two kids: start Balloon Battle. The kids stand 1 m apart, measured from the middle of one kid to the middle of the other. They move 10 cm closer at a time. Write the distance where "Move apart" shows. Also write the distance where the game first mixes them up: the colors swap, one kid goes away, or one cut-out covers both. Measure the shoulder width of one kid (C5).
9. The two kids change places. Write if each kid keeps their color (C6). With Lite off, reach past the middle at different heights in Balloon Battle and Beach Volley. Stay on opposite sides for 3 seconds, then swap before Play again. The glow and hand rings should change color together. Check that the thin glow follows each wrist and that the circle and triangle match the right kid. In Sprint Race and Bowling Party, check for a hand in the wrong lane or a straight cut. In Goalie, only the goalie should show. Try Camera and Shadow, then `?vision=main` as well as the worker. A brief miss should hold the picture without a blink. Without two masks (Lite, Avatar or a single detected player), expect the old split. In Metro Dash, try Arms mode with feet below the screen: the track shadow should still show jump height.
10. Close group (C10): start Freeze Dance or Simon Says with 3 or 4 kids. The kids stand in a row at 2.5 m, less than 75 cm apart from middle to middle. They play for 1 minute. During the minute, two kids change places (C6), one kid hides behind another for 2 seconds, and a grown-up walks between the kids and the phone (C7). Count the times that a kid loses their player or their color. Also write the smallest distance at which each kid keeps a player. A grown-up in the background can take a free place: this is a known limit.
11. Open `https://camera-game.dropapp.net/?presence=0.9` and do step 10 again. The address sets the presence threshold of the pose model to 0.9 for this page. Write the same numbers (C10).
12. Seated play: open Settings, then Play your way, and turn on "I play sitting down". The kid sits on a chair at 1.5 m.
13. Start Catch the Stars. The kid leans left and right. Write if the catcher reaches both screen edges, and if the lean must be too big, too small or right (C8).
14. Start Solo Bowling. The kid makes 5 swings from the lap. Write how many balls roll (C9).
15. Turn off "I play sitting down".
16. Dim room (C11): open `https://camera-game.dropapp.net/?stats`. Turn off the big lights, so that only a small lamp stays on. Start Balloon Pop. The kid stands at 2.5 m for 30 seconds. Write the `exposure` part of the `camera settings` line at the start and after 30 seconds. Write if the picture flickers or pumps. Then turn the lights on again, wait 30 seconds and write the `exposure` part again. It must go back to `+0.00 EV`. Only Android phones show `exposure`.
17. Blur note (C12): on an iPhone or a Mac, turn on Portrait in Video Effects (Control Center, or the camera icon in the menu bar of the Mac). Start Balloon Pop. Make sure that a note about the background blur shows at the top for a few seconds, and that the game still plays. Start a second game. The note must not show again. Turn Portrait off again.
18. Party mode (C13): you need 5 or 6 kids, a laptop and a computer on a TV, each with a webcam. On the laptop, open `https://camera-game.dropapp.net/?stats`. Open Settings, then Games, and turn on "Party mode (5 or 6 kids, laptop or TV)". The switch does not show on a phone or a tablet. Start Freeze Dance with 5 kids in a row at 2.5 to 3 m. Wait until the `people found by` line of `?stats` shows `movenet multipose on webgl` (the first start downloads about 10 MB). Play for 1 minute and write the `pose` Hz and the `detect` ms. During the minute, two kids change places twice, and one kid walks behind another. Count the times that a kid loses their player or gets the color of another kid. Do it again with 6 kids, then with 6 kids in Simon Says and in Magic Playroom. Then do all of it again on the TV computer. Turn Party mode off at the end.

## Part 3: the games (10 minutes)

Play each game for about 1 minute at Normal, in Camera look, with Auto fit on. One kid plays at 2 m. For Goalie and Shape Wall, two kids play if you have two.

| ID | Game | What to do | What to write |
|---|---|---|---|
| G1 | Bow Hero | Make 5 shots: one arm out, pull the other hand to the cheek, hold, drop the hand. | Arrows shot of 5. Arrows that flew when the kid did not shoot. |
| G2 | Robot Boxing | Throw 10 punches at the glowing spots. | Punches that counted, of 10. |
| G3 | Solo Bowling | Make 5 swings back and forward. Then wave 3 times. | Balls rolled of 5 swings. Balls rolled by a wave. |
| G4 | Sports Day | Run on the spot, then jump in the yellow zone. Do both tries. | Meters of each try. Did the game see each jump? |
| G5 | Copy the Coach | Copy each pose as well as the kid can. | Number of Great, Good and Try. Poses that the kid copied well but got Try. |
| G6 | Goalie | Play. | Saves, and balls in all. Do the kids cover the ball or the ring? |
| G7 | Shape Wall | Play 4 walls. | Walls fit of 4. Walls that the kid matched but failed. Do the kids cover the wall or the shape card? |
| G8 | Metro Dash, arms only | Tap the chip until it shows "Arms only: on". Lean 5 times to each side, put both hands up 5 times, put both hands down 5 times. | Missed or wrong lane changes, jumps and ducks. |

After every game:

1. From 2 m, can the kid read the score and the timer? Write the games where the kid cannot (G9).
2. When the game-over panel opens, the kid keeps both hands up for 5 seconds, then puts them down. Write if a round started while the hands were up. Count the seconds from "hands down" until the ring next to "Hands up to play again" turns green (G10).

### Optional checks for fair turns and catches

- In Catch the Stars and Star Rush, reach away from your body with each hand. Check the robot’s fingertips in Avatar as well as Camera and Shadow. Are the points and sparks clear on a TV and small phone? Count touches without a flash or point. A cloud brushed with a hand alone should not break a combo. Compare fall time on a landscape phone and TV. Pause with a timed power-up; its ring should resume where it stopped.
- In Bowling Party, have the bowler step out for 25 seconds while the other kid stays. No ball should roll. Come back to a different spot: the ball should aim down the middle. Bowl, then try Skip turn on a later absence. Only the unused rolls of that frame should score zero.
- In Show and Find, hold up a thing through the countdown. No find or skip should count before the request. In Beach Volley, let a serve fall untouched. Check that the other kid serves and nobody scores.
- In Balloon Battle, check that a second ice pop during a freeze does not extend the 3 seconds. On Easy, look for no ice or spikes, no heart warning in Freeze Dance, no trick in Simon Says and no sock in Puppet Show. In Easy Goalie, saving at least four in five shots (at least five attempts) should earn three stars.

- In Rock Paper Scissors Duel, try two hands on one side and switch hands mid-count. Do not expect the match to call Shoot until both sides are ready. Check for hidden signs in all looks. In Sprint Race, have the first finisher step away and check that the other runner can finish.
- In Dance Party, try arms-only moves, then a leg pose with knees out of view. Look for one brief request, not a constant warning. In Robot Boxing, note fight length, knockouts and whether kids want a break or a rematch on each difficulty.

## Part 4: ears (during Parts 1 and 3)

A grown-up listens while the kids play. Each music loop goes back to its start after a fixed time. Start the stopwatch when the music starts, and listen at that time for a click, a jump or a gap (E1).

| Loop | Where it plays | Loop point after |
|---|---|---|
| menu | The menu | 52 s |
| space | Catch the Stars (Part 1, step 7) | 44 s |
| dance | Balloon Pop, Balloon Battle | 44 s |
| final (Mountain King) | Robot Boxing | 36 s |
| sports | Goalie, Sports Day | 32 s |
| calm | Copy the Coach | 38 s |
| upbeat | Bow Hero, Solo Bowling, Shape Wall, Metro Dash | 64 s |

Also write:

- E2: From 2 m, can you understand each voice line over the music?
- E3: Mountain King (Robot Boxing): do the kids like it, or is it too tense? Keep or replace.
- E4: The dance loop has the biggest seam of all loops. Listen to its loop point two times.

## Results

| ID | What | iPhone | Android | Code |
|---|---|---|---|---|
| P1 | Camera: first two lines, pose Hz, work ms (p95) | | | `SLOW_HZ`, `MAX_BUSY` in `src/vision/VisionLoop.ts` |
| P2 | Shadow: same | | | same as P1 |
| P3 | Avatar: same | | | same as P1 |
| P4 | Lite: same | | | `LITE_CAMERA_WIDTH` in `src/vision/CameraVision.ts`, `SLOW_HZ` |
| P5 | `Lite profile` line after 5 min | | | `SLOW_HZ`, `SLOW_WINDOWS` in `src/vision/VisionLoop.ts` |
| P6 | Pose Hz after 5 min | | | `SLOW_HZ` |
| P7 | Phone after 5 min: cool, warm, hot | | | `MAX_BUSY` in `src/vision/VisionLoop.ts`, `SPARE_PEOPLE` in `src/pose/PoseLandmarker.ts` |
| P8 | Screen stays on (yes/no) | | | `ScreenWake` in `src/game/device.ts` |
| P9 | Music after the first tap (yes/no) | | | `unlock()` in `src/audio/AudioManager.ts` |
| P10 | Home screen app works (yes/no) | | | `manifest` in `vite.config.ts` |
| P11 | Super Slice, Beat Blocks, Robot Boxing: draw fps, pose Hz, stutter. Without `?vision=main`, then with it | | | `chooseVisionPath` in `src/vision/visionPath.ts`, `FrameGate` in the same file |
| C1 | Cut-out: clean, room shows, blocky glow | | | `LOW`, `RAMP` in `src/segmentation/maskPixels.ts`, `HALO_RADIUS` in `src/renderer/body.ts` |
| C2 | "Step back" starts at ... m, play good down to ... m (1x) | | | `HEAD_TOP`, `HEAD_SURE` in `src/game/edgeTuning.ts` |
| C3 | "Come closer" starts at ... m, play good up to ... m (2x) | | | `TOO_FAR.body` in `src/game/edgeTuning.ts` |
| C4 | Half circle: steady, flickers, none. Hands hint (yes/no) | | | `GUESS_MIN_VISIBILITY`, `HAND_OUT` in `src/game/edgeTuning.ts` |
| C5 | "Move apart" at ... cm, mix-up at ... cm, shoulders ... cm | | | `MOVE_APART` in `src/game/edgeTuning.ts` |
| C6 | Kids keep their color after a swap (yes/no) | | | `BODY_SHAPE.matchMax`, `TIE`, `COLOR_WEIGHT` in `src/pose/tracking.ts` |
| C7 | Grown-up drawn? Kid lost? | | | `SPARE_PEOPLE` in `src/pose/PoseLandmarker.ts`, `TAKEOVER_MS` in `src/pose/players.ts`, `LOST_MS`, `SURE_DETECTION` in `src/pose/tracking.ts` |
| C10 | Close group: lost players and swapped colors, smallest distance. Default, then `?presence=0.9` | | | `PRESENCE` in `src/pose/PoseDetector.ts` |
| C11 | Dim room: exposure at the start, after 30 s, after the lights are on. Flicker (yes/no) | | | `EXPOSURE` in `src/camera/controls.ts` |
| C12 | Blur note shows once, game plays (yes/no) | | | `BlurNotice` in `src/camera/controls.ts`, `NOTE_MS` in `src/camera/blurNote.ts` |
| C13 | Party mode, laptop and TV computer: pose Hz and detect ms with 5 kids and with 6 kids, players kept when they cross (lost or swapped of all crossings) | | | `MIN_PERSON_SCORE`, `SEEN_SCORE` in `src/pose/moveNetPoints.ts`, `MOVENET_SIDE` in the same file, `BODY_SHAPE.matchMax`, `TIE` in `src/pose/tracking.ts` |
| C8 | Seated lean reaches both edges? Lean too big, too small, right | | | `EDGE_LEAN` in `src/modes/stars/lean.ts` |
| C9 | Seated bowling: rolls of 5 | | | `SEATED` in `src/modes/bowling/swing.ts` |
| G1 | Bow Hero: shots of 5, shots by mistake | | | `MIN_DRAW`, `NOCK_DIST`, `FLICK_SPEED` in `src/modes/archery/BowInput.ts` |
| G2 | Robot Boxing: punches of 10 | | | `PUNCH_REACH`, `ELBOW_OPEN`, `DEPTH_WEIGHT`, `MIN_GLOVE_VISIBILITY` in `src/modes/boxing/PunchInput.ts` |
| G3 | Bowling: rolls of 5, rolls by a wave | | | `WIND_SHARE`, `RISE_SHARE`, `MIN_RATE` in `src/modes/bowling/swing.ts` |
| G4 | Sports Day: meters, jumps seen | | | `KNEE_UP`, `JUMP_RISE` in `src/game/runInput.ts`, `JUMP_PER_SPEED` in `src/modes/sportsday/SportsState.ts` |
| G5 | Copy the Coach: Great, Good, Try | | | `good`, `great` in `src/modes/mirror/levels.ts` |
| G6 | Goalie: saves of balls, kids cover the ball | | | `blockFrom`, `ballSize` in `src/modes/goalie/levels.ts`, `HEIGHT_ROOM`, `WIDTH_ROOM` in `src/vision/Framing.ts` |
| G7 | Shape Wall: fits of 4, kids cover the wall | | | `FIT`, `PERFECT` in `src/modes/shapewall/ShapeWallState.ts`, `tolerance` in `src/modes/shapewall/levels.ts`, `HEIGHT_ROOM`, `WIDTH_ROOM` |
| G8 | Metro Dash arms only: missed or wrong | | | `LEAN_OUT`, `LEAN_BACK`, `HANDS_UP`, `HANDS_DOWN` in `src/modes/runner/PoseInput.ts` |
| G9 | Games with a score or timer too small from 2 m | | | `textScale()` in `src/game/access.ts`, the HUD fonts of the game renderer, for example `SCORE_FONT` in `src/modes/boxing/BoxingRenderer.ts` |
| G10 | Round started with hands up (yes/no), seconds from hands down to green | | | `LOCK_MS`, `DOWN_MS` in `src/game/readyGate.ts` |
| E1 | Loop points with a click or a jump | | | `start`, `length`, `fade` of the loop in `LOOPS` in `scripts/music/tracks.mjs` |
| E2 | Voice clear over music (yes/no) | | | `DUCKED`, `TRACK_VOLUME` in `src/audio/AudioManager.ts` |
| E3 | Mountain King: keep or replace | | | `GAME_TRACKS` in `src/audio/music.ts` |
| E4 | Dance loop point: clean or click | | | the `dance` entry of `LOOPS` in `scripts/music/tracks.mjs` |

## How to use the numbers

The person who changes the code reads this part.

- Step back (C2): the hint shows only when the head leaves the top of the camera picture (in a zoomed view: the top of the screen) and the model is sure of it, or of both shoulders within `SHOULDERS_TOP` of the top. If the game loses the head before the hint shows, raise `HEAD_TOP` (0) a little, for example to 0.03, or lower `HEAD_SURE` (0.5). If the hint shows while play is still good, lower `HEAD_TOP`.
- Come closer (C3): the torso looks smaller on the screen when the kid stands farther away, in proportion to the distance. If the hint starts at distance A but must start at distance B, multiply `TOO_FAR` by A / B. If C3 is "none", "Come closer" starts past 3 m at 2x, so the test gives no number for it.
- Move apart (C5): the measured value is the mix-up distance divided by the shoulder width. Set `MOVE_APART` a little above that value, so that the hint shows before the mix-up.
- Close group (C10): if `?presence=0.9` gives fewer lost players or a smaller distance, and a kid who plays alone is not lost more often with it, set `PRESENCE` to 0.9. If it gives no gain, keep 0.5. If kids in different shirt colors still swap colors after they stand close (C6, C10), raise `COLOR_WEIGHT` in `src/pose/tracking.ts`.
- Dim room (C11): the exposure goes up when the picture is darker than `EXPOSURE.dark` (0.28) and the tracking is weaker than `EXPOSURE.weak` (0.6). If the exposure does not go up in a room where the game loses the kid, raise `dark` a little. If the picture flickers, raise `windowMs`. Keep `dark` well under `bright` (0.45), so that the picture does not go up and down.
- Worker (P11): the worker path must draw at least as many frames as `?vision=main`, with less stutter. If the worker path is worse on a phone, write the phone, its browser and its version. `chooseVisionPath` in `src/vision/visionPath.ts` can then send that browser to the main thread.
- Lite (P1 to P6): auto turns Lite on when the pose rate stays under `SLOW_HZ` (15) for `SLOW_WINDOWS` (2) windows of 4 s while the loop skips frames. If a phone plays badly or gets hot in the full profile at 15 Hz or more, raise `SLOW_HZ` above the pose rate of that phone.
- Game counts (G1 to G8): if a game counts fewer than 4 of 5 real moves, make the named threshold easier by about 10 %. Numbers in a `levels.ts` file have three values: Easy, Normal and Hard. This test played Normal, the middle value.
- Loop points (E1, E4): change the loop in `scripts/music/tracks.mjs`, then run `npm run music` with the source files (see the PR #59 description).
- After a change, run `npm test` and `npm run check:game -- <game id>`.
