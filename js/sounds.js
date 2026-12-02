// 音素表: Floppy's Phonics Sounds and Letters order and colours
const AV = new URL(import.meta.url).searchParams.get('v') || '0';
const A = await import(`./audio.js?v=${AV}`);
A.reloadAfterLongLock();

// [title, colour, [[grapheme, clip, sound, keyword], ...]]
const G = [
 ['Stage 1+ 紫色音', 'purple', [['s','s','/s/','sun'],['a','a','/a/','apple'],['t','t','/t/','teddy'],['p','p','/p/','pan'],['i','i','/i/','insect'],['n','n','/n/','net'],['m','m','/m/','man'],['d','d','/d/','dog'],['g','g','/g/','gate'],['o','o','/o/','octopus'],['c','k','/k/','cat'],['k','k','/k/','key'],['ck','k','/k/','duck'],['e','e','/e/','egg'],['u','u','/u/','umbrella'],['r','r','/r/','rabbit'],['h','h','/h/','hat'],['b','b','/b/','bone'],['f','f','/f/','fish'],['ff','f','/f/','cuff'],['l','l','/l/','lion'],['ll','l','/l/','hill'],['le','ul','/ul/','bottle'],['ss','s','/s/','dress']]],
 ['Stage 2 綠色音', 'green', [['j','j','/j/','jug'],['v','v','/v/','van'],['w','w','/w/','web'],['x','ks','/ks/','fox'],['y','y','/y/','yo-yo'],['z','z','/z/','zip'],['zz','z','/z/','buzz'],['qu','kw','/kw/','queen'],['ch','ch','/ch/','chick'],['sh','sh','/sh/','ship'],['th','th','/th/','thumb'],['th','dh','/th/ (voiced)','this'],['ng','ng','/ng/','ring'],['dge','j','/j/','bridge'],['ve','v','/v/','gloves'],['wh','w','/w/','wheel'],['cks','ks','/ks/','ducks'],['tch','ch','/ch/','hatch'],['nk','ngk','/ngk/','ink']]],
 ['Stage 3 藍色音', 'blue', [['ai','ai','/ai/','aim'],['ee','ee','/ee/','eel'],['igh','igh','/igh/','knight'],['oa','oa','/oa/','goat'],['oo','oo_s','/oo/ (short)','cook'],['oo','oo_l','/oo/ (long)','spoon'],['ar','ar','/ar/','arm'],['or','or','/or/','fork'],['ur','ur','/ur/','purse'],['ow','ow','/ow/','owl'],['oi','oi','/oi/','oil'],['ear','eer','/eer/','ear'],['air','air','/air/','hair'],['er','ur','/ur/','herbs'],['er','uh','/u/ (schwa)','builder'],['ue','yoo','/yoo/','rescue'],['ue','oo_l','/oo/','glue'],['ure','yoor','/yoor/','pure'],['ture','chu','/chu/','picture']]],
 ['Stage 4 紅色音', 'red', [['ay','ai','/ai/','tray'],['oy','oi','/oi/','boy'],['ea','ee','/ee/','eat'],['ie','igh','/igh/','pie'],['ow','oa','/oa/','bow'],['ew','yoo','/yoo/','newspaper'],['ew','oo_l','/oo/','screw'],['ou','ow','/ow/','mouth'],['ir','ur','/ur/','bird'],['aw','or','/or/','yawn'],['eer','eer','/eer/','deer'],['are','air','/air/','scarecrow'],['ce','s','/s/','dance'],['ea','e','/e/','bread'],['o','u','/u/','onion'],['ed','d','/d/','rained'],['ed','t','/t/','dropped'],]],
 ['Stage 5 黃色音', 'yellow', [['eigh','ai','/ai/','eight'],['ey','ai','/ai/','grey'],['a-e','ai','/ai/','cake'],['a','ai','/ai/','table'],['ae','ai','/ai/','sundae'],['ea','ai','/ai/','break'],['y','ee','/ee/','happy'],['e','ee','/ee/','me'],['ey','ee','/ee/','donkey'],['ie','ee','/ee/','shield'],['e-e','ee','/ee/','compete'],['y','igh','/igh/','cry'],['i','igh','/igh/','find'],['i-e','igh','/igh/','ice'],['o','oa','/oa/','old'],['ou','oa','/oa/','shoulder'],['oe','oa','/oa/','toe'],['o-e','oa','/oa/','rose'],['ough','oa','/oa/','dough'],['eau','oa','/oa/','plateau'],['se','s','/s/','house'],['ce','s','/s/','centipede'],['ci','s','/s/','circle'],['cy','s','/s/','bicycle'],['sc','s','/s/','scissors'],['st','s','/s/','whistle'],['ge','j','/j/','gentleman'],['gi','j','/j/','giraffe'],['gy','j','/j/','gym'],['ge','j','/j/','orange'],['el','ul','/ul/','parcel'],['al','ul','/ul/','hospital'],['il','ul','/ul/','pencil'],['u','yoo','/yoo/','uniform'],['u-e','yoo','/yoo/','cube'],['eu','yoo','/yoo/','feud'],['u-e','oo_l','/oo/','flute'],['o','oo_l','/oo/','move'],['ou','oo_l','/oo/','soup'],['ough','oo_l','/oo/','through'],['ui','oo_l','/oo/','fruit'],['u','oo_l','/oo/','super'],['ough','ow','/ow/','plough'],['our','or','/or/','four'],['au','or','/or/','laundry'],['al','or','/or/','walk'],['war','syl:1nb','/wor/','wardrobe'],['quar','syl:l2','/kwor/','quarter'],['ear','ur','/ur/','earth'],['wor','syl:1nt','/wur/','worm'],['ou','u','/u/','touch'],['our','uh','/u/ (schwa)','flavour'],['re','uh','/u/ (schwa)','centre'],['ough','uh','/u/ (schwa)','thorough'],['al','ar','/ar/','palm'],['a','ar','/ar/','father'],['s','zh','/zh/','treasure'],['si','zh','/zh/','television'],['ge','zh','/zh/','collage'],['u','w','/w/','penguin'],['ph','f','/f/','phone'],['gh','f','/f/','cough'],['ch','sh','/sh/','chef'],['ti','sh','/sh/','potion'],['ci','sh','/sh/','musician'],['ssi','sh','/sh/','expression'],['sci','sh','/sh/','unconscious'],['gu','g','/g/','guitar'],['gue','g','/g/','catalogue'],['gh','g','/g/','gherkin'],['ere','eer','/eer/','sphere'],['ier','eer','/eer/','skier'],['ear','air','/air/','bear'],['ere','air','/air/','there'],['kn','n','/n/','knee'],['gn','n','/n/','gnaw'],['wr','r','/r/','wrist'],['rh','r','/r/','rhino'],['mb','m','/m/','lamb'],['mn','m','/m/','autumn'],['ch','k','/k/','school'],['qu','k','/k/','mosquito'],['que','k','/k/','cheque'],['ore','or','/or/','sore'],['oor','or','/or/','door'],['oar','or','/or/','oars'],['augh','or','/or/','caught'],['ough','or','/or/','bought']]],
 ['Stage 5 複習：同一個拼法，不同的音', 'yellow', [['ch','ch','/ch/','chick'],['ch','sh','/sh/','chef'],['ch','k','/k/','school'],['ie','igh','/igh/','pie'],['ie','ee','/ee/','shield'],['ow','ow','/ow/','owl'],['ow','oa','/oa/','bow'],['a','a','/a/','apple'],['a','o','/o/','watch'],['a','o','/o/','salt'],['a','ai','/ai/','table'],['a','or','/or/','water']]],
 ['其他組合音', 'grey', [['x','gz','/gz/','exam'],['a','uh','/u/ (schwa)','banana']]],
];
let run = 0, litEl = null;
function stopAll() { run++; A.stopSound(); litEl?.classList.remove('lit'); litEl = null; }
// syl:<id> = a recorded syllable (war from war-drobe)
const clipUrl = part => part.startsWith('syl:') ? `audio/syl/${part.slice(4)}.mp3?v=${AV}` : `audio/phonemes/${part}.mp3?v=${AV}`;
// the key word: the recorded British female voice, or the device's voice chosen on the word page (Settings there);
// the recording also whenever the device has no female voice (never a male one)
async function sayKeyword(kw) {
  if (A.useKokoro() || !A.chosenVoice() || !(await A.speak(kw.replace(/-/g, ' '))))
    await A.playBuffer(await A.loadBuffer(`audio/words/${kw.replace(/-/g, '')}.mp3?v=${AV}`));   // yo-yo: yoyo.mp3
}
const root = document.getElementById('groups');
// the letters of the grapheme inside the key word, in the stage colour (cake: a…e, insect: i)
function markKw(kw, gr) {
  const m = gr.match(/^([a-z]+)-e$/);
  if (m) {
    const i = kw.search(new RegExp(m[1] + '[^aeiou]e'));
    if (i >= 0) { const j = i + m[1].length + 1; return kw.slice(0, i) + `<em>${m[1]}</em>` + kw.slice(i + m[1].length, j) + '<em>e</em>' + kw.slice(j + 1); }
    return kw;
  }
  const i = kw.indexOf(gr);
  return i < 0 ? kw : kw.slice(0, i) + `<em>${gr}</em>` + kw.slice(i + gr.length);
}
for (const [title, colour, items] of G) {
  const h = document.createElement('h2'); h.className = 'sec st-' + colour; h.textContent = title; root.append(h);
  const g = document.createElement('div'); g.className = 'grid st-' + colour; root.append(g);
  for (const [gr, id, label, kw] of items) {
    const d = document.createElement('div'); d.className = 'snd';
    const note = label.includes(' ') ? label.slice(label.indexOf(' ') + 1).replace(/[()]/g, '') + ' · ' : '';
    d.innerHTML = `<b>${gr}</b><i>${label.split(' ')[0]}</i><small>${note}${markKw(kw, gr)}</small>`;
    d.onclick = async () => {
      A.unlockAudio(); stopAll();
      const my = run; litEl = d; d.classList.add('lit');
      try {
        for (const part of id.split('+')) { const pb = await A.loadBuffer(clipUrl(part)); if (my !== run) return; await A.playBuffer(pb); }
        if (my !== run) return; await A.sleep(450);
        if (my !== run) return;
        await sayKeyword(kw);
      } catch (e) { console.error(e); }
      if (my === run) { d.classList.remove('lit'); litEl = null; }
    };
    g.append(d);
  }
}
