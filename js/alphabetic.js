// 字母編碼表: Floppy's Phonics "The Alphabetic Code"
const AV = new URL(import.meta.url).searchParams.get('v') || '0';
const A = await import(`./audio.js?v=${AV}`);
A.reloadAfterLongLock();

// columns of [sound, clip, note, [[grapheme, level, key word, own clip], ...]]
// own clip: this spelling's own sound (war = the "war" of war-drobe; schwa spellings play /u/ as in about)
const C = [[["/s/", "s", "", [["s", "P", "sun"], ["-ss", "P", "dress"], ["ce", "Y", "centipede"], ["ci", "Y", "circle"], ["cy", "Y", "cycle"], ["-ce", "R", "dance"], ["-se", "Y", "house"], ["sc", "Y", "scissors"], ["-st-", "Y", "whistle"], ["c", "Y*", "city"]]], ["/a/", "a", "", [["a", "P", "apple"]]], ["/t/", "t", "", [["t", "P", "teddy"], ["-tt", "G", "letter"], ["-ed", "R", "dropped"]]], ["/p/", "p", "", [["p", "P", "pan"], ["-pp", "G", "puppet"]]], ["/i/", "i", "", [["i", "P", "insect"], ["-y", "Y", "crystal"], ["e", "X", "jacket"], ["a", "X", "village"]]], ["/n/", "n", "", [["n", "P", "net"], ["-nn", "G", "funny"], ["kn", "Y", "kneel"], ["gn", "Y", "gnaw"]]], ["/m/", "m", "", [["m", "P", "man"], ["-mm", "G", "hammer"], ["-mb", "Y", "lamb"], ["-mn", "Y", "column"]]], ["/d/", "d", "", [["d", "P", "dog"], ["-dd", "G", "puddle"], ["-ed", "R", "rained"]]], ["/g/", "g", "", [["g", "P", "gate"], ["-gg", "G", "juggle"], ["gu", "Y", "guitar"], ["gh", "Y", "gherkin"], ["-gue", "Y", "catalogue"]]], ["/o/", "o", "", [["o", "P", "octopus"], ["wa", "Y", "watch"], ["qua", "Y", "quad"], ["alt", "Y", "salt"]]], ["/k/", "k", "", [["c", "P", "cat"], ["k", "P", "key"], ["-ck", "P", "duck"], ["ch", "Y", "school"], ["qu", "Y", "mosquito"], ["que", "Y", "antique"], ["cc", "X", "occur"]]], ["/e/", "e", "", [["e", "P", "egg"], ["ea", "R", "bread"]]], ["/u/", "u", "", [["u", "P", "umbrella"], ["-er", "B", "builder", "uh"], ["o", "R", "onion"], ["-our", "Y", "flavour", "uh"], ["-ou", "Y", "touch"], ["-ough", "Y", "thorough", "uh"], ["-re", "Y", "centre", "uh"], ["a", "X", "about", "uh"], ["e", "X", "garden", "uh"], ["or", "X", "doctor", "uh"], ["ar", "X", "dollar", "uh"]]], ["/r/", "r", "", [["r", "P", "rabbit"], ["-rr", "G", "arrow"], ["wr", "Y", "wrist"], ["rh", "Y", "rhinoceros"]]], ["/h/", "h", "", [["h", "P", "hat"], ["wh", "X", "who"]]], ["/b/", "b", "", [["b", "P", "bone"], ["-bb", "G", "bubble"], ["bu", "X", "build"]]], ["/f/", "f", "", [["f", "P", "fish"], ["-ff", "P", "cuff"], ["ph", "Y", "phone"], ["-gh", "Y", "cough"]]]], [["/l/", "l", "", [["l", "P", "lion"], ["-ll", "P", "hill"]]], ["/ul/", "ul", "", [["-le", "P", "bottle"], ["-el", "Y", "parcel"], ["-il", "Y", "pencil"], ["-al", "Y", "hospital"]]], ["/j/", "j", "", [["j", "G", "jug"], ["-dge", "G", "bridge"], ["-ge", "Y", "orange"], ["ge", "Y", "gentleman"], ["gi", "Y", "giraffe"], ["gy", "Y", "gym"], ["g", "Y*", "giant"]]], ["/v/", "v", "", [["v", "G", "van"], ["-ve", "G", "glove"]]], ["/w/", "w", "", [["w", "G", "web"], ["wh", "G", "wheel"], ["-u", "Y", "penguin"]]], ["/ks/", "ks", "", [["-x", "G", "fox"], ["-cks", "G", "ducks"], ["-ks", "Y", "books"]]], ["/gz/", "gz", "", [["-x", "Y", "exam"]]], ["/y/", "y", "", [["y", "G", "yo-yo"]]], ["/z/", "z", "", [["z", "G", "zip"], ["-zz", "G", "buzz"], ["-s", "Y", "fries"], ["-se", "Y", "cheese"], ["-ze", "Y", "breeze"]]], ["/kw/", "kw", "", [["qu", "G", "queen"]]], ["/ch/", "ch", "", [["ch", "G", "chick"], ["-tch", "G", "hatch"], ["t", "X", "actual"]]], ["/chu/", "chu", "", [["-ture", "B", "picture"]]], ["/sh/", "sh", "", [["sh", "G", "ship"], ["ch", "Y", "chef"], ["-ti", "Y", "potion"], ["-ci", "Y", "musician"], ["-ssi", "Y", "expression"], ["-sci", "Y", "unconscious"]]], ["/th/", "dh", "voiced", [["th", "G", "this"]]], ["/th/", "th", "unvoiced", [["th", "G", "thumb"]]], ["/ng/", "ng", "", [["-ng", "G", "ring"], ["n", "X", "finger"]]], ["/ngk/", "ngk", "", [["-nk", "G", "ink"]]], ["/ai/", "ai", "", [["ai", "B", "aim"], ["-ay", "R", "tray"], ["a", "Y", "angel"], ["a-e", "Y", "cake"], ["-ae", "Y", "sundae"], ["eigh", "Y", "eight"], ["-ey", "Y", "grey"], ["-ea", "Y", "break"]]], ["/ee/", "ee", "", [["ee", "B", "eel"], ["-y", "B", "happy"], ["ea", "R", "eat"], ["e", "Y", "me"], ["e-e", "Y", "compete"], ["-ey", "Y", "donkey"], ["-ie", "Y", "shield"], ["-ine", "Y", "sardines"]]]], [["/igh/", "igh", "", [["-igh", "B", "knight"], ["-y", "B", "cry"], ["-ie", "R", "pie"], ["i", "Y", "find"], ["i-e", "Y", "ice"], ["ire", "X", "fire"]]], ["/oa/", "oa", "", [["oa", "B", "goat"], ["ow", "R", "bow"], ["o", "Y", "old"], ["o-e", "Y", "rose"], ["-ough", "Y", "dough"], ["-oe", "Y", "toe"], ["-eau", "Y", "plateau"]]], ["/oo/", "oo_s", "short", [["oo", "B", "cook"], ["oul", "Y", "should"], ["-u", "Y", "push"]]], ["/oo/", "oo_l", "long", [["oo", "B", "spoon"], ["-ue", "B", "glue"], ["-ew", "R", "screw"], ["-o", "Y", "move"], ["-ou", "Y", "soup"], ["-ough", "Y", "through"], ["u-e", "Y", "flute"], ["-ui", "Y", "fruit"], ["-u", "Y", "super"]]], ["/ar/", "ar", "", [["ar", "B", "arm"], ["a", "Y", "father"], ["al", "Y", "palm"]]], ["/or/", "or", "", [["or", "B", "fork"], ["aw", "R", "yawn"], ["-our", "Y", "four"], ["au", "Y", "laundry"], ["-al", "Y", "walk"], ["oar", "Y", "oars"], ["-oor", "Y", "door"], ["ore", "Y", "sore"], ["-augh", "Y", "caught"], ["ough", "Y", "bought"], ["war", "Y", "wardrobe", "syl:1nb"], ["quar", "Y", "quarter", "syl:l2"], ["a", "Y", "water"]]], ["/ur/", "ur", "", [["ur", "B", "purse"], ["er", "B", "herbs"], ["ir", "R", "bird"], ["ear", "Y", "earth"], ["wor", "Y", "worm", "syl:1nt"]]], ["/ou/", "ow", "", [["ow", "B", "owl"], ["ou", "R", "mouth"], ["-ough", "Y", "plough"]]], ["/oi/", "oi", "", [["oi", "B", "oil"], ["oy", "R", "toy"]]], ["/eer/", "eer", "", [["ear", "B", "ear"], ["eer", "R", "deer"], ["-ere", "Y", "sphere"], ["-ier", "Y", "skier"]]], ["/air/", "air", "", [["air", "B", "hair"], ["-are", "R", "scarecrow"], ["-ear", "Y", "bear"], ["-ere", "Y", "there"]]], ["/yoo/", "yoo", "", [["-ue", "B", "rescue"], ["ew", "R", "newspaper"], ["u", "Y", "uniform"], ["u-e", "Y", "cube"], ["eu", "Y", "feud"]]], ["/yoor/", "yoor", "", [["-ure", "B", "pure"]]], ["/zh/", "zh", "", [["-s", "Y", "treasure"], ["-si", "Y", "television"], ["-ge", "Y", "collage"]]]]];
let run = 0, litEl = null;
function stopAll() { run++; A.stopSound(); litEl?.classList.remove('lit'); litEl = null; }
const clipUrl = part => part.startsWith('syl:') ? `audio/syl/${part.slice(4)}.mp3?v=${AV}` : `audio/phonemes/${part}.mp3?v=${AV}`;
async function sayKeyword(kw) {
  if (A.useKokoro() || !A.chosenVoice() || !(await A.speak(kw.replace(/-/g, ' '))))
    await A.playBuffer(await A.loadBuffer(`audio/words/${kw.replace(/-/g, '')}.mp3?v=${AV}`));   // yo-yo: yoyo.mp3
}
const root = document.getElementById('code');
// the letters of the grapheme inside the key word, in the level colour (cake: a…e, insect: i)
function markKw(kw, gr) {
  gr = gr.replace(/^-|-$/g, '');
  const m = gr.match(/^([a-z]+)-e$/);
  if (m) {
    const i = kw.search(new RegExp(m[1] + '[^aeiou]e'));
    if (i >= 0) { const j = i + m[1].length + 1; return kw.slice(0, i) + `<em>${m[1]}</em>` + kw.slice(i + m[1].length, j) + '<em>e</em>' + kw.slice(j + 1); }
    return kw;
  }
  const i = kw.indexOf(gr);
  return i < 0 ? kw : kw.slice(0, i) + `<em>${gr}</em>` + kw.slice(i + gr.length);
}
async function sayPhoneme(id, my) {
  for (const part of id.split('+')) { const pb = await A.loadBuffer(clipUrl(part)); if (my !== run) return false; await A.playBuffer(pb); }
  return my === run;
}
function start(el) { A.unlockAudio(); stopAll(); litEl = el; el.classList.add('lit'); return run; }
function done(el, my) { if (my === run) { el.classList.remove('lit'); litEl = null; } }
for (const col of C) {
  const c = document.createElement('div'); c.className = 'ac-col'; root.append(c);
  for (const [sound, id, note, items] of col) {
    const row = document.createElement('div'); row.className = 'ac-row';
    const s = document.createElement('button'); s.className = 'ac-sound';
    s.innerHTML = (note ? `<small>${note}</small>` : '') + sound;
    s.onclick = async () => { const my = start(s); try { await sayPhoneme(id, my); } catch (e) { console.error(e); } done(s, my); };
    const g = document.createElement('div'); g.className = 'ac-gr';
    for (const [gr, lv, kw, own] of items) {
      const b = document.createElement('button'); b.className = 'ac-box lv-' + lv.replace('*', '') + (lv === 'X' || lv.endsWith('*') ? ' ext' : '');
      b.innerHTML = `<b>${gr}</b><small>${markKw(kw, gr)}</small>`;
      b.onclick = async () => {
        const my = start(b);
        try {
          if (!await sayPhoneme(own || id, my)) return;
          await A.sleep(450); if (my !== run) return;
          await sayKeyword(kw);
        } catch (e) { console.error(e); }
        done(b, my);
      };
      g.append(b);
    }
    row.append(s, g); c.append(row);
  }
}
