// What the picture model is told. One picture holds the whole film as four frames, so the people, the place and the
// light are the same in all of them: four separate pictures would each invent their own, and cost four times as much.
const sheet = `One vertical image divided into exactly four equal vertical frames, two columns and two rows. The dividing lines are exactly at half the width and half the height. No borders, no gutters, no margins, no numbers. The same people, with the same faces, hair and clothes, and the same places appear in all the frames.`;
// Photographs, with nothing of a painting in them. The first look asked for a film commercial with rich colour, strong light
// and unusual angles, and came back glowing and painted; the owner of the studio asked for pictures that look real.
const look = `Look: four real photographs taken on location by a documentary photographer with a full-frame camera and a 35mm lens, in the light that is really there. They must read as photographs of real people and never as artwork: natural skin with pores, small flaws and uneven tone, loose hairs, creased fabric, true and slightly muted colours, soft natural contrast, a little sensor grain, real depth of field. Ordinary Israeli faces; real, slightly untidy Israeli streets, homes and shops in daily use. Each frame is taken from a different, natural position: one wide, one close, one over a shoulder, one from the side. Everybody plays it completely straight: nobody smiles at the camera, nobody poses. No painting, no illustration, no drawing, no comic or poster look, no CGI or 3D, no airbrushed or waxy skin, no beauty retouching, no HDR glow, no oversaturated colours, no heavy colour grade, no exaggerated wide-angle distortion.`;
// What stays true of every picture whatever the script: they are photographs. Where and when they are taken, and in
// what light, comes from the brief that was written for this script.
const real = `Look: four real photographs taken on location with a full-frame camera. They must read as photographs of real people and never as artwork: natural skin with pores, small flaws and uneven tone, loose hairs, creased fabric, true colours, real depth of field, a little sensor grain. Ordinary Israeli faces; real Israeli places in daily use, slightly untidy. Nobody poses. No painting, no illustration, no drawing, no comic or poster look, no CGI or 3D, no airbrushed or waxy skin, no beauty retouching, no HDR glow, no heavy colour grade, no exaggerated wide-angle distortion.`;
const order = ['Top right frame (first)', 'Top left frame (second)', 'Bottom right frame (third)', 'Bottom left frame (fourth)'];
const named = (name, lettered) => lettered
  ? `The business is called "${name}". Its name stands once, large and easy to read, in the first frame only, in the upper half together with the faces, where such a business really has it: a shop sign, the side of a van, a banner, a printed folder, a wall calendar. The other three frames carry no lettering at all, and shirts, tools and machines are plain.\n\nThe only text anywhere in the image is the business name, exactly as written here and, when it is Hebrew, right to left: "${name}". No other letters, numbers, logos, subtitles or speech bubbles in any frame.`
  : 'There is no text anywhere in the image: no letters, numbers, signs with words, logos, subtitles or speech bubbles.';

// The scene of the thief film's customers. A scene of three shots gets the business itself as its fourth frame.
export function scenePrompt(scene, lettered = true) {
  const shots = scene.shots.slice(0, 4).map(shot => shot.see + (shot.line ? ` (${shot.who || 'one of them'} is saying it at this moment)` : ''));
  while (shots.length < 4) shots.push(`The place of the business at dusk, warm light${lettered ? ', its sign lit' : ''}, the last moment of the story still visible in front of it.`);
  return [sheet, look, 'The story, told in Hebrew, one frame for each moment. Show exactly what is written, at the peak of the action:',
    ...shots.map((see, i) => `${order[i]}: ${see}`), named(scene.business, lettered)].join('\n\n');
}

// Noa's own film: she speaks to the camera, at the business of the customer. The reference picture is her.
export function noaPrompt({business, look:moments = [], beats, brief = null}, lettered = true) {
  const presenter = `The woman in the reference picture is the presenter in all four frames: exactly the same face, hair and earrings, a cream satin blouse buttoned up to a modest neckline and black tailored trousers.`;
  // With a brief, the film is set where and when its own script happens, and each frame shows that script's moment.
  if (brief) return [sheet, presenter, real, 'Where and when: ' + brief.world, 'Light and mood: ' + brief.light,
    'She is filming a short, sharp, funny commercial. In every frame she is in the middle of a sentence and looks straight into the lens. She is charming and dry, never vulgar. Everybody in every frame is fully dressed, also at home and in bed. The owner of the business and the people who work there are never shown with a face: only their hands at work, or their back. One frame for each part of the film; what she says at that moment is written in Hebrew and must not appear in the image:',
    ...order.map((place, i) => `${place}: ${brief.frames[i]} She is saying: ${beats[i] || ''}`),
    named(business, lettered)].join('\n\n');
  return [sheet, presenter, look.replace('nobody smiles at the camera, nobody poses', 'nobody poses'),
    'She is filming a short, sharp, funny commercial at the place of this business. In every frame she is in the middle of a sentence and looks straight into the lens, while the real work and the real customers go on around her. She is charming and dry, never vulgar. One frame for each part of the film; what she says at that moment is written in Hebrew and must not appear in the image:',
    ...order.map((place, i) => `${place}: ${moments[i] || 'another corner of the same business, with its tools and products in use.'} She is saying: ${beats[i] || ''}`),
    named(business, lettered)].join('\n\n');
}
